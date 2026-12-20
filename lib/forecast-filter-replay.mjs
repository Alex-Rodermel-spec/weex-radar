// Historical read-only, per-symbol replay of the existing forecast and its
// three SHADOW-only alternatives on the SAME fully closed public WEEX bars.
// Does not use the user's journal, public trading orders, credentials or
// paid market feeds. No future candles enter any forecast decision.
import {buildStandaloneForecast,fetchPublicForecastBars}
 from './standalone-forecast.mjs';
import {marketForecastProfile} from './market-forecast-profiles.mjs';
import {forecastEligibilityReason,forecastPrecisionGate} from './forecast-ntfy.mjs';
import {forecastDeliveryDecision,forecastShortPreMove} from './forecast-arrival-safeguard.mjs';
import {assessForecastStrengthRisk} from './forecast-strength-risk.mjs';
import {assessForecastReversalRisk} from './forecast-reversal-risk.mjs';
import {reviewStrongV2} from './strong-v2-review.mjs';
import {DEFAULT_TAKER_FEE_BPS,DEFAULT_SLIPPAGE_BPS} from './net-costs.mjs';
import {forecastNotificationAllowed} from './forecast-notification-universe.mjs';
const MIN=60_000,FIVE=5*MIN;
const MODES=['live','emaRsi','emaBollinger','fiveMinutePriority','v5','actualGates','continuationShadow','v4Score10','majorityV4Score12','majorityV4Score10'];
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const pct=(numerator,denominator)=>denominator?
 Number((numerator/denominator*100).toFixed(1)):null;
