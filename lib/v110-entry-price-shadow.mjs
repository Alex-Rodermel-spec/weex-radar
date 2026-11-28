// №110: FROZEN hypothetical LONG/SHORT pullback level and 5/15m
// strictly future closed-candle OHLC touch/reversal audit.
// No real fills, authenticated quotes, leverage, orders or notifications.
// A high/low touch never proves that a limit order was filled.
const MIN=60000,DAY=86400000;
const SOURCE='V110_ENTRY_PRICE_PULLBACK_RESEARCH_V1';
const SIDES=new Set(['LONG_BIAS','SHORT_BIAS']);
const RESULTS=new Set(['PENDING','NO_DATA','NOT_TOUCHED','TOUCHED_NO_EXIT',
 'TARGET','STOP','AMBIGUOUS']);
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const positive=n=>finite(n)&&n>0;
const round=(v,k=8)=>Number(v.toFixed(k));
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const rate=(a,b)=>b?round(100*a/b,1):null;
const day=x=>new Date(x).toISOString().slice(0,10);
const sign=d=>d==='LONG_BIAS'?1:-1;
const empty=()=>({status:'PENDING',touchedAt:null});
export const V110_ENTRY_PRICE_POLICY=Object.freeze({
 version:'v110-entry-price-closed-1m-ohlc-5m15m-v1',
 horizonMinutes:[5,15],minPullbackBps:4,maxPullbackBps:30,
 atrPullbackFraction:0.4,minStopBps:24,maxStopBps:110,
 atrStopMultiplier:1.5,assumedRoundTripCostBps:22,
 netRewardToRiskTarget:1.7,minDescriptiveSample:30,minDistinctDays:5,
 referenceSource:'already-closed WEEX 1m ATR and 5m EMA20',
 noOrderBook:true,noExecutionFills:true,noMarketRequests:true,
 noCron:true,noNtfy:true,noTradingChanges:true,autoPromote:false
});
export function freezeV110EntryPrice(d,setup,now=Date.now()){
 if(!setup||setup.frozenAt!==now||!SIDES.has(setup.direction)||
  !Number.isSafeInteger(now)||!d?.available||d.exchange!=='WEEX'||
  !Array.isArray(d.timeframes)||d.timeframes.length!==3)return null;
 const [one,five]=d.timeframes,side=setup.direction,k=sign(side);
 if(one.direction!==side||!Number.isSafeInteger(one.closedAt)||
  one.closedAt>now||now-one.closedAt>2*MIN||
  !Number.isSafeInteger(five.closedAt)||
  five.closedAt!==Math.floor((now-1000)/(5*MIN))*5*MIN||
  ![one.price,one.atr14,five.ema20].every(positive))return null;
 const atrBps=one.atr14/one.price*10000;
 if(atrBps<1||atrBps>250)return null;
 const emaPullbackBps=k*(one.price-five.ema20)/one.price*10000;
 const useEma=emaPullbackBps>=V110_ENTRY_PRICE_POLICY.minPullbackBps&&
  emaPullbackBps<=V110_ENTRY_PRICE_POLICY.maxPullbackBps;
 const pullbackBps=useEma?emaPullbackBps:
  clamp(atrBps*V110_ENTRY_PRICE_POLICY.atrPullbackFraction,
   V110_ENTRY_PRICE_POLICY.minPullbackBps,
   V110_ENTRY_PRICE_POLICY.maxPullbackBps);
 const riskBps=clamp(atrBps*V110_ENTRY_PRICE_POLICY.atrStopMultiplier,
  V110_ENTRY_PRICE_POLICY.minStopBps,V110_ENTRY_PRICE_POLICY.maxStopBps);
 // Conservative what-if target: modeled fees and slippage = 22bps
 // round-trip; no claim this target can be reached in 5/15 minutes.
 const cost=V110_ENTRY_PRICE_POLICY.assumedRoundTripCostBps;
 const targetBps=V110_ENTRY_PRICE_POLICY.netRewardToRiskTarget*(riskBps+cost)+cost;
 const entry=round(one.price*(1-k*pullbackBps/10000));
 const stop=round(entry*(1-k*riskBps/10000));
 const take=round(entry*(1+k*targetBps/10000));
 if(![entry,stop,take].every(positive)||entry===stop||entry===take||
  (k===1&&!(stop<entry&&entry<take))||
  (k===-1&&!(take<entry&&entry<stop)))return null;
 return {source:SOURCE,direction:side,frozenAt:now,
  reference:round(one.price),entry,stop,take,
  basis:useEma?'CLOSED_5M_EMA20_RETEST':'CLOSED_1M_ATR_PULLBACK',
  pullbackBps:round(pullbackBps,2),riskBps:round(riskBps,2),
  targetBps:round(targetBps,2),
  assumedRoundTripCostBps:cost};
}
export function normalizeV110EntryPrice(plan,row,now=Date.now()){
 if(plan===null)return null;
 if(!plan||plan.source!==SOURCE||!SIDES.has(plan.direction)||
  plan.direction!==row.direction||plan.frozenAt!==row.frozenAt||
  !Number.isSafeInteger(plan.frozenAt)||plan.frozenAt>now||
  !['CLOSED_5M_EMA20_RETEST','CLOSED_1M_ATR_PULLBACK'].includes(plan.basis)||
  ![plan.reference,plan.entry,plan.stop,plan.take].every(positive)||
  ![plan.pullbackBps,plan.riskBps,plan.targetBps].every(positive)||
  plan.pullbackBps<3.9||plan.pullbackBps>30.1||
  plan.riskBps<23.9||plan.riskBps>110.1||
  plan.targetBps<60||plan.targetBps>260||
  plan.assumedRoundTripCostBps!==22)return undefined;
 const k=sign(plan.direction);
 if((k===1&&!(plan.stop<plan.entry&&plan.entry<plan.take&&plan.entry<plan.reference))||
  (k===-1&&!(plan.take<plan.entry&&plan.entry<plan.stop&&plan.entry>plan.reference)))
  return undefined;
 // Only parse existing frozen values; never rebuild from current candles.
 return {source:SOURCE,direction:plan.direction,frozenAt:plan.frozenAt,
  reference:plan.reference,entry:plan.entry,stop:plan.stop,take:plan.take,
  basis:plan.basis,pullbackBps:plan.pullbackBps,
  riskBps:plan.riskBps,targetBps:plan.targetBps,
  assumedRoundTripCostBps:22};
}
export function normalizeV110EntryOutcome(outcome){
 if(!outcome||!RESULTS.has(outcome.status)||
  (outcome.touchedAt!==null&&!Number.isSafeInteger(outcome.touchedAt)))
  return null;
 return {status:outcome.status,touchedAt:outcome.touchedAt};
}
// Re-score only when the complete future window consists of consecutive,
// uniquely-timestamped, finalized 1m OHLC bars. A close can never replace
// within-candle high/low evidence. Any same-candle entry+exit is AMBIGUOUS;
// target and stop in one later bar are also ambiguous.
export function scoreV110EntryPrice(plan,bars,now=Date.now(),minutes=5){
 const pending=()=>empty();
 if(![5,15].includes(minutes)||!Number.isSafeInteger(now)||
  !Array.isArray(bars)||bars.length>500)return pending();
 const ref={direction:plan?.direction,frozenAt:plan?.frozenAt};
 if(!normalizeV110EntryPrice(plan,ref,now))return pending();
 const start=Math.ceil((plan.frozenAt+1)/MIN)*MIN;
 const needed=Array.from({length:minutes},(_,i)=>start+i*MIN);
 if(needed.at(-1)+MIN>now-1000)return pending();
 const map=new Map(),duplicate=new Set();
 for(const b of bars){
  if(!Number.isSafeInteger(b?.time)||b.time%MIN!==0||
   b.time<start||b.time>=start+minutes*MIN||
   b.time+MIN>now-1000||b.closeTime!==b.time+MIN||
   ![b.open,b.high,b.low,b.close].every(positive)||
   b.high<Math.max(b.open,b.close,b.low)||
   b.low>Math.min(b.open,b.close))continue;
  if(map.has(b.time))duplicate.add(b.time);
  else map.set(b.time,b);
 }
 if(needed.some(t=>!map.has(t)||duplicate.has(t)))return pending();
 const k=sign(plan.direction);
 let touched=null;
 for(const t of needed){
  const b=map.get(t);
  const touch=k===1?b.low<=plan.entry:b.high>=plan.entry;
  const stopHit=k===1?b.low<=plan.stop:b.high>=plan.stop;
  const targetHit=k===1?b.high>=plan.take:b.low<=plan.take;
  if(touched===null){
   if(!touch)continue;
   touched=t+MIN;
   if(stopHit||targetHit)
    return {status:'AMBIGUOUS',touchedAt:touched};
   // Even with entry-only range the order could be unfilled due to queue,
   // spread or quote/tick constraints; report as hypothetical touch only.
  }else{
   if(stopHit&&targetHit)return {status:'AMBIGUOUS',touchedAt:touched};
   if(stopHit)return {status:'STOP',touchedAt:touched};
   if(targetHit)return {status:'TARGET',touchedAt:touched};
  }
 }
 return touched===null?{status:'NOT_TOUCHED',touchedAt:null}:
  {status:'TOUCHED_NO_EXIT',touchedAt:touched};
}
export function summarizeV110EntryPriceStudy(rows,now=Date.now()){
 const base={mode:'V110_ENTRY_PRICE_5M_15M_PROSPECTIVE',
  policy:V110_ENTRY_PRICE_POLICY,status:'COLLECTING',
  recommendation:'RESEARCH_ONLY',profitsProven:false,
  live108Changed:false,ordersSent:0,phoneAlerts:0,
  warning:'A future 1m high/low touch is NOT a WEEX limit fill. No historical order book, tick-size, fill queue, latency or leverage model. Same-minute entry and exit is AMBIGUOUS; NO_DATA is not a win. The frozen entry price is a hypothetical research candidate, not an instruction to trade.'};
 if(!Array.isArray(rows)||rows.length>3500||
  !Number.isSafeInteger(now)||now<=0)return {...base,status:'INVALID_INPUT'};
 const selected=rows.filter(r=>r&&r.entryPricePlan&&r.entryPriceOutcomes&&
  r.entrySetup&&['POSSIBLE_IN_5_OR_15','CONTROL_NOT_READY'].includes(r.entrySetup.status)&&
  r.frozenAt<=now&&r.frozenAt>now-14*DAY);
 const panel=(items,h)=>{
  const mature=items.filter(r=>r.frozenAt+(h+2)*MIN<=now);
  const counts=Object.fromEntries([...RESULTS].map(s=>[s,0]));
  let touched=0;const days=new Set();
  for(const r of mature){
   const status=r.entryPriceOutcomes[h]?.status;
   if(status in counts)counts[status]++;
   else counts.NO_DATA++;
   if(['TARGET','STOP','AMBIGUOUS','TOUCHED_NO_EXIT'].includes(status)){
    touched++;days.add(day(r.frozenAt));
   }
  }
  const resolved=counts.TARGET+counts.STOP;
  const n=resolved+counts.TOUCHED_NO_EXIT+counts.AMBIGUOUS+counts.NOT_TOUCHED;
  const qualified=n>=V110_ENTRY_PRICE_POLICY.minDescriptiveSample&&
   new Set(mature.filter(r=>r.entryPriceOutcomes[h]?.status!=='NO_DATA'&&
    r.entryPriceOutcomes[h]?.status!=='PENDING').map(r=>day(r.frozenAt))).size>=
   V110_ENTRY_PRICE_POLICY.minDistinctDays;
  return {matured:mature.length,observed:n,pending:counts.PENDING,
   noData:counts.NO_DATA,notTouched:counts.NOT_TOUCHED,
   touched,ambiguous:counts.AMBIGUOUS,noExit:counts.TOUCHED_NO_EXIT,
   target:counts.TARGET,stop:counts.STOP,
   touchedPct:qualified?rate(touched,n):null,
   targetPctOfResolved:qualified&&resolved>=30?rate(counts.TARGET,resolved):null,
   sampleDistinctDays:days.size};
 };
 const groups=Object.fromEntries(['possible','control'].map((name)=>{
  const sample=selected.filter(r=>r.entrySetup.status===
   (name==='possible'?'POSSIBLE_IN_5_OR_15':'CONTROL_NOT_READY'));
  return [name,{total:sample.length,
   byDirection:Object.fromEntries(['LONG_BIAS','SHORT_BIAS'].map(d=>{
    const rows=sample.filter(r=>r.direction===d);
    return [d,{5:panel(rows,5),15:panel(rows,15)}];
   })),
   horizons:{5:panel(sample,5),15:panel(sample,15)}}];
 }));
 return {...base,archivedPlans:selected.length,groups,
  sampleCollection:'Same existing rotating four-of-sixteen crypto OIDC job; earlier records without frozen plans remain excluded.'};
}
