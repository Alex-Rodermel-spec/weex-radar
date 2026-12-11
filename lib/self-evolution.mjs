// Prospective, bounded self-evolution of research strategies. No trading or notifications.
// Fixed calendar opportunities, identical fills/costs, frozen holdout and paper-only selection.
const M=60000, DAY=1440*M, PERIOD=20*M, COST=26, STRESS=10;
const POLICY='weex-self-evolution-v1';
const ARMS=['B4_FIB','B4','B8','B12'];
const BASE=ARMS[0];
const MIN_TRADES=100, MIN_COVERAGE=.9, DAYS=3;
const pos=x=>Number.isFinite(x)&&x>0;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
function path(row,start,end){
 const map=new Map();
 for(const b of row?.closedBars??[])map.set(b.t,map.has(b.t)?null:b);
 const a=Array.from({length:(end-start)/M},(_,i)=>map.get(start+i*M));
 return a.length&&a.every((b,i)=>valid(b,start+i*M))?a:null;
}
function directions(r,slot,now){
 if(!r||r.live?.time!==slot||!Number.isFinite(r.at)||r.at>now||now-r.at>30000||now>=slot+M)return null;
 const a=path(r,slot-13*M,slot);if(!a)return null;
 const c=a.at(-1),d=n=>{const p=a.slice(-n-1,-1);return c.c>Math.max(...p.map(b=>b.h))?1:c.c<Math.min(...p.map(b=>b.l))?-1:0;};
 const b4=d(4),zones=[60,240].map(n=>r.fib?.[n]).filter(z=>z?.state==='TOUCHED'&&z.slot===slot&&Number.isSafeInteger(z.touchAt)&&z.touchAt<=slot&&slot-z.touchAt<=15*M&&[1,-1].includes(z.d)&&pos(z.origin));
 const fib=new Set(zones.map(z=>z.d));
 return {B4_FIB:fib.size===1&&fib.has(b4)?b4:0,B4:b4,B8:d(8),B12:d(12)};
}
const metric=()=>({trades:0,net:0,stress:0,positive:0,mae:0});
const dayRecord=()=>({expected:0,measured:0,missing:0,arms:Object.fromEntries(ARMS.map(k=>[k,metric()]))});
function elapsedDays(s,slot){return s.plan?s.plan.filter(d=>slot>=d.start+DAY).length:Math.floor((slot-s.epoch)/DAY);}
function phaseFor(s,slot){const d=elapsedDays(s,slot);return d<DAYS?'TRAIN':d<2*DAYS?'HOLDOUT':'MONITOR';}
function record(s,p){return s.days[p.day]??=dayRecord();}
function settle(s,p,r,slot){
 if(slot<p.end)return false;
 const a=path(r,p.first,p.end);
 if(!a&&slot<p.end+2*M)return false;
 const day=record(s,p);
 if(!a){day.missing++;return true;}
 day.measured++;
 for(const k of ARMS){
  const d=p.directions[k];if(!d)continue;
  const e=a[0].o,net=10000*d*(a.at(-1).c/e-1)-COST,m=day.arms[k];
  m.trades++;m.net+=net;m.stress+=net-STRESS;m.positive+=Number(net>0);
  m.mae+=Math.max(0,...a.map(b=>-10000*d*((d===1?b.l:b.h)/e-1)));
 }
 return true;
}
function summarizeDays(s,start,end,k){
 const days=Array.from({length:end-start},(_,i)=>s.days[start+i]??dayRecord());
 const sum=f=>days.reduce((a,b)=>a+f(b),0);
 const planned=(i,full=false)=>s.plan?(s.plan[i]?.slots??[]).reduce((n,[at,syms])=>n+((full||at<=s.slot)?syms.length:0),0):Math.min(72,Math.max(0,full?72:Math.floor((s.slot-(s.epoch+i*DAY))/PERIOD)+1))*s.universeSize;
 const expected=days.reduce((n,d,i)=>n+Math.max(d.expected,planned(start+i)),0),measured=sum(d=>d.measured),trades=sum(d=>d.arms[k].trades);
 const net=sum(d=>d.arms[k].net),stress=sum(d=>d.arms[k].stress),baseNet=sum(d=>d.arms[BASE].net);
 return {expected,measured,coverage:expected?measured/expected:0,trades,net,stress,baseNet,advantage:net-baseNet,positiveDays:days.filter((d,i)=>d.arms[k].stress>0&&d.arms[k].net>d.arms[BASE].net&&planned(start+i,true)>0&&d.measured/planned(start+i,true)>=MIN_COVERAGE).length,meanMaeBps:trades?sum(d=>d.arms[k].mae)/trades:null};
}
function qualifies(m){return m.trades>=MIN_TRADES&&m.coverage>=MIN_COVERAGE&&m.stress>0&&m.advantage>0&&m.positiveDays===DAYS;}
function freshState(slot){return {policy:POLICY,epoch:Math.ceil(slot/PERIOD)*PERIOD,slot:slot-M,days:{},pending:{},candidate:null,selected:BASE,phase:'TRAIN',trainingFrozen:false,holdoutFrozen:false,status:'COLLECTING',lastDecision:null,notTrade:true,changesLiveSignals:false};}
// Schedule is fixed before sampling. Non-session days do not count as training days.
function makePlan(epoch,symbols,eligible){
 const result=[];
 for(let i=0;i<32&&result.length<3*DAYS;i++){
  const start=epoch+i*DAY,slots=[];
  for(let at=start;at<start+DAY;at+=PERIOD){
   const syms=symbols.filter(symbol=>eligible(symbol,at));
   if(syms.length)slots.push([at,syms]);
  }
  if(slots.length)result.push({start,slots});
 }
 return result;
}
export function stepSelfEvolution(prior,rows,slot,now,symbols,eligible=null){
 if(prior?.policy===POLICY&&prior.slot>=slot)return prior;
 // Reset after an extended state loss rather than inventing observations.
 let s=prior?.policy===POLICY?structuredClone(prior):freshState(slot);
 if(slot-s.slot>3*M){s.status='GAP_IN_OBSERVATIONS';}
 const universe=[...new Set(symbols)].sort();s.universeSize=universe.length;if(eligible&&!s.plan)s.plan=makePlan(s.epoch,universe,eligible);const by=new Map(rows.map(r=>[r.symbol,r]));
 for(const [symbol,p] of Object.entries(s.pending))if(settle(s,p,by.get(symbol),slot))delete s.pending[symbol];
 // Advance phases once, before making new observations. No pending result can
 // modify the frozen selection. A phase with unresolved outcomes fails closed.
 const day=elapsedDays(s,slot);
 if(day>=DAYS&&!s.trainingFrozen){
  const ranked=ARMS.slice(1).map(k=>({k,...summarizeDays(s,0,DAYS,k)})).filter(qualifies).sort((a,b)=>b.advantage-a.advantage||a.k.localeCompare(b.k));
  s.trainingFrozen=true;s.candidate=Object.values(s.pending).some(p=>p.day<DAYS)?null:ranked[0]?.k??null;
  s.lastDecision={at:slot,reason:s.candidate?'TRAIN_WINNER_FROZEN':'NO_TRAIN_WINNER',candidate:s.candidate,metrics:ranked};
 }
 if(day>=2*DAYS&&!s.holdoutFrozen){
  const m=s.candidate?summarizeDays(s,DAYS,2*DAYS,s.candidate):null;
  const pass=m&&qualifies(m)&&!Object.values(s.pending).some(p=>p.day<2*DAYS);
  s.holdoutFrozen=true;s.selected=pass?s.candidate:BASE;s.status=pass?'PAPER_CHALLENGER_SELECTED':'HOLDOUT_REJECTED';
  s.lastDecision={at:slot,reason:s.status,candidate:s.candidate,metrics:m};
 }
 // Paper-only rollback every completed independent monitoring block. Missing
 // evidence is itself a reason to return to the conservative research baseline.
 if(day>=3*DAYS){
  const m=summarizeDays(s,2*DAYS,3*DAYS,s.selected);
  const old=s.selected,keep=old!==BASE&&qualifies(m)&&!Object.keys(s.pending).length;
  const decision={at:slot,reason:keep?'PAPER_MONITOR_PASSED':old!==BASE?'PAPER_ROLLBACK':'NEW_EXPERIMENT',candidate:old,metrics:m};
  // Start another fixed experiment; never carry a winner into live signals.
  s=freshState(slot);s.universeSize=universe.length;if(eligible)s.plan=makePlan(s.epoch,universe,eligible);s.lastDecision=decision;s.status=keep?'MONITOR_PASSED_RETEST':'NEW_EXPERIMENT';
 }
 s.phase=phaseFor(s,slot);
 // One decision per 20-minute calendar block, no replay of missed decisions.
 if(slot>=s.epoch&&slot%PERIOD===0){
  const index=elapsedDays(s,slot),scheduled=s.plan?(s.plan[index]?.slots.find(([at])=>at===slot)?.[1]??[]):universe;
  if(!scheduled.length){s.slot=slot;return s;}
  const d=s.days[index]??=dayRecord();
  for(const symbol of scheduled){
   d.expected++;
   const a=directions(by.get(symbol),slot,now);
   if(!a||s.pending[symbol]){d.missing++;continue;}
   s.pending[symbol]={day:index,first:slot+2*M,end:slot+17*M,directions:a};
  }
 }
 s.slot=slot;return s;
}
export function selfEvolutionSummary(s){
 if(!s)return null;
 const start=s.phase==='TRAIN'?0:s.phase==='HOLDOUT'?DAYS:2*DAYS;
 return {policy:POLICY,epoch:s.epoch,slot:s.slot,phase:s.phase,status:s.status,candidate:s.candidate,paperSelected:s.selected,baseline:BASE,pending:Object.keys(s.pending).length,metrics:Object.fromEntries(ARMS.map(k=>[k,summarizeDays(s,start,start+DAYS,k)])),lastDecision:s.lastDecision,notTrade:true,changesLiveSignals:false,ordersSent:0};
}
