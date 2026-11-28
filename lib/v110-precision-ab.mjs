// №110: prospective OLD safe-phone-gate vs NEW precision gate, observed at
// the SAME frozen quote and time. NOT trading: hypothetical fixed-horizon markout.
// No exchange orders, credentials, notifications, external services, or backfill.
// A future quote is never a fill, and samples can be correlated across symbols.
import {createHash} from 'node:crypto';
export const PRECISION_AB_POLICY=Object.freeze({
 version:'v110-prospective-phone-ab-v1',horizonsMinutes:[5,15],
 maxObserveLagMinutes:2,maxPending:60,maxHistory:240,maxSeenIds:1200,
 maxQuoteLagSeconds:30,slippageBpsEachSide:3,feeBpsEachSide:8,
 minForDescriptiveStats:20,measuresRealTrading:false,
 autoPromotion:false,changesLive108:false,ordersSent:0,
 source:'PRE_PUBLICATION_SAME_QUOTE_PHONE_CANDIDATES'
});
const STRICT_REASONS=new Set(['WEAK_VOLUME','WEAK_OR_OPPOSING_ADX_DI',
 'VWAP_OPPOSING','MISSING_CHASE_EVIDENCE','EXTENDED_UNCONFIRMED']);
const MIN=60_000,round=(n,d=2)=>Number(n.toFixed(d));
const pos=n=>typeof n==='number'&&Number.isFinite(n)&&n>0;
const validQuote=(q,now)=>q&&pos(q.bid)&&pos(q.ask)&&q.ask>=q.bid&&
 Number.isSafeInteger(q.time)&&q.time<=now+5000&&
 now-q.time<=PRECISION_AB_POLICY.maxQuoteLagSeconds*1000&&
 (q.ask-q.bid)/((q.ask+q.bid)/2)<=0.004;
const idFor=s=>createHash('sha256').update(
 s.symbol+'|'+s.direction+'|'+s.candleCloseTime
 ).digest('hex').slice(0,32);
