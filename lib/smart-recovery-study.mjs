// SMART RECOVERY v1. Research only; no notifications, orders or live gate changes.
const M=60000,COST=26,STOP=50,TP=125,END=30,DELAYS=[1,3,5,10,15];
const pos=x=>Number.isFinite(x)&&x>0;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c)&&Number.isFinite(b.v)&&b.v>=0;
const rnd=x=>Math.round(x*100)/100;
const move=(a,b,s)=>10000*s*(a/b-1);
// Proxy only: 5m break of previous 12 closed 5m bars, prior hour direction,
// last 5m volume <1.2 times preceding 20 bars. Not actual phone gate replay.
export function recoverySeed(a,at){
 if(a.length!==105||!a.every((b,i)=>valid(b,at-(105-i)*M)))return null;
 const last=a.slice(-5),prev=a.slice(-65,-5),price=last.at(-1).c;
 const volume=last.reduce((s,b)=>s+b.v,0),avg=a.slice(0,-5).reduce((s,b)=>s+b.v,0)/20;
 if(!pos(avg)||volume/avg>=1.2)return null;
 const trend=Math.sign(a.at(-6).c-a.at(-66).c);
 const sign=price>Math.max(...prev.map(b=>b.h))?1:price<Math.min(...prev.map(b=>b.l))?-1:0;
 if(!sign||trend!==sign)return null;
 return {at,sign,price,volumeRatio:volume/avg};
}
// Each checkpoint sees only completed candles. Require pullback >=15bps from
// the best observed close, followed by a close beyond both previous bars' extremes.
export function recoveryAt(seed,history,pressureSnapshot){
 const {at,sign,price}=seed;
 const observations=history.filter(b=>b.t>=at);
 let best=price,drawdown=0;
 for(const b of observations){
  best=sign===1?Math.max(best,b.c):Math.min(best,b.c);
  drawdown=Math.max(drawdown,-move(b.c,best,sign));
 }
 const last=history.at(-1),prev=history.slice(-3,-1);
 if(!last||prev.length!==2||!observations.length)return null;
 const level=sign===1?Math.max(...prev.map(b=>b.h)):Math.min(...prev.map(b=>b.l));
 const recovered=drawdown>=15&&sign*(last.c-level)>0;
 const p=pressureSnapshot(history.slice(-10));
 const flowKnown=p&&p.at===last.t+M&&Number.isFinite(p.buy5)&&Number.isFinite(p.deltaPp)&&Number.isFinite(p.priceMove5Bps);
 const aligned=flowKnown&&(sign===1?p.buy5>=55:p.buy5<=45);
 const opposedPrice=flowKnown&&(sign===1?p.buy5<=45:p.buy5>=55)&&sign*p.priceMove5Bps>=10;
 const improving=flowKnown&&sign*p.deltaPp>=5;
 return {recovered,flowKnown:!!flowKnown,aligned:!!aligned,opposedPrice:!!opposedPrice,improving:!!improving};
}
// Common calendar exit, 1 full minute execution lag. Fixed risk/target comparator.
// Conservative stop-first when both levels touched. Gap through stop at open;
// favorable gap capped at target. Never uses the decision candle as a fill.
export function recoveryOutcome(path,decisionAt,seedAt,sign){
 const start=decisionAt+M,end=seedAt+END*M,rows=path.filter(b=>b.t>=start&&b.t<end);
 if(rows.length!==(end-start)/M||!rows.length||!rows.every((b,i)=>valid(b,start+i*M)))return null;
 const entry=rows[0].o,stop=entry*(1-sign*STOP/10000),take=entry*(1+sign*TP/10000);
 let mae=0,mfe=0;
 for(const b of rows){
  const adverse=sign===1?b.l:b.h,favorable=sign===1?b.h:b.l;
  // Excursions on the exit candle may be after the model exit; report path
  // extremes separately from realized model return, not as fill evidence.
  mae=Math.min(mae,move(adverse,entry,sign));mfe=Math.max(mfe,move(favorable,entry,sign));
  const stopHit=sign*(adverse-stop)<=0,takeHit=sign*(favorable-take)>=0;
  let exit=null,reason=null;
  if(sign*(b.o-stop)<=0){exit=b.o;reason='STOP_GAP'}
  else if(sign*(b.o-take)>=0){exit=take;reason='TARGET_GAP'}
  else if(stopHit){exit=stop;reason=takeHit?'AMBIGUOUS_STOP_FIRST':'STOP'}
  else if(takeHit){exit=take;reason='TARGET'}
  if(exit!==null)return {entry,stop,take,exit,reason,netBps:rnd(move(exit,entry,sign)-COST),maeBps:rnd(mae),mfeBps:rnd(mfe)};
 }
 const exit=rows.at(-1).c;
 return {entry,stop,take,exit,reason:'HORIZON',netBps:rnd(move(exit,entry,sign)-COST),maeBps:rnd(mae),mfeBps:rnd(mfe)};
}
const MODELS=['immediate','delay1','delay3','delay5','delay10','delay15','recovery','recoveryAligned','recoveryReaction'];
export function smartRecoveryReplay(bars,pressureSnapshot){
 const now=bars.at(-1)?.t+M,cut=bars[Math.floor(bars.length*.6)]?.t??Infinity,rows=[];
 let seeds=0,pending=0,missing=0;
 for(let i=104;i<bars.length;i++){
  const at=bars[i].t+M;if(at%(5*M))continue;
  const seed=recoverySeed(bars.slice(i-104,i+1),at);if(!seed)continue;
  seeds++;const end=at+END*M;if(now<end){pending++;continue}
  const path=bars.slice(i+1,i+1+END);
  if(path.length!==END||!path.every((b,j)=>valid(b,at+j*M))){missing++;continue}
  const decisions={immediate:at};
  for(const d of DELAYS){
   const t=at+d*M;decisions['delay'+d]=t;
   const h=bars.slice(i-104,i+1+d),q=recoveryAt(seed,h,pressureSnapshot);
   if(q?.recovered){
    decisions.recovery??=t;
    if(q.aligned)decisions.recoveryAligned??=t;
    if(q.opposedPrice&&q.improving)decisions.recoveryReaction??=t;
   }
  }
  const arms=Object.fromEntries(MODELS.map(k=>[k,decisions[k]===undefined?null:recoveryOutcome(path,decisions[k],at,seed.sign)]));
  if(!arms.immediate||Object.keys(decisions).some(k=>!arms[k])){missing++;continue}
  rows.push({at,end,side:seed.sign,arms,decisions});
 }
 const mean=a=>a.length?rnd(a.reduce((s,v)=>s+v,0)/a.length):null;
 const panel=rs=>({n:rs.length,models:Object.fromEntries(MODELS.map(k=>{
  const selected=rs.filter(r=>r.arms[k]),a=selected.map(r=>r.arms[k]);
  return [k,{entered:a.length,skipped:rs.length-a.length,positive:a.filter(v=>v.netBps>0).length,
   meanNetPerTradeBps:mean(a.map(v=>v.netBps)),meanNetPerSeedBps:mean(rs.map(r=>r.arms[k]?.netBps??0)),
   pairedDeltaPerSeedBps:mean(rs.map(r=>(r.arms[k]?.netBps??0)-r.arms.immediate.netBps)),
   pairedDeltaEnteredBps:mean(selected.map(r=>r.arms[k].netBps-r.arms.immediate.netBps)),
   meanDelayMinutes:mean(selected.map(r=>(r.decisions[k]-r.at)/M)),target:a.filter(v=>v.reason.startsWith('TARGET')).length,stop:a.filter(v=>v.reason.includes('STOP')).length}];
 }))});
 const split=rs=>({all:panel(rs),long:panel(rs.filter(r=>r.side===1)),short:panel(rs.filter(r=>r.side===-1))});
 return {policy:'smart-recovery-proxy-v1',status:'HISTORICAL_DESCRIPTIVE_ONLY',seeds,complete:rows.length,pending,missing,all:split(rows),training:split(rows.filter(r=>r.end<=cut)),holdout:split(rows.filter(r=>r.at>=cut)),costProxyBps:COST,stopBps:STOP,targetBps:TP,commonExitMinutes:END,delayMinutes:1,overlapPossible:true,fundingIncluded:false,ordersSent:0,readyForPromotion:false,caveat:'Proxy low-volume breakout seeds, not actual rejected phone candidates. Fixed thresholds, no historical quote or actual fill. Overlapping seeds, short history, no proof of profitability. No-trade outcomes zero per seed.'};
}

