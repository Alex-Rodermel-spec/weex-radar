// Independent, market-specific early-entry hypotheses. Shared closed WEEX data.
// No account access or orders. All parameters are fixed engineering hypotheses,
// not optimized from the current market replay or claimed trading expertise.
import {marketForecastProfile} from './market-forecast-profiles.mjs';
import {closestOpposingPivot,checkEntryLevels} from './entry-quality.mjs';
import {assessNetCosts} from './net-costs.mjs';
import {sharedClosedPressure} from './pressure-research.mjs';

export const MARKET_MIN=60000;
export const ENTRY_VARIANTS=Object.freeze(['STRUCTURE','ATR_12_3','ATR_09_3','NEXT_ZIGZAG_FLOW']);
const MIN=MARKET_MIN,FIVE=5*MIN,FIFTEEN=15*MIN;
const positive=x=>Number.isFinite(x)&&x>0;
const round=x=>Math.round(x*100)/100;
export const MARKET_ENTRY_POLICY=Object.freeze({
 version:'mega-market-entry-v2',holdMinutes:15,holdMinutesByClass:Object.freeze({CRYPTO:15,METALS:30,FX:60,EQUITY:30}),maxAgeMs:90000,
 entryVariants:ENTRY_VARIANTS,assumedHistoricalSpreadBps:4,feeBpsEachSide:8,slippageBpsEachSide:3,
 stressExtraRoundTripBps:10,perSymbolSpacingMinutes:30,
 classMethods:Object.freeze({CRYPTO:'EMA_PULLBACK_RECLAIM',METALS:'LIQUIDITY_SWEEP_RECLAIM',
 FX:'SESSION_BREAK_RETEST',EQUITY:'US_SESSION_ROLLING_VWAP_RECLAIM'}),
 ordersSent:0,additionalCandleRequests:0,manualOnly:true
});
export function marketClass(symbol){
 const group=marketForecastProfile(symbol)?.group;
 return group?.endsWith('_CRYPTO')?'CRYPTO':group==='METALS'?'METALS':
 group==='FX_DERIVED'?'FX':group==='EQUITY_DERIVED'?'EQUITY':null;
}
export function marketHoldMinutes(symbol){return MARKET_ENTRY_POLICY.holdMinutesByClass[marketClass(symbol)]??null;}
function ema(values,p=20){
 let n=values.slice(0,p).reduce((a,b)=>a+b,0)/p;
 for(const v of values.slice(p))n+=2/(p+1)*(v-n);
 return n;
}
function atr(rows){
 const a=rows.slice(1).map((b,i)=>Math.max(b.high-b.low,Math.abs(b.high-rows[i].close),Math.abs(b.low-rows[i].close)));
 let n=a.slice(0,14).reduce((s,v)=>s+v,0)/14;
 for(const v of a.slice(14))n=(13*n+v)/14;
 return n;
}
function validBars(rows,step,at,min=60){
 return Array.isArray(rows)&&rows.length>=min&&rows.every((b,i)=>
  b&&Number.isSafeInteger(b.time)&&b.time%step===0&&b.closeTime===b.time+step&&b.closeTime<=at&&
  (!i||b.time===rows[i-1].closeTime)&&[b.open,b.high,b.low,b.close].every(positive)&&
  b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)&&Number.isFinite(b.volume)&&b.volume>=0);
}
// Adapt #283's confirmed ZigZag + executed-flow hypothesis to the existing
// 125-minute shared feed. Separate policy arm, not an exact 250-bar replay.
export function nextFlowConfirmation(rows,at,direction){
 if(!['LONG','SHORT'].includes(direction)||!validBars(rows,MIN,at,60)||rows.at(-1).closeTime!==at)return false;
 const swings=[];
 for(let i=2;i<rows.length-2;i++){
  const b=rows[i],neighbors=rows.slice(i-2,i+3).filter((_,j)=>j!==2);
  const low=neighbors.every(x=>b.low<x.low),high=neighbors.every(x=>b.high>x.high);
  if(low===high)continue;
  const p={kind:low?'LOW':'HIGH',price:low?b.low:b.high,confirmedAt:rows[i+2].closeTime};
  const prev=swings.at(-1);
  if(prev?.kind===p.kind){if(low?p.price<prev.price:p.price>prev.price)swings[swings.length-1]=p;}
  else swings.push(p);
 }
 const last=swings.at(-1),prev=swings.at(-2),sign=direction==='LONG'?1:-1;
 if(!last||!prev||last.kind!==(sign===1?'LOW':'HIGH')||at-last.confirmedAt<0||at-last.confirmedAt>=FIVE)return false;
 const recent=rows.slice(-15),a=recent.slice(1).reduce((sum,b,i)=>sum+Math.max(b.high-b.low,Math.abs(b.high-recent[i].close),Math.abs(b.low-recent[i].close)),0)/14;
 const flow=sharedClosedPressure(rows,at);
 return positive(a)&&sign*(prev.price-last.price)>=a&&sign*(rows.at(-1).close-last.price)>=.25*a&&flow?.sign===sign;
}
function trend(rows){
 const c=rows.map(b=>b.close),fast=ema(c,20),slow=ema(c,50),last=c.at(-1);
 return fast>slow&&last>fast?'LONG':fast<slow&&last<fast?'SHORT':null;
}
const localClock=(at,tz)=>{
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:tz,weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(at).map(x=>[x.type,x.value]));
 return {weekday:!['Sat','Sun'].includes(p.weekday),minute:Number(p.hour)*60+Number(p.minute)};
};
export function sessionForMarket(group,at){
 // This is a strategy session preference, not an assertion that WEEX is open.
 if(group==='EQUITY'){const n=localClock(at,'America/New_York');return n.weekday&&n.minute>=575&&n.minute<945;}
 if(group==='FX'){const l=localClock(at,'Europe/London'),n=localClock(at,'America/New_York');
  return l.weekday&&l.minute>=480&&l.minute<990||n.weekday&&n.minute>=480&&n.minute<720;}
 return true;
}
function rollingVwap(rows){
 let v=0,p=0;for(const b of rows){v+=b.volume;p+=(b.high+b.low+b.close)/3*b.volume;}
 return v>0?p/v:null;
}
export function evaluateMarketEntry(symbol,one,five,fifteen,now=Date.now()){
 const group=marketClass(symbol),last=one?.at(-1);
 const no=reason=>({symbol,group,state:'NO_SETUP',reason});
 if(!group||!Number.isSafeInteger(now)||!last||last.closeTime>now-1000||now-last.closeTime>MARKET_ENTRY_POLICY.maxAgeMs)
  return no('STALE_MINUTE');
 const o=one.slice(-125),f=(five??[]).filter(b=>b.closeTime<=last.closeTime).slice(-125),t=(fifteen??[]).filter(b=>b.closeTime<=last.closeTime).slice(-125);
 if(!validBars(o,MIN,last.closeTime)||!validBars(f,FIVE,last.closeTime)||!validBars(t,FIFTEEN,last.closeTime)||
   last.closeTime-f.at(-1).closeTime>=FIVE||last.closeTime-t.at(-1).closeTime>=FIFTEEN)return no('CLOSED_CONTEXT_UNAVAILABLE');
 const match=o.find(b=>b.closeTime===f.at(-1).closeTime);
 if(!match||Math.abs(match.close-f.at(-1).close)>Math.max(1e-10,match.close*1e-7))return no('TIMEFRAME_MISMATCH');
 if(!sessionForMarket(group,last.closeTime))return no('OUTSIDE_MODEL_SESSION');
 const a1=atr(o),a5=atr(f),a15=atr(t),prev=o.at(-2),range=last.high-last.low,closes=o.map(b=>b.close);
 if(!positive(a1)||!positive(a5)||!positive(a15)||!positive(range))return no('NO_VOLATILITY');
 const body=Math.abs(last.close-last.open)/range;
 if(range>2.8*a1||body<.25)return no('EXHAUSTED_OR_WEAK_CANDLE');
 const avg=o.slice(-21,-1).reduce((s,b)=>s+b.volume,0)/20,rv=avg>0?last.volume/avg:null;
 const trend5=trend(f),trend15=trend(t);
 const side=group==='METALS'||group==='FX'?trend15:trend5;
 if(!side||group==='CRYPTO'&&trend15!==side||group==='FX'&&trend5&&trend5!==side)return no('TREND_CONTEXT');
 const sign=side==='LONG'?1:-1;
 if(sign*(last.close-last.open)<=0||sign*(last.close-prev.close)<=0)return no('NO_DIRECTIONAL_RECLAIM');
 const rejection=side==='LONG'?(last.high-last.close)/range:(last.close-last.low)/range;
 if(rejection>.45)return no('REJECTED_RECLAIM');
 let trigger=false;
 if(group==='CRYPTO'){
  const e=ema(closes),p=ema(closes.slice(0,-1));
  trigger=sign*(prev.close-p)<=0&&sign*(last.close-e)>0&&Math.abs(last.close-e)<=a1&&
   (Number.isFinite(rv)&&rv>=.8||body>=.65);
 }else if(group==='METALS'){
  const old=o.slice(-14,-2);
  const level=side==='LONG'?Math.min(...old.map(b=>b.low)):Math.max(...old.map(b=>b.high));
  const sweep=side==='LONG'?Math.min(prev.low,last.low):Math.max(prev.high,last.high);
  trigger=sign*(sweep-level)<-.08*a1&&sign*(last.close-level)>0&&sign*(last.close-level)<=1.2*a1;
 }else if(group==='FX'){
  const old=o.slice(-14,-2);
  const level=side==='LONG'?Math.max(...old.map(b=>b.high)):Math.min(...old.map(b=>b.low));
  const touch=side==='LONG'?last.low:last.high;
  trigger=sign*(prev.close-level)>0&&sign*(touch-level)<=.2*a1&&sign*(touch-level)>=-.5*a1&&
   sign*(last.close-level)>0&&sign*(last.close-level)<=.9*a1;
  const e=ema(closes),p=ema(closes.slice(0,-1));
  trigger=trigger||(sign*(prev.close-p)<=0&&sign*(last.close-e)>0&&Math.abs(last.close-e)<=.75*a1);
 }else{
  const v=rollingVwap(o.slice(-20)),p=rollingVwap(o.slice(-21,-1));
  trigger=positive(v)&&positive(p)&&sign*(prev.close-p)<=0&&sign*(last.close-v)>0&&
   Math.abs(last.close-v)<=a1&&Number.isFinite(rv)&&rv>=1.15;
 }
 if(!trigger)return no('NO_LOCAL_TRIGGER');
 const structural=side==='LONG'?Math.min(...o.slice(-4).map(b=>b.low)):Math.max(...o.slice(-4).map(b=>b.high));
 return {state:'SETUP',symbol,group,method:MARKET_ENTRY_POLICY.classMethods[group],direction:side,
  exchange:'WEEX',at:last.closeTime,reference:last.close,atr1:a1,atr5:a5,atr15:a15,structural,
  five:f,relativeVolume:rv,nextConfirmation:nextFlowConfirmation(o,last.closeTime,side)};
}
export function planMarketEntry(s,q,now=Date.now(),variant='STRUCTURE'){
 const no=reason=>({ok:false,reason});
 if(!ENTRY_VARIANTS.includes(variant)||s?.state!=='SETUP'||!Number.isSafeInteger(now)||now-s.at>MARKET_ENTRY_POLICY.maxAgeMs||now<s.at||
  !q||![q.bid,q.ask].every(positive)||q.ask<q.bid||!Number.isFinite(q.time)||q.time>now+5000||now-q.time>30000)
  return no('STALE_OR_MISSING_WEEX_QUOTE');
 if(variant==='NEXT_ZIGZAG_FLOW'&&s.nextConfirmation!==true)return no('NEXT_STRUCTURE_OR_FLOW_UNCONFIRMED');
 const bracket=variant==='NEXT_ZIGZAG_FLOW'?'STRUCTURE':variant;
 const entry=(q.bid+q.ask)/2,sign=s.direction==='LONG'?1:-1;
 const group=marketClass(s.symbol),holdMinutes=marketHoldMinutes(s.symbol),baseAtr=group==='CRYPTO'?s.atr5:s.atr15;
 if(![entry,s.reference,s.atr1,baseAtr,s.structural].every(positive)||!group||group!==s.group||!['LONG','SHORT'].includes(s.direction))return no('INVALID_SETUP');
 const progress=sign*(entry-s.reference);
 if(progress>.65*s.atr1||progress<-.5*s.atr1)return no('PRICE_MOVED');
 // The stop belongs beyond local structure with a 5m volatility floor.
 // Target is capped at nearby known opposing structure, not an invented huge TP.
 const floor=bracket==='ATR_12_3'?1.2:bracket==='ATR_09_3'?.9:.65;
 const risk=Math.max(floor*baseAtr,sign*(entry-s.structural)+.10*s.atr1);
 if(risk>(bracket==='STRUCTURE'?1.5:1.7)*baseAtr||risk<=0)return no('STRUCTURAL_RISK');
 const stop=entry-sign*risk;
 let take=entry+sign*(bracket==='STRUCTURE'?Math.min(3*risk,3.5*baseAtr):3*baseAtr);
 const pivot=closestOpposingPivot(s.five,s.direction,entry,take);
 if(bracket==='STRUCTURE'&&positive(pivot))take=pivot-sign*.10*s.atr1;
 // Wider fixed-ATR challenger: target may be beyond a local pivot, but
 // the original 1R room rule remains for ATR_12_3. ATR_09_3 tests removing
 // only that heuristic; all quote, structural stop and net cost checks stay.
 const levels=checkEntryLevels({direction:s.direction,entry,stop,take,nearestLevel:bracket==='ATR_12_3'?pivot:null});
 if(!levels.ok)return no('NO_ROOM_TO_TARGET');
 const cost=assessNetCosts({exchange:'WEEX',direction:s.direction,entryMid:entry,stop,take,bid:q.bid,ask:q.ask});
 if(cost?.status!=='PASS_ESTIMATE')return no('WEEX_COST_RISK');
 const bookSideImbalance=Number.isFinite(q.bidQty)&&q.bidQty>=0&&Number.isFinite(q.askQty)&&q.askQty>=0&&q.bidQty+q.askQty>0?
  round(sign*(q.bidQty-q.askQty)/(q.bidQty+q.askQty)):null;
 return {ok:true,symbol:s.symbol,group:s.group,method:s.method,variant,direction:s.direction,holdMinutes,bookSideImbalance,
  exchange:'WEEX',at:s.at,entryAt:now,quoteTime:q.time,entry,stop,take,
  entrySpreadBps:cost.observedSpreadBps,netRR:cost.netRR,expiresAt:s.at+MARKET_ENTRY_POLICY.maxAgeMs};
}
export function evaluateMarketOutcome(plan,bars,first){
 const hold=plan?.holdMinutes;
 if(!plan?.ok||hold!==marketHoldMinutes(plan.symbol)||!validBars(bars,MIN,first+hold*MIN,hold)||bars.length!==hold||bars[0].time!==first)
  return {status:'MISSING'};
 const side=plan.direction==='LONG'?1:-1;let exit=bars.at(-1).close,status='TIMEOUT';
 for(const b of bars){
  if(side*(b.open-plan.stop)<=0){exit=b.open;status='SL';break;}
  if(side*(b.open-plan.take)>=0){exit=plan.take;status='TP';break;}
  const sl=side===1?b.low<=plan.stop:b.high>=plan.stop;
  const tp=side===1?b.high>=plan.take:b.low<=plan.take;
  // Conservative ordering when OHLC cannot resolve the sequence.
  if(sl){exit=plan.stop;status=tp?'AMBIGUOUS_AS_SL':'SL';break;}
  if(tp){exit=plan.take;status='TP';break;}
 }
 const half=plan.entrySpreadBps/20000,slip=.0003,fee=.0008;
 const inFill=plan.entry*(1+side*half)*(1+side*slip);
 const outFill=exit*(1-side*half)*(1-side*slip);
 const netBps=round(10000*(side*(outFill-inFill)-fee*(inFill+outFill))/plan.entry);
 return {status,netBps,grossBps:round(10000*side*(exit-plan.entry)/plan.entry)};
}
function unpack(rows,step){
 return Array.isArray(rows)?rows.map(([time,open,high,low,close,volume])=>({time,closeTime:time+step,open,high,low,close,volume})):null;
}
export function rankMarketSetups(setups,now=Date.now(),limit=4){
 const groups=['CRYPTO','METALS','FX','EQUITY'],offset=Math.floor(now/MIN)%groups.length;
 return [...setups].sort((a,b)=>(groups.indexOf(a.group)-offset+4)%4-(groups.indexOf(b.group)-offset+4)%4||a.symbol.localeCompare(b.symbol)).slice(0,limit);
}
export function sharedMarketSetups(oneBySymbol,rows,now=Date.now(),limit=4){
 if(!(oneBySymbol instanceof Map)||!Array.isArray(rows))return [];
 const setups=[];
 for(const r of rows){
  if(r?.exchange!=='WEEX'||r.status!=='ok')continue;
  const x=evaluateMarketEntry(r.symbol,oneBySymbol.get(r.symbol),unpack(r.forecastBars5m,FIVE),unpack(r.forecastBars15m,FIFTEEN),now);
  if(x.state==='SETUP')setups.push(x);
 }
 // Rotate the group ordering rather than starve small asset classes.
 return rankMarketSetups(setups,now,limit);
}
export function marketOutcomeSummary(rows){
 const valid=rows.filter(r=>Number.isFinite(r.netBps)),n=valid.length;
 return {candidates:rows.length,observed:n,positive:valid.filter(r=>r.netBps>0).length,
  missing:rows.length-n,meanNetBps:n?round(valid.reduce((s,r)=>s+r.netBps,0)/n):null,
  meanStressNetBps:n?round(valid.reduce((s,r)=>s+r.netBps,0)/n-10):null,
  tp:valid.filter(r=>r.status==='TP').length,sl:valid.filter(r=>r.status==='SL'||r.status==='AMBIGUOUS_AS_SL').length};
}
// Research only: documented WEEX v3 LAST kline fields 5 (base volume)
// and 9 (aggressive buy base volume). No assumptions for absent values.
export function makeTakerFlowIndex(raw,now){
 const map=new Map(),seen=new Set();
 if(!Array.isArray(raw)||raw.length>2000||!Number.isSafeInteger(now))return map;
 const number=x=>typeof x==='number'||typeof x==='string'&&x.trim()!==''?Number(x):NaN;
 for(const row of raw){
  if(!Array.isArray(row)||row.length<10)continue;
  const t=number(row[0]),end=number(row[6]),volume=number(row[5]),buy=number(row[9]);
  if(!Number.isSafeInteger(t)||t<=0||t%MIN||t+MIN>now-1000)continue;
  if(seen.has(t)){map.delete(t);continue;}
  seen.add(t);
  if(![t+MIN,t+MIN-1].includes(end)||!Number.isFinite(volume)||volume<0||
   !Number.isFinite(buy)||buy<0||buy>volume)continue;
  map.set(t,{volume,buy});
 }
 return map;
}
export function takerBuyShareAt(map,at){
 if(!(map instanceof Map)||!Number.isSafeInteger(at)||at%MIN)return null;
 let v=0,b=0;
 for(let i=5;i>=1;i--){
  const x=map.get(at-i*MIN);
  if(!x)return null;
  v+=x.volume;b+=x.buy;
 }
 return Number.isFinite(v)&&Number.isFinite(b)&&v>0?b/v:null;
}
export function summarizeTakerFlow(rows,boundary,hold){
 const panel=rs=>{
  const known=rs.filter(r=>Number.isFinite(r.takerBuyShare));
  const selected=known.filter(r=>r.direction==='LONG'?r.takerBuyShare>=.6:r.takerBuyShare<=.4);
  const rejected=known.filter(r=>!selected.includes(r));
  const base=marketOutcomeSummary(known),candidate=marketOutcomeSummary(selected);
  return {allBaseline:marketOutcomeSummary(rs),knownBaseline:base,candidate,
   rejected:marketOutcomeSummary(rejected),unknownFlow:rs.length-known.length,
   coveragePct:rs.length?round(100*known.length/rs.length):null,
   selectedPct:known.length?round(100*selected.length/known.length):null,
   liftNetBps:base.meanNetBps!==null&&candidate.meanNetBps!==null?round(candidate.meanNetBps-base.meanNetBps):null};
 };
 return {policy:'taker-flow-fixed-5m-60-40-v1',status:'HISTORICAL_ONLY',readyForPromotion:false,
  all:panel(rows),training:panel(rows.filter(r=>r.at+hold*MIN<boundary)),
  holdout:panel(rows.filter(r=>r.at>=boundary)),
  byDirection:Object.fromEntries(['LONG','SHORT'].map(d=>[d,panel(rows.filter(r=>r.direction===d))])),
  note:'Same STRUCTURE setups and brackets, same next-open and fee/spread assumptions. 5 fully closed minutes before entry; fixed 60/40 thresholds, no tuning. Missing flow stays unknown. Historical subset is not a new independent signal or proof of trading profit.',
  ordersSent:0,additionalCandleRequests:0,liveChanges:0};
}
export function replayMarketEntry(symbol,one,five,fifteen,{flowByTime=null}={}){
 const reasons={},results=Object.fromEntries(ENTRY_VARIANTS.map(v=>[v,[]]));
 const rejected=Object.fromEntries(ENTRY_VARIANTS.map(v=>[v,{}]));let lastAt=-Infinity,checked=0,setups=0;
 const boundary=one[Math.floor(one.length*.6)]?.closeTime??Infinity,hold=marketHoldMinutes(symbol);
 if(!hold)throw Error('UNSUPPORTED_MARKET');
 for(let i=64;i+hold<one.length;i++){
  const at=one[i].closeTime,now=at+1000;
  if(at-lastAt<Math.max(30,hold)*MIN)continue;
  const s=evaluateMarketEntry(symbol,one.slice(Math.max(0,i-124),i+1),five,fifteen,now);
  checked++;
  if(s.state!=='SETUP'){reasons[s.reason]=(reasons[s.reason]??0)+1;continue;}
  setups++;
  if(one[i+1]?.time!==at)continue;
  const p=one[i+1].open,half=MARKET_ENTRY_POLICY.assumedHistoricalSpreadBps/20000;
  const q={bid:p*(1-half),ask:p*(1+half),time:now};
  const plans=ENTRY_VARIANTS.map(v=>[v,planMarketEntry(s,q,now,v)]);
  // One common candidate and spacing, even when variants reject different brackets.
  if(plans.some(([,p])=>p.ok))lastAt=at;
  for(const [v,plan] of plans){
   if(!plan.ok){rejected[v][plan.reason]=(rejected[v][plan.reason]??0)+1;continue;}
   results[v].push({...evaluateMarketOutcome(plan,one.slice(i+1,i+1+hold),at),direction:s.direction,at,
    ...(flowByTime instanceof Map?{takerBuyShare:takerBuyShareAt(flowByTime,at)}:{})});
  }
 }
 const summarize=rows=>({all:marketOutcomeSummary(rows),
  training:marketOutcomeSummary(rows.filter(r=>r.at+hold*MIN<boundary)),
  holdout:marketOutcomeSummary(rows.filter(r=>r.at>=boundary)),
  byDirection:Object.fromEntries(['LONG','SHORT'].map(d=>[d,marketOutcomeSummary(rows.filter(r=>r.direction===d))]))});
 return {policy:MARKET_ENTRY_POLICY.version,group:marketClass(symbol),holdMinutes:hold,checked,setups,reasons,
  ...summarize(results.STRUCTURE),variants:Object.fromEntries(ENTRY_VARIANTS.map(v=>[v,{...summarize(results[v]),rejections:rejected[v]}])),
  ...(flowByTime instanceof Map?{takerFlow:summarizeTakerFlow(results.STRUCTURE,boundary,hold)}:{}),
  splitAt:boundary,historicalOnly:true,ordersSent:0,limitation:'Same candidate anchors; next 1m open, synthetic 4bps spread and 22bps fees/slippage round trip; funding and real fills not observed. Historical split cannot authorize live signals.'};
}
