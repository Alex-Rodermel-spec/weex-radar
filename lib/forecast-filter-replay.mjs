// Historical read-only, per-symbol replay of the existing forecast and its
// three SHADOW-only alternatives on the SAME fully closed public WEEX bars.
// Does not use the user's journal, public trading orders, credentials or
// paid market feeds. No future candles enter any forecast decision.
import {buildStandaloneForecast,fetchPublicForecastBars}
 from './standalone-forecast.mjs';
import {marketForecastProfile} from './market-forecast-profiles.mjs';
import {forecastEligibilityReason,forecastPrecisionGate} from './forecast-ntfy.mjs';
import {forecastDeliveryDecision} from './forecast-arrival-safeguard.mjs';
import {forecastNotificationAllowed} from './forecast-notification-universe.mjs';
const MIN=60_000,FIVE=5*MIN;
const MODES=['live','emaRsi','emaBollinger','fiveMinutePriority','v5','actualGates','continuationShadow'];
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const pct=(numerator,denominator)=>denominator?
 Number((numerator/denominator*100).toFixed(1)):null;
const round=n=>Number(n.toFixed(2));
const bias=d=>d==='LONG_BIAS'?1:d==='SHORT_BIAS'?-1:0;
export const FILTER_REPLAY_POLICY=Object.freeze({
 version:'2026-12-03-actual-gates-continuation-replay-v2',
 maxFetchedCandlesPerTimeframe:125,
 maxMarketRequestsPerCall:2,
 minClosed1mBars:66,forwardMinutes:[5,15,30],
 sampleSpacingMinutes:5,maxSamplesPerSymbol:10,
 modelChangesLiveAlerts:false,ordersSent:0
});
// Exact per-symbol pre-ranking sequence from runForecastNotifications.
// Does not pretend that a candidate won the global bucket or was delivered.
export function actualForecastGate(d,now){
 const first=forecastEligibilityReason(d,now);
 if(first!=='ELIGIBLE')return first;
 const decision=forecastDeliveryDecision(d);
 if(['SUPPRESS_LATE','SUPPRESS_REVERSAL'].includes(decision.status))return decision.reason;
 if(!forecastNotificationAllowed(d.symbol))return 'EXCLUDED_NOTIFICATION_UNIVERSE';
 return forecastPrecisionGate(d);
}
// One fixed exploratory hypothesis: established 5m/10m directional context,
// recent 1m countertrend retreat and recovery, not an RSI-only bypass.
// Volatility-scaled distance; use closed bars only, no prediction of fills.
export function continuationShadow(d,one){
 const [m1,m5,m10]=d?.timeframes??[];
 const sign=bias(m5?.direction);
 if(!sign||m10?.direction!==m5.direction||m1?.direction!==m5.direction||
 !finite(m1.atr14)||m1.atr14<=0||!finite(m1.relativeVolume)||
 m1.relativeVolume<0.8||m1.relativeVolume>5||!Array.isArray(one)||one.length<6)return 'MIXED';
 const bars=one.slice(-6);
 if(bars.some((b,i)=>!finite(b.close)||b.close<=0||
  (i>0&&b.closeTime!==bars[i-1].closeTime+MIN))||
  bars.at(-1).closeTime!==m1.closedAt)return 'MIXED';
 const a=bars.map(b=>sign*b.close),peak=Math.max(...a.slice(0,3));
 const low=Math.min(...a.slice(2,5)),last=a[5],prev=a[4];
 if(peak-low<0.5*m1.atr14||prev<=a[3]||last<=prev||
  last-low>1.5*m1.atr14||last>peak+0.25*m1.atr14)return 'MIXED';
 return m5.direction;
}
function aggregate(items){
 const total=items.length,selected=items.filter(x=>x.direction!=='MIXED');
 const result={totalSnapshots:total,candidates:selected.length,
  coveragePct:pct(selected.length,total),
  newlyAdmitted:selected.filter(x=>x.baseline==='MIXED').length,
  excludedPreviouslyAllowed:items.filter(x=>x.baseline!=='MIXED'&&
   x.direction==='MIXED').length,
  reversedDirection:items.filter(x=>x.baseline!=='MIXED'&&
   x.direction!=='MIXED'&&x.direction!==x.baseline).length,
  alreadyMoved10bps5m:selected.filter(x=>x.prior5mBps>=10).length};
 for(const h of [5,15,30]){
  const key='at'+h+'m';
  const good=selected.filter(x=>x['m'+h]>0).length;
  const bad=selected.filter(x=>x['m'+h]<0).length;
  const flat=selected.length-good-bad;
  result[key]={observed:selected.length,favorable:good,adverse:bad,flat,
   favorablePct:pct(good,selected.length),
   meanDirectionBps:selected.length?
    round(selected.reduce((sum,x)=>sum+x['m'+h],0)/selected.length):null};
 }
 const reached=selected.filter(x=>Number.isSafeInteger(x.firstFavorable10bps));
 const favorableFirst=selected.filter(x=>x.firstFavorable10bps!==null&&
  (x.firstAdverse10bps===null||x.firstFavorable10bps<x.firstAdverse10bps)).length;
 const adverseFirst=selected.filter(x=>x.firstAdverse10bps!==null&&
  (x.firstFavorable10bps===null||x.firstAdverse10bps<x.firstFavorable10bps)).length;
 result.firstFavorable10bps={reached:reached.length,
  reachedPct:pct(reached.length,selected.length),
  within5:reached.filter(x=>x.firstFavorable10bps<=5).length,
  favorableFirst,adverseFirst};
 return result;
}
export function replayFilterOutcomes(one,five,{symbol,now=Date.now()}={}){
 if(!marketForecastProfile(symbol)||!Array.isArray(one)||one.length<100||
  !Array.isArray(five)||five.length<110||
  !Number.isSafeInteger(now)||one.at(-1).closeTime>now-1000)
  return {available:false,reason:'INSUFFICIENT_CLOSED_WEEX_HISTORY',
   symbol,ordersSent:0};
 const samples=[];
 for(let i=Math.max(65,one.length-101);i+30<one.length;i++){
  const reference=one[i],asOf=reference?.closeTime;
  if(!Number.isSafeInteger(asOf)||asOf%FIVE!==0)continue;
  if(![1,5,15,30].every(n=>finite(one[i+n]?.close)&&
    one[i+n].closeTime===asOf+n*MIN))continue;
  const f=five.filter(x=>x.closeTime<=asOf);
  // The next 30 candles are deliberately unavailable to the forecast.
  const d=buildStandaloneForecast(one.slice(0,i+1),f,asOf+1500,symbol);
  if(!d.available)continue;
  const baseline=d.combinedDirection;
  const gate=actualForecastGate({...d,symbol,exchange:'WEEX'},asOf+1500);
  const variants={live:baseline,...d.filterOverlapStudy.decisions,
   v5:d.forecastV5?.direction||'MIXED',
   actualGates:gate==='PRECISION_CANDIDATE'?baseline:'MIXED',
   continuationShadow:forecastNotificationAllowed(symbol)&&gate!=='PRECISION_CANDIDATE'?
    continuationShadow(d,one.slice(0,i+1)):'MIXED'};
  const prior=one[i-5]?.close;
  const signalRows={};
  for(const mode of MODES){
   const direction=variants[mode],sign=bias(direction);
   const item={baseline,direction,
    prior5mBps:sign&&finite(prior)&&prior>0?
     round(sign*(reference.close-prior)/prior*10000):null};
   for(const h of [5,15,30])item['m'+h]=sign?
    round(sign*(one[i+h].close-reference.close)/reference.close*10000):null;
   let firstFavorable10bps=null,firstAdverse10bps=null;
   if(sign){
    for(let k=1;k<=30;k++){
     const move=sign*(one[i+k].close-reference.close)/reference.close*10000;
     if(firstFavorable10bps===null&&move>=10)firstFavorable10bps=k;
     if(firstAdverse10bps===null&&move<=-10)firstAdverse10bps=k;
    }
   }
   item.firstFavorable10bps=firstFavorable10bps;
   item.firstAdverse10bps=firstAdverse10bps;
   signalRows[mode]=item;
  }
  samples.push({closedAt:asOf,gate,variants:signalRows});
  if(samples.length>=FILTER_REPLAY_POLICY.maxSamplesPerSymbol)break;
 }
 return {available:samples.length>0,symbol,
  group:marketForecastProfile(symbol).group,
  protocol:FILTER_REPLAY_POLICY.version,
  snapshots:samples.length,
  oldestSampleAt:samples[0]?.closedAt||null,
  newestSampleAt:samples.at(-1)?.closedAt||null,
  models:Object.fromEntries(MODES.map(k=>[k,
   aggregate(samples.map(x=>x.variants[k]))])),
  gateReasons:Object.fromEntries([...new Set(samples.map(x=>x.gate))].map(k=>[k,samples.filter(x=>x.gate===k).length])),
  modelDefinitions:{live:'Legacy alignment-only baseline, NOT actual delivery',actualGates:'Actual per-symbol pre-ranking gates; not global cap or actual delivery',continuationShadow:'Exploratory fixed pullback continuation on blocked snapshots only; not live'},
  noLookahead:true,ordersSent:0,
  limitations:'Historical price-direction observations only. 5m-spaced overlapping 30m outcomes are correlated; selection bias and transaction costs are not measured. V5 independent 5m direction is shadow-only and has not been validated. All simplified models are NOT live or validated.'};
}