// Replay caller-supplied runtime log evidence; never infer rejection from candles.
// The log contains the closed-candle reference, not the contemporaneous bid/ask.
// Round observation UP to a minute and add the same one-minute execution lag.
export function replayObservedRecovery(bars,receipt,pressureSnapshot){
 const {at,observedAt,price,direction}=receipt??{};
 const base={policy:'smart-recovery-observed-v1',provenance:'CALLER_SUPPLIED_LOG_REFERENCE',ordersSent:0,readyForPromotion:false,costProxyBps:COST,fundingIncluded:false};
 if(!Number.isSafeInteger(at)||at%(5*M)||!Number.isSafeInteger(observedAt)||observedAt<at||observedAt-at>90000||!pos(price)||!['LONG','SHORT'].includes(direction))return {...base,state:'INVALID'};
 const sign=direction==='LONG'?1:-1,start=Math.ceil(observedAt/M)*M,end=start+END*M,now=bars.at(-1)?.t+M;
 if(now<end)return {...base,state:'PENDING',start,end};
 const history=bars.filter(b=>b.t>=at-10*M&&b.t<end);
 if(history.length!==(end-at)/M+10||!history.every((b,i)=>valid(b,at-10*M+i*M)))return {...base,state:'MISSING'};
 if(Math.abs(history[9].c/price-1)>1e-8)return {...base,state:'REFERENCE_MISMATCH'};
 const decisions={immediate:start};
 const seed={at,sign,price};
 for(const d of DELAYS){
  const t=start+d*M;decisions['delay'+d]=t;
  const q=recoveryAt(seed,history.filter(b=>b.t<t),pressureSnapshot);
  if(q?.recovered){
   decisions.recovery??=t;
   if(q.aligned)decisions.recoveryAligned??=t;
   if(q.opposedPrice&&q.improving)decisions.recoveryReaction??=t;
  }
 }
 const arms=Object.fromEntries(MODELS.map(k=>[k,decisions[k]===undefined?null:recoveryOutcome(history,decisions[k],start,sign)]));
 if(Object.keys(decisions).some(k=>!arms[k]))return {...base,state:'MISSING'};
 return {...base,state:'OBSERVED',start,end,receipt,decisions,arms,stopBps:STOP,targetBps:TP,executionLagMinutes:1,commonExitMinutes:END};
}