const round=n=>Number(n.toFixed(2));
const bias=d=>d==='LONG_BIAS'?1:d==='SHORT_BIAS'?-1:0;
export const FILTER_REPLAY_POLICY=Object.freeze({
 version:'2026-12-03-actual-gates-continuation-replay-v2',
 maxFetchedCandlesPerTimeframe:125,
 maxMarketRequestsPerCall:2,expandedReplayMaxCandles:500,expandedReplayMaxSamples:80,
 minClosed1mBars:66,forwardMinutes:[5,15,30],
 sampleSpacingMinutes:5,maxSamplesPerSymbol:10,
 modelChangesLiveAlerts:false,ordersSent:0
});
// Exact per-symbol pre-ranking sequence from runForecastNotifications.
// Does not pretend that a candidate won the global bucket or was delivered.
export function actualForecastGate(d,now,options){
 const first=forecastEligibilityReason(d,now,options);
 if(first!=='ELIGIBLE')return first;
 const decision=forecastDeliveryDecision(d);
 if(['SUPPRESS_LATE','SUPPRESS_REVERSAL'].includes(decision.status))return decision.reason;
 if(!forecastNotificationAllowed(d.symbol))return 'EXCLUDED_NOTIFICATION_UNIVERSE';
 return forecastPrecisionGate(d,options);
}
// Only replay: recompute all directional safety diagnostics from the actual
// two-of-three vote. Never relabel a disagreeing timeframe or modify live state.
export function majorityForecast408(d,one,five,symbol){
 if(!d?.available||!Array.isArray(d.timeframes)||d.timeframes.length!==3)return null;
 const direction=['LONG_BIAS','SHORT_BIAS'].find(k=>d.timeframes.filter(f=>f.direction===k).length>=2);
 if(!direction)return null;
 if(d.combinedDirection===direction)return {...d,symbol,exchange:'WEEX'};
 const x={...d,symbol,exchange:'WEEX',combinedDirection:direction,alignment:'TWO_TIMEFRAME_ALIGNMENT'};
 x.reversalRisk=assessForecastReversalRisk(x,one,five,symbol);
 x.strengthRisk=assessForecastStrengthRisk(x,{minAgreement:2});
 x.strongV2Review=reviewStrongV2(x,one);
 x.arrivalTiming=forecastShortPreMove(x,one,symbol);
 return x;
}
const benchmarkCost=2*(DEFAULT_TAKER_FEE_BPS+DEFAULT_SLIPPAGE_BPS);
function economic408(samples){
 const result={};
 for(const mode of ['actualGates','v4Score10','majorityV4Score12','majorityV4Score10']){
  const summarize=(rows,h)=>{const a=rows.map(x=>x.variants[mode]).filter(x=>finite(x['e'+h]));const gross=a.reduce((n,x)=>n+x['e'+h],0),net=gross-benchmarkCost*a.length,stress=net-10*a.length;
   let equity=0,peak=0,dd=0;for(const x of a){equity+=x['e'+h]-benchmarkCost;peak=Math.max(peak,equity);dd=Math.max(dd,peak-equity);}
   return {opportunities:rows.length,trades:a.length,directionCorrect:a.filter(x=>x['e'+h]>0).length,costErased:a.filter(x=>x['e'+h]>0&&x['e'+h]<=benchmarkCost).length,netBpsSum:round(net),stressBpsSum:round(stress),meanGrossBps:a.length?round(gross/a.length):null,meanNetBps:a.length?round(net/a.length):null,realizedCloseDrawdownBps:round(dd)};};
  const cutoff=samples[Math.floor(samples.length/2)]?.closedAt??null;
  result[mode]={};for(const h of [5,15])result[mode][h]={all:summarize(samples,h),activeUTC07to20:summarize(samples.filter(x=>{const hour=new Date(x.closedAt).getUTCHours();return hour>=7&&hour<20;}),h),outsideUTC07to20:summarize(samples.filter(x=>{const hour=new Date(x.closedAt).getUTCHours();return hour<7||hour>=20;}),h),train:summarize(samples.filter(x=>cutoff!==null&&x.closedAt+(h+1)*MIN<cutoff),h),later:summarize(samples.filter(x=>cutoff!==null&&x.closedAt>=cutoff),h)};
 }
 return {feeSlippageBps:benchmarkCost,extraStressBps:10,spreadVerified:false,fundingVerified:false,actualFills:false,independentValidation:false,notTrade:true,method:'Next whole future minute open; fixed 5/15m close; unit notional; overlapping opportunities; retrospective chronological split excludes crossing trades; no portfolio or global ranking simulation',models:result};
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
export function replayFilterOutcomes(one,five,{symbol,now=Date.now(),expanded=false}={}){
 if(!marketForecastProfile(symbol)||!Array.isArray(one)||one.length<100||
  !Array.isArray(five)||five.length<110||
  !Number.isSafeInteger(now)||one.at(-1).closeTime>now-1000)
  return {available:false,reason:'INSUFFICIENT_CLOSED_WEEX_HISTORY',
   symbol,ordersSent:0};
 const samples=[];
 for(let i=Math.max(65,one.length-(expanded?401:101));i+30<one.length;i++){
  const reference=one[i],asOf=reference?.closeTime;
  if(!Number.isSafeInteger(asOf)||asOf%FIVE!==0)continue;
  if(![1,5,15,30].every(n=>finite(one[i+n]?.close)&&
    one[i+n].closeTime===asOf+n*MIN))continue;
  const f=five.filter(x=>x.closeTime<=asOf);
  // The next 30 candles are deliberately unavailable to the forecast.
  const d=buildStandaloneForecast(one.slice(0,i+1),f,asOf+1500,symbol);
  if(!d.available)continue;
  const baseline=d.combinedDirection;
  const live={...d,symbol,exchange:'WEEX'},gate=actualForecastGate(live,asOf+1500);
  const majority=majorityForecast408(d,one.slice(0,i+1),f,symbol);
  const relaxed=(context,options)=>context&&actualForecastGate(context,asOf+1500,options)==='PRECISION_CANDIDATE'?context.combinedDirection:'MIXED';
  const variants={live:baseline,...d.filterOverlapStudy.decisions,
   v5:d.forecastV5?.direction||'MIXED',
   actualGates:gate==='PRECISION_CANDIDATE'?baseline:'MIXED',
   v4Score10:relaxed(live,{minScore:10}),
   majorityV4Score12:relaxed(majority,{minAgreement:2}),
   majorityV4Score10:relaxed(majority,{minAgreement:2,minScore:10}),
   continuationShadow:forecastNotificationAllowed(symbol)&&gate!=='PRECISION_CANDIDATE'?
    continuationShadow(d,one.slice(0,i+1)):'MIXED'};
  const prior=one[i-5]?.close;
  const signalRows={};
  for(const mode of MODES){
   const direction=variants[mode],sign=bias(direction);
   const item={baseline,direction,
    prior5mBps:sign&&finite(prior)&&prior>0?
     round(sign*(reference.close-prior)/prior*10000):null};
   for(const h of [5,15]){const e=one[i+2],z=one[i+h+1];item['e'+h]=sign&&finite(e?.open)&&e.open>0&&e.time===asOf+MIN&&z?.closeTime===asOf+(h+1)*MIN&&finite(z.close)?round(sign*(z.close/e.open-1)*10000):null;}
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
  if(samples.length>=(expanded?80:FILTER_REPLAY_POLICY.maxSamplesPerSymbol))break;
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
  economics408:economic408(samples),noLookahead:true,ordersSent:0,
  limitations:'Historical price-direction observations only. 5m-spaced overlapping 30m outcomes are correlated; selection bias and transaction costs are not measured. V5 independent 5m direction is shadow-only and has not been validated. All simplified models are NOT live or validated.'};
}
export async function handleForecastFilterReplay(req,res,allowed,{fetchImpl=fetch,now=Date.now()}={}){
 res.setHeader('Cache-Control','no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
 const symbol=req.query?.symbol,expanded=req.query?.expanded==='1';
 if(typeof symbol!=='string'||!Array.isArray(allowed)||!allowed.includes(symbol))
  return res.status(400).json({error:'Unsupported WEEX forecast market'});
 try{
  const [one,five]=await Promise.all([
   fetchPublicForecastBars(symbol,'1m',MIN,now,fetchImpl,{limit:expanded?500:125}),
   fetchPublicForecastBars(symbol,'5m',FIVE,now,fetchImpl,{limit:expanded?500:125})]);
  return res.status(200).json(replayFilterOutcomes(one,five,{symbol,now,expanded}));
 }catch(e){
  console.warn('WEEX_FORECAST_ABLATION_UNAVAILABLE '+symbol+' '+
   String(e.message||e).slice(0,70));
  return res.status(503).json({symbol,
   error:'Closed WEEX replay data unavailable',available:false,ordersSent:0});
 }
}
