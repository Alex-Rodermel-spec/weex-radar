// Separate causal SMART SCENARIO timing/exit study, not a live gate.
const M=60000,COST=26,DELAYS=[0,3,5,10,15],H=30;
const pos=x=>Number.isFinite(x)&&x>0;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.l,b.c)&&b.l<=Math.min(b.o,b.h,b.c);
const inside=(d,p,s,g)=>d*(p-s)>0&&d*(g-p)>0;
const stopHit=(d,b,s)=>d*( (d===1?b.l:b.h)-s)<=0;
const targetHit=(d,b,g)=>d*((d===1?b.h:b.l)-g)>=0;
// The same conservative execution rules are reused for active paper scenarios.
export function evaluateExitPath(seed,bars,delay=0,exitPolicy='BRACKET',{horizon=H,costBps=COST}={}){
 const {d,stop,target,first}=seed??{};
 if(![30,60,120,240].includes(horizon)||!Number.isFinite(costBps)||costBps<0||![1,-1].includes(d)||![stop,target].every(pos)||d*(target-stop)<=0||!Number.isSafeInteger(first)||first%M||!Array.isArray(bars)||bars.length>horizon||!Number.isInteger(delay)||delay<0||delay>=bars.length||!['BRACKET','REVERSAL','PROTECT_1R'].includes(exitPolicy)||!bars.every((b,i)=>valid(b,first+i*M)))return null;
 const b=bars[delay],entry=b.o;
 if(!inside(d,entry,stop,target)||bars.slice(0,delay).some(x=>stopHit(d,x,stop)||targetHit(d,x,target)))return {status:'SKIPPED',netBps:0};
  let exit=bars.at(-1).c,reason='TIME',exitAt=first+horizon*M,adverse=0,pendingExit=false,activeStop=stop;
  for(let i=delay;i<bars.length;i++){
   const x=bars[i];
   // Known opening gap has priority; dynamic exit uses next open, never the signal close.
   if(d*(x.o-activeStop)<=0){exit=x.o;reason='STOP_GAP';exitAt=x.t;break}
   if(d*(target-x.o)<=0){exit=target;reason='TARGET';exitAt=x.t;break}
   if(pendingExit){exit=x.o;reason='REVERSAL_NEXT_OPEN';exitAt=x.t;break}
   if(stopHit(d,x,activeStop)){exit=activeStop;reason=activeStop===stop?'STOP':'PROTECTED_STOP';exitAt=x.t+M;break}
   if(targetHit(d,x,target)){exit=target;reason='TARGET';exitAt=x.t+M;break}
   const previous=i===delay?entry:bars[i-1].c;
   adverse=d*(x.c-previous)<0?adverse+1:0;
   // Fixed two adverse closes + at least 10bps decline from entry.
   if(exitPolicy==='REVERSAL'&&adverse>=2&&10000*d*(x.c/entry-1)<=-10)pendingExit=true;
   // Only a completed close reaching 1R may tighten next candle's stop. No intrabar hindsight.
   if(exitPolicy==='PROTECT_1R'&&d*(x.c-entry)>=d*(entry-stop)){
    const protect=entry*(1+d*costBps/10000);
    if(d*(protect-activeStop)>0&&d*(target-protect)>0&&d*(x.c-protect)>0)activeStop=protect;
   }
  }
  return {status:reason==='TIME'&&bars.length<horizon?'ACTIVE':'MEASURED',entry,entryAt:b.t,exit,exitAt,reason,netBps:10000*d*(exit/entry-1)-costBps};
}
export function timingExitPaths(seed,bars){
 const {d,stop,target,first}=seed;
 if(![1,-1].includes(d)||![stop,target].every(pos)||d*(target-stop)<=0||!Number.isSafeInteger(first)||first%M||!Array.isArray(bars)||bars.length!==H||!bars.every((b,i)=>valid(b,first+i*M)))return null;
 return DELAYS.flatMap(delay=>['BRACKET','REVERSAL','PROTECT_1R'].map(exitPolicy=>{
  const base={delay,exitPolicy,calendarEnd:first+H*M};
  const b=bars[delay],entry=b.o;
  if(!inside(d,entry,stop,target)||bars.slice(0,delay).some(x=>stopHit(d,x,stop)||targetHit(d,x,target)))return {...base,status:'SKIPPED',netBps:0};
  return {...base,...evaluateExitPath(seed,bars,delay,exitPolicy)};
 }));
}
export function stepTimingExit(prior,row,now){
 const slot=row.live?.time,byTime=new Map(),pending=[],outcomes=[];
 for(const b of row.closedBars??[]){if(byTime.has(b.t))byTime.set(b.t,null);else byTime.set(b.t,b)}
 for(const p of prior?.pending??[]){
  if(p.symbol!==row.symbol||!Number.isSafeInteger(p.first)||p.first%M||slot-p.first>90*M)continue;
  if(slot<p.first+H*M){pending.push(p);continue}
  const a=Array.from({length:H},(_,i)=>byTime.get(p.first+i*M)),arms=timingExitPaths(p,a);
  outcomes.push({id:p.id,first:p.first,status:arms?'MEASURED':'MISSING_PATH',arms});
 }
 const s=row.scenario;
 if(s?.stage==='BREAK_OBSERVED'&&Number.isSafeInteger(s.observedAt)&&s.observedAt<=now&&now-s.observedAt<=10000&&[1,-1].includes(s.state?.d)){
  for(const hit of s.hits??[]){
   if(!hit.plan||hit.plan.netRR<=0||![3,5,15].includes(hit.minutes)||!['fib','retest'].includes(hit.zone))continue;
   const first=Math.ceil(s.observedAt/M)*M+M,id=[row.symbol,s.state.impulseId,hit.zone,hit.minutes].join(':');
   if(!pending.some(p=>p.id===id)&&!outcomes.some(p=>p.id===id))pending.push({id,symbol:row.symbol,first,d:s.state.d,stop:hit.plan.stop,target:hit.plan.target});
  }
 }
 return {policy:'scenario-timing-exit-v1',pending:pending.slice(-24),outcomes,notTrade:true,ordersSent:0};
}