// Opt-in extended research: isolated omissions of a SINGLE gate, not a
// new live model. All safety/data checks and other gates stay intact.
export function isolatedGateAudit(d,now){
 const one=d?.timeframes?.[0],initial=forecastEligibilityReason(d,now);
 const delivery=()=>forecastDeliveryDecision(d);
 const permitted=forecastNotificationAllowed(d.symbol);
 const precision=()=>forecastPrecisionGate(d);
 const afterEligibility=()=>{
  const a=delivery();
  return permitted&&!['SUPPRESS_LATE','SUPPRESS_REVERSAL'].includes(a.status);
 };
 const eligible=initial==='ELIGIBLE';
 const passedArrival=eligible&&afterEligibility();
 const gate=passedArrival?precision():null;
 const volumeOnly=initial==='VOLUME_OR_INDICATOR_OUTSIDE_RANGE'&&
  finite(one?.relativeVolume)&&one.relativeVolume>=0&&finite(one.rsi14)&&finite(one.atr14)&&one.atr14>0;
 const rsiOnly=['RSI_LONG_EXHAUSTED','RSI_SHORT_EXHAUSTED'].includes(initial);
 // Alter the input ONLY for the isolated first-stage predicate. Risk and
 // timing checks below still see the unmodified snapshot, including volume/RSI.
 const firstPass=patch=>forecastEligibilityReason({...d,
  timeframes:[{...one,...patch},...d.timeframes.slice(1)]},now)==='ELIGIBLE';
 const keep=passedArrival&&gate==='PRECISION_CANDIDATE';
 return {baseline:keep,
  eligibilityOnly:eligible&&permitted,arrivalOnly:passedArrival,
  omitVolume:keep||(volumeOnly&&firstPass({relativeVolume:1})&&afterEligibility()&&precision()==='PRECISION_CANDIDATE'),
  omitExhaustionRsi:keep||(rsiOnly&&firstPass({rsi14:50})&&afterEligibility()&&precision()==='PRECISION_CANDIDATE'),
  omitWeak5mEvidence:keep||(passedArrival&&gate==='WEAK_5M_EVIDENCE'),
  firstReason:initial,precisionReason:gate};
}
const AUDIT_MODES=['baseline','eligibilityOnly','arrivalOnly','omitVolume','omitExhaustionRsi','omitWeak5mEvidence','directionAlignment','emaRsi','emaBollinger','fiveMinutePriority'];
export function replayExtendedFilterAudit(one,five,{symbol,now=Date.now()}={}){
 if(!marketForecastProfile(symbol)||!Array.isArray(one)||one.length<200||
  !Array.isArray(five)||five.length<200||one.at(-1).closeTime>now-1000)
  return {available:false,reason:'INSUFFICIENT_EXTENDED_HISTORY',symbol,ordersSent:0};
 const samples=[],gates={};
 for(let i=124;i+30<one.length;i++){
  const asOf=one[i].closeTime;
  // Fixed 30-minute UTC spacing, same 125-bar context as ordinary scanner.
  if(asOf%(30*MIN)!==0||one[i+1].time!==asOf||
   !one.slice(i+1,i+31).every((b,j)=>b.time===asOf+j*MIN&&b.closeTime===asOf+(j+1)*MIN))continue;
  const d=buildStandaloneForecast(one.slice(i-124,i+1),
   five.filter(b=>b.closeTime<=asOf).slice(-125),asOf+1500,symbol);
  if(!d.available)continue;
  const x={...d,symbol,exchange:'WEEX'},a=isolatedGateAudit(x,asOf+1500);
  const variants=Object.fromEntries(AUDIT_MODES.slice(0,6).map(k=>[k,a[k]?d.combinedDirection:'MIXED']));
  // Standalone direction hypotheses only. These deliberately do not
  // masquerade as full candidate eligibility or as one-gate omissions.
  const allowed=forecastNotificationAllowed(symbol);
  Object.assign(variants,{directionAlignment:allowed?d.combinedDirection:'MIXED',
   ...Object.fromEntries(Object.entries(d.filterOverlapStudy.decisions).map(([k,v])=>[k,allowed?v:'MIXED']))});
  const gate=actualForecastGate(x,asOf+1500);
  gates[gate]=(gates[gate]??0)+1;
  const entry=one[i+1].open,rows={};
  if(!finite(entry)||entry<=0)continue;
  for(const k of AUDIT_MODES){
   const sign=bias(variants[k]);
   if(!sign)continue;
   rows[k]={};
   for(const h of [5,15,30])rows[k][h]=10000*sign*(one[i+h].close/entry-1);
  }
  samples.push({at:asOf,rows});
 }
 const summarize=ss=>Object.fromEntries(AUDIT_MODES.map(k=>{
  const selected=ss.filter(s=>s.rows[k]),n=selected.length;
  return [k,{n,coveragePct:pct(n,ss.length),horizons:Object.fromEntries([5,15,30].map(h=>{
   const moves=selected.map(s=>s.rows[k][h]),mean=n?moves.reduce((a,b)=>a+b,0)/n:null;
   return [h,{n,favorable:moves.filter(v=>v>0).length,aboveCost:moves.filter(v=>v>26).length,
    meanGrossBps:mean===null?null:round(mean),meanNetProxyBps:mean===null?null:round(mean-26)}];
  }))}];
 }));
 const boundary=samples[Math.floor(samples.length*.6)]?.at??null;
 return {available:samples.length>0,symbol,protocol:'fixed-extended-filter-audit-v1',
  snapshots:samples.length,gateReasons:gates,splitAt:boundary,
  all:summarize(samples),training:summarize(samples.filter(s=>s.at+30*MIN<=boundary)),
  holdout:summarize(samples.filter(s=>s.at>=boundary)),
  costProxyBps:26,ordersSent:0,liveChanges:0,readyForPromotion:false,
  limitations:'30-minute UTC samples, same 125-bar lookback, hypothetical next 1m open and 5/15/30m close, 26bps cost proxy. No executable fills, global ranking/caps, funding or portfolio independence. Short retrospective sample; not proof of trading profit. Direction-only comparisons are not full live gates.'};
}