const unknown=()=>({status:'PENDING',netBps:null,moveBps:null,observedAt:null,observedLagMs:null});
const isUnresolved=r=>[5,15].some(h=>r.windows?.[h]?.status==='PENDING');
export function validPrecisionAbState(v){
 return v&&v.version===PRECISION_AB_POLICY.version&&
 Array.isArray(v.pending)&&v.pending.length<=PRECISION_AB_POLICY.maxPending&&
 Array.isArray(v.history)&&v.history.length<=PRECISION_AB_POLICY.maxHistory&&
 Array.isArray(v.seenIds)&&v.seenIds.length<=PRECISION_AB_POLICY.maxSeenIds&&
 v.pending.every(r=>typeof r.id==='string'&&/^[a-f0-9]{32}$/.test(r.id)&&
  Number.isSafeInteger(r.observedAt)&&['LONG','SHORT'].includes(r.direction)&&
  pos(r.entryMid)&&r.windows&&typeof r.windows==='object');
}
export function emptyPrecisionAbState(){
 return {version:PRECISION_AB_POLICY.version,pending:[],history:[],seenIds:[],
  totalCandidates:0,legacyEligible:0,newEligible:0,completed:0};
}
function observedMove(r,q,now){
 const side=r.direction==='LONG'?1:-1;
 const exitMid=(q.bid+q.ask)/2;
 // Conservative assumed market crossing: observed bid/ask + 3bps each side,
 // with 8bps taker fees each side. Still only a hypothetical mark-out.
 const entryHalf=r.entrySpreadBps/20000;
 const entryFill=r.entryMid*(1+side*entryHalf)*
  (1+side*PRECISION_AB_POLICY.slippageBpsEachSide/10000);
 const exitFill=(side===1?q.bid:q.ask)*
  (1-side*PRECISION_AB_POLICY.slippageBpsEachSide/10000);
 const net=side*(exitFill-entryFill)-
  PRECISION_AB_POLICY.feeBpsEachSide/10000*(entryFill+exitFill);
 return {status:'OBSERVED',moveBps:round(10000*side*(exitMid-r.entryMid)/r.entryMid),
  netBps:round(10000*net/r.entryMid),observedAt:now,observedLagMs:null};
}
function aggregate(rows,h,mode){
 const selected=rows.filter(r=>mode==='LEGACY'?r.legacyEligible:
  mode==='NEW'?r.newEligible:r.legacyEligible&&!r.newEligible);
 const observed=selected.filter(r=>r.windows[h]?.status==='OBSERVED');
 const noData=selected.filter(r=>r.windows[h]?.status==='NO_DATA').length;
 const n=observed.length;
 const sums=observed.reduce((acc,r)=>{
  const w=r.windows[h];acc.movement+=w.moveBps;acc.net+=w.netBps;
  if(w.moveBps>0)acc.favorable++;
  if(w.netBps>0)acc.netPositive++;
  return acc;
 },{movement:0,net:0,favorable:0,netPositive:0});
 return {candidateCount:selected.length,observed:n,noData,
  favorable:n>=PRECISION_AB_POLICY.minForDescriptiveStats?sums.favorable:null,
  favorablePct:n>=PRECISION_AB_POLICY.minForDescriptiveStats?
   round(100*sums.favorable/n):null,
  positiveHypotheticalNet:n>=PRECISION_AB_POLICY.minForDescriptiveStats?
   sums.netPositive:null,
  positiveHypotheticalNetPct:n>=PRECISION_AB_POLICY.minForDescriptiveStats?
   round(100*sums.netPositive/n):null,
  meanGrossMoveBps:n>=PRECISION_AB_POLICY.minForDescriptiveStats?
   round(sums.movement/n):null,
  meanHypotheticalNetBps:n>=PRECISION_AB_POLICY.minForDescriptiveStats?
   round(sums.net/n):null};
}
export function summarizePrecisionAb(raw){
 const state=validPrecisionAbState(raw)?raw:emptyPrecisionAbState();
 const all=state.history;
 return {mode:'V110_PROSPECTIVE_PHONE_PRECISION_AB',
  policy:PRECISION_AB_POLICY,status:all.length>=40?'DESCRIPTIVE_ONLY':'COLLECTING',
  firstStartedAt:state.history[0]?.observedAt||state.pending[0]?.observedAt||null,
  totalCandidates:state.totalCandidates,legacyEligible:state.legacyEligible,
  newEligible:state.newEligible,pending:state.pending.length,
  completed:state.completed,historyStored:state.history.length,
  byHorizon:Object.fromEntries([5,15].map(h=>[h,{
   legacy:aggregate(all,h,'LEGACY'),precision:aggregate(all,h,'NEW'),
   excludedByPrecision:aggregate(all,h,'EXCLUDED')
  }])),
  profitabilityProven:false,autoPromotion:false,realOrders:0,
  caveat:'Prospective paired fixed-horizon 5/15m WEEX mid-price markouts from the SAME candidates, not exchange executions. Proxy assumes 8bps taker fee + 3bps slippage PER SIDE and recorded entry/exit bid-ask. Missed intraminute prices, stops, latency, funding, market impact, spreads and opportunity cost can change outcomes. Not a strategy backtest; sequential forecasts and correlated coins reduce effective sample size. A better percentage can be noise; require independent days and real fill modeling before trading.'};
}
export function precisionAbDueSymbols(raw,now=Date.now()){
 if(!validPrecisionAbState(raw))return [];
 return [...new Set(raw.pending.filter(r=>[5,15].some(h=>{
  const w=r.windows[h];return w?.status==='PENDING'&&
   now>=r.observedAt+h*MIN&&now<=r.observedAt+
    (h+PRECISION_AB_POLICY.maxObserveLagMinutes)*MIN;
 })).map(r=>r.symbol))].slice(0,8);
}
export function stepPrecisionAb(raw,candidates=[],quotes={},now=Date.now()){
 if(!Array.isArray(candidates)||candidates.length>32||
  !Number.isSafeInteger(now)||now<=0)throw Error('AB_BAD_INPUT');
 if(raw!==null&&raw!==undefined&&!validPrecisionAbState(raw))
  throw Error('AB_INVALID_PRIVATE_STATE');
 const s=raw?structuredClone(raw):emptyPrecisionAbState();
 const pending=[];
 for(const r of s.pending){
  for(const h of [5,15]){
   const w=r.windows[h];
   if(w.status!=='PENDING')continue;
   const elapsed=now-r.observedAt-h*MIN;
   if(elapsed<0)continue;
   const q=quotes?.[r.symbol];
   if(elapsed<=PRECISION_AB_POLICY.maxObserveLagMinutes*MIN&&validQuote(q,now)){
    r.windows[h]=observedMove(r,q,now);
    r.windows[h].observedLagMs=elapsed;
   }else if(elapsed>PRECISION_AB_POLICY.maxObserveLagMinutes*MIN){
    r.windows[h]={status:'NO_DATA',netBps:null,moveBps:null,
     observedAt:null,observedLagMs:null};
   }
  }
  if(isUnresolved(r))pending.push(r);
  else{s.history.push(r);s.completed++;}
 }
 s.pending=pending;
 const seen=new Set(s.seenIds);
 for(const c of candidates){
  if(s.pending.length>=PRECISION_AB_POLICY.maxPending)break;
  if(!c||!/^[A-Z0-9]{2,24}$/.test(c.symbol||'')||
   !['LONG','SHORT'].includes(c.direction)||
   !Number.isSafeInteger(c.candleCloseTime)||
   !Number.isSafeInteger(c.observedAt)||
   c.observedAt>now||now-c.observedAt>90_000||
   c.candleCloseTime>c.observedAt||
   c.observedAt-c.candleCloseTime>90_000||
   !pos(c.entryMid)||!Number.isFinite(c.entrySpreadBps)||
   c.entrySpreadBps<0||c.entrySpreadBps>40)continue;
  const decision=c.phoneDecision;
  const legacy=decision==='PHONE_LONG_SHORT'||STRICT_REASONS.has(decision);
  if(!legacy)continue;
  const id=idFor(c);
  if(seen.has(id))continue;
  seen.add(id);s.totalCandidates++;s.legacyEligible++;
  if(decision==='PHONE_LONG_SHORT')s.newEligible++;
  s.pending.push({id,symbol:c.symbol,direction:c.direction,
   candleCloseTime:c.candleCloseTime,observedAt:c.observedAt,
   entryMid:c.entryMid,entrySpreadBps:c.entrySpreadBps,
   legacyEligible:true,newEligible:decision==='PHONE_LONG_SHORT',
   phoneDecision:decision,
   policyVersion:PRECISION_AB_POLICY.version,
   windows:{5:unknown(),15:unknown()}});
 }
 s.seenIds=[...seen].slice(-PRECISION_AB_POLICY.maxSeenIds);
 s.history=s.history.slice(-PRECISION_AB_POLICY.maxHistory);
 return s;
}