// Fixed experimental strength, NOT a calibrated probability. No 1h
// score fabricated from insufficient context. All features are closed bars.
export function signedStrength(d){
 const frames=d?.timeframes;
 if(!d?.available||!Array.isArray(frames)||frames.length<2)return null;
 const clip=x=>Math.max(-1,Math.min(1,x));
 const scores=frames.slice(0,2).map(f=>{
  if(![f?.ema20,f?.ema50,f?.price,f?.atr14,f?.rsi14].every(finite)||f.atr14<=0||f.price<=0)return null;
  return 100*(.4*clip((f.ema20-f.ema50)/f.atr14)+.3*clip((f.rsi14-50)/20)+.3*clip((f.price-f.ema20)/f.atr14));
 });
 return scores.some(s=>s===null)?null:round(.4*scores[0]+.6*scores[1]);
}
export function replayStrengthAudit(one,five,{symbol,now=Date.now()}={}){
 if(!marketForecastProfile(symbol)||!Array.isArray(one)||one.length<200||
  !Array.isArray(five)||five.length<200||one.at(-1).closeTime>now-1000)
  return {available:false,reason:'INSUFFICIENT_EXTENDED_HISTORY',symbol,ordersSent:0};
 const samples=[];
 for(let i=129;i+30<one.length;i++){
  const at=one[i].closeTime;
  if(at%(30*MIN)!==0||!one.slice(i+1,i+31).every((b,j)=>b.time===at+j*MIN&&b.closeTime===at+(j+1)*MIN))continue;
  const snapshot=j=>buildStandaloneForecast(one.slice(j-124,j+1),
   five.filter(b=>b.closeTime<=one[j].closeTime).slice(-125),one[j].closeTime+1500,symbol);
  const d=snapshot(i),p=snapshot(i-5),score=signedStrength(d),prior=signedStrength(p);
  if(score===null||prior===null||one[i-5].closeTime!==at-5*MIN)continue;
  const sign=Math.sign(score),ref=one[i].close,atr=d.timeframes[0].atr14;
  const rising=sign*(score-prior)>=20,already=sign*(ref/one[i-5].close-1)*10000;
  const candidate=Math.abs(score)>=55&&rising&&already<10;
  const baseline=Math.abs(score)>=55;
  // Same fixed 5m hold from each future next-open anchor; no best-delay
  // chosen retrospectively. 0 is next open after signal, not actual fill.
  const delays={};
  if(baseline)for(const t of [0,5,10,15]){
   const entry=one[i+t+1].open,exit=one[i+t+5].close;
   delays[t]=sign*(exit/entry-1)*10000-26;
  }
  // Independent fixed ATR pullback level (4..30bps), not an "ideal" price.
  // Touch observed in first 15 minutes; enter only at next bar open in
  // the hypothetical comparison, not at an assumed limit fill.
  const offset=Math.max(4,Math.min(30,atr/ref*4000));
  const price=ref*(1-sign*offset/10000);
  let touch=null,touchNet=null;
  if(baseline)for(let k=1;k<=15;k++){
   const b=one[i+k];
   if(sign===1?b.low<=price:b.high>=price){
    touch=k;
    const entry=one[i+k+1].open,exit=one[i+k+5].close;
    touchNet=sign*(exit/entry-1)*10000-26;break;
   }
  }
  samples.push({at,baseline,candidate,delays,touch,touchNet});
 }
 const metric=vs=>({n:vs.length,positive:vs.filter(v=>v>0).length,
  meanNetProxyBps:vs.length?round(vs.reduce((a,b)=>a+b,0)/vs.length):null});
 const panel=ss=>{
  const selected=ss.filter(s=>s.baseline),early=ss.filter(s=>s.candidate);
  const group=rs=>({n:rs.length,delays:Object.fromEntries([0,5,10,15].map(t=>[t,metric(rs.map(s=>s.delays[t]))])),
   pullback:{touched:rs.filter(s=>s.touch!==null).length,
    within5:rs.filter(s=>s.touch!==null&&s.touch<=5).length,
    within10:rs.filter(s=>s.touch!==null&&s.touch<=10).length,
    within15:rs.filter(s=>s.touch!==null&&s.touch<=15).length,
    afterTouch:metric(rs.filter(s=>s.touchNet!==null).map(s=>s.touchNet))}});
  return {snapshots:ss.length,baseline:group(selected),risingBeforePrice:group(early)};
 };
 const boundary=samples[Math.floor(samples.length*.6)]?.at??null;
 return {available:samples.length>0,symbol,protocol:'signed-strength-trajectory-v1',
  all:panel(samples),holdout:panel(samples.filter(s=>s.at>=boundary)),
  costProxyBps:26,ordersSent:0,liveChanges:0,readyForPromotion:false,
  note:'Fixed heuristic 1m/5m signed strength >=55 absolute, rise >=20 in five minutes and prior directional price move <10bps. 30m sample spacing. Fixed delays, equal five-minute hold, synthetic next-open fills minus 26bps. Touch is not a limit fill. No optimal entry, probability, executable prices, funding or real latency proven.'};
}

export async function handleForecastFilterReplay(req,res,allowed,{fetchImpl=fetch,now=Date.now()}={}){
 res.setHeader('Cache-Control','no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
 const symbol=req.query?.symbol;
 if(typeof symbol!=='string'||!Array.isArray(allowed)||!allowed.includes(symbol))
  return res.status(400).json({error:'Unsupported WEEX forecast market'});
 try{
  const strength=req.query?.strength==='1',extended=req.query?.audit==='1',limit=extended||strength?500:125;
  const [one,five]=await Promise.all([
   fetchPublicForecastBars(symbol,'1m',MIN,now,fetchImpl,limit),
   fetchPublicForecastBars(symbol,'5m',FIVE,now,fetchImpl,limit)]);
  return res.status(200).json(strength?replayStrengthAudit(one,five,{symbol,now}):extended?replayExtendedFilterAudit(one,five,{symbol,now}):replayFilterOutcomes(one,five,{symbol,now}));
 }catch(e){
  console.warn('WEEX_FORECAST_ABLATION_UNAVAILABLE '+symbol+' '+
   String(e.message||e).slice(0,70));
  return res.status(503).json({symbol,
   error:'Closed WEEX replay data unavailable',available:false,ordersSent:0});
 }
}
