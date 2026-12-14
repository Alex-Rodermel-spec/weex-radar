// Forward-only paired research. Never changes the owner ledger or sends orders.
import {MEMORY_SYMBOLS} from '../memory-universe.mjs';
const M=60000,DAY=1440*M,POLICY='entry-exit-recovery-359-v1',MAX_PENDING=128;
const finite=Number.isFinite,pos=x=>finite(x)&&x>0,int=Number.isSafeInteger;
export const VARIANTS=Object.freeze({
 BASE_30:{h:30},CHASE_8:{h:30,chase:8},RR_1:{h:30,minRR:1},
 RETEST_8:{h:30,retest:true,chase:8},RETEST_RR:{h:30,retest:true,chase:8,minRR:1},
 TP1_30:{h:30,partial:true,protect:true},RECOVERY_60:{h:60,retest:true,chase:8,minRR:1,partial:true,protect:true,rev:true}
});
const keys=Object.keys(VARIANTS),phase=(s,t)=>t<s.since+7*DAY?'TRAIN':t<s.since+14*DAY?'HOLDOUT':'FORWARD';
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
const blank=()=>({expected:0,measured:0,skipped:0,missing:0,wins:0,net:0,stress:0,gross:0,cost:0,paired:0,pairedNet:0,pairedStress:0,days:[],reasons:{}});
const inc=(o,k)=>o[k]=(o[k]??0)+1;
const cohorts=()=>Object.fromEntries(keys.map(k=>[k,blank()]));
const makeArm=(p,spec)=>({state:'WAIT',scheduled:spec.retest?null:p.first});
const finish=(a,reason,at,exit,p)=>{a.state='DONE';a.reason=reason;a.exitAt=at;a.exit=exit;a.gross=10000*p.d*((a.partial?(p.take1+exit)/2:exit)/a.entry-1);a.net=a.gross-p.cost;};
const skip=(a,reason)=>{a.state='SKIP';a.reason=reason;};
const terminal=a=>['DONE','SKIP','MISSING'].includes(a.state);
const stopHit=(p,b,s=p.stop)=>p.d*((p.d===1?b.l:b.h)-s)<=0;
const takeHit=(p,b,g=p.take1)=>p.d*((p.d===1?b.h:b.l)-g)>=0;
export function advanceArm(p,a,spec,b){
 if(terminal(a))return;
 const d=p.d,t=b.t;
 if(a.state==='WAIT'){
  if(t<p.first){if(stopHit(p,b))skip(a,'PRE_STOP');else if(takeHit(p,b))skip(a,'PRE_TAKE1');else if(!spec.retest&&d*(b.c-p.level)<0)skip(a,'PRE_WRONG_SIDE_CLOSE');return;}
  if(a.scheduled===null){
   if(stopHit(p,b)||takeHit(p,b)){skip(a,'INVALIDATED_BEFORE_ENTRY');return;}
   if(d*((d===1?b.l:b.h)-p.level)<=0&&d*(b.c-p.level)>=0){a.scheduled=t+2*M;return;}
   if(t>=p.first+4*M)skip(a,'NO_RETEST');return;
  }
  if(t<a.scheduled){if(stopHit(p,b)||takeHit(p,b))skip(a,'INVALIDATED_BEFORE_ENTRY');return;}
  if(t!==a.scheduled||d*(p.take1-b.o)<=0||d*(b.o-p.stop)<=0||(!spec.retest&&d*(b.o-p.level)<0)||(spec.retest&&d*(b.o-p.level)<-0.3*Math.abs(p.level-p.stop))){skip(a,'ENTRY_OUTSIDE_PLAN');return;}
  const chase=10000*d*(b.o/p.level-1),risk=10000*d*(1-p.stop/b.o)+p.cost,reward=10000*d*(p.target/b.o-1)-p.cost;
  if(spec.chase!==undefined&&chase>spec.chase){skip(a,'CHASE_LIMIT');return;}
  if(spec.minRR!==undefined&&reward/risk<spec.minRR){skip(a,'LOW_FILL_NET_RR');return;}
  if(10000*d*(p.target/b.o-1)<=p.cost){skip(a,'TARGET_BELOW_COST');return;}
  a.state='OPEN';a.entry=b.o;a.entryAt=t;a.stop=p.stop;a.prev=b.o;a.adverse=0;
 }
 if(d*(b.o-a.stop)<=0){finish(a,'STOP_GAP',t,b.o,p);return;}
 if(d*(p.target-b.o)<=0){if(spec.partial)a.partial=true;finish(a,'TARGET',t,p.target,p);return;}
 if(a.exitNext){finish(a,'REVERSAL_NEXT_OPEN',t,b.o,p);return;}
 if(stopHit(p,b,a.stop)){finish(a,a.stop===p.stop?'STOP':'PROTECTED_STOP',t+M,a.stop,p);return;}
 // Stop-first on ambiguous OHLC bars; partial exit is modeled at the original TP1, not a better gap price.
 if(spec.partial&&!a.partial&&takeHit(p,b))a.partial=true;
 if(takeHit(p,b,p.target)){finish(a,'TARGET',t+M,p.target,p);return;}
 if(t+M>=p.first+spec.h*M){finish(a,'TIME',t+M,b.c,p);return;}
 a.adverse=d*(b.c-a.prev)<0?a.adverse+1:0;a.prev=b.c;
 if(spec.rev&&a.adverse>=2&&10000*d*(b.c/a.entry-1)<=-10)a.exitNext=true;
 // Only a closed candle can tighten the next candle's stop. Cover modeled
 // costs plus 10 bps stress, never loosen the original stop.
 if(spec.protect&&(a.partial||d*(b.c-a.entry)>=d*(a.entry-p.stop))){
  const next=a.entry*(1+d*(p.cost+10)/10000);
  if(d*(next-a.stop)>0&&d*(p.target-next)>0&&d*(b.c-next)>0)a.stop=next;
 }
}
function record(s,p){
 const g=s.cohorts[p.phase],base=p.arms.BASE_30;
 for(const k of keys){const a=p.arms[k],z=g[k];z.expected++;inc(z.reasons,a.reason??a.state);
  if(a.state==='MISSING')z.missing++;else if(a.state==='SKIP')z.skipped++;else if(a.state==='DONE'){
   z.measured++;z.wins+=Number(a.net>0);z.net+=a.net;z.stress+=a.net-10;z.gross+=a.gross;z.cost+=p.cost;
   const day=Math.floor(a.entryAt/DAY);if(!z.days.includes(day)&&z.days.length<32)z.days.push(day);
  }
  if(['DONE','SKIP'].includes(a.state)&&['DONE','SKIP'].includes(base.state)){const v=a.state==='DONE'?a.net:0,b=base.state==='DONE'?base.net:0;z.paired++;z.pairedNet+=v-b;z.pairedStress+=(a.state==='DONE'?v-10:0)-(base.state==='DONE'?b-10:0);}
 }
 s.resolved++;s.recent.push({id:p.id,symbol:p.symbol,direction:p.d===1?'LONG':'SHORT',first:p.first,phase:p.phase,arms:Object.fromEntries(keys.map(k=>{const a=p.arms[k];return [k,{state:a.state,reason:a.reason,entryAt:a.entryAt??null,exitAt:a.exitAt??null,net:a.net??null}];}))});s.recent=s.recent.slice(-6);
}
export function stepRecoveryStudy(prior,timing,rows,slot,now){
 if(prior?.state==='INCOMPLETE')return prior;
 if(!int(slot)||slot%M||!int(now)||now<slot||now>=slot+M||prior?.slot>=slot)return prior??null;
 const s=prior?.policy===POLICY?structuredClone(prior):{policy:POLICY,since:slot,slot:slot-M,cycles:0,missingCycles:0,inputMissing:0,offered:0,resolved:0,capacityRefused:0,boundaryRefused:0,pending:[],cohorts:{TRAIN:cohorts(),HOLDOUT:cohorts(),FORWARD:cohorts()},recent:[]};
 s.cycles++;s.missingCycles+=Math.max(0,(slot-s.slot)/M-1);s.slot=slot;
 const by=new Map();for(const r of rows??[])by.set(r.symbol,by.has(r.symbol)?null:r);
 const maps=new Map();function bars(symbol){if(!maps.has(symbol)){const m=new Map();for(const b of by.get(symbol)?.closedBars??[])m.set(b.t,m.has(b.t)?null:b);maps.set(symbol,m);}return maps.get(symbol);}
 const pending=[];
 for(const p of s.pending){
  const map=bars(p.symbol),end=Math.min(slot,p.first+60*M);
  while(p.cursor<end&&!keys.every(k=>terminal(p.arms[k]))){
   const b=map.get(p.cursor);
   if(!valid(b,p.cursor)){
    if(slot-p.cursor<=3*M)break;
    for(const a of Object.values(p.arms))if(!terminal(a)){a.state='MISSING';a.reason='MISSING_CLOSED_PATH';}
    break;
   }
   for(const k of keys)advanceArm(p,p.arms[k],VARIANTS[k],b);p.cursor+=M;
  }
  if(keys.every(k=>terminal(p.arms[k])))record(s,p);else pending.push(p);
 }
 s.pending=pending;
 if(timing?.slot!==slot){s.inputMissing++;return s;}
 for(const q of timing.pending??[]){
  if(q.checkFrom!==slot||q.observedAt!==now||!MEMORY_SYMBOLS.includes(q.symbol)||![1,-1].includes(q.d)||![q.level,q.stop,q.take1,q.target].every(pos)||!finite(q.cost)||q.cost<0||!(q.plan?.rewardBps>0)||!int(q.first)||q.first%M||q.first<=slot||q.first>slot+3*M)continue;
  if(s.pending.some(p=>p.id===q.id))continue;
  s.offered++;
  if(phase(s,q.first)!==phase(s,q.first+60*M)){s.boundaryRefused++;continue;}
  if(s.pending.length>=MAX_PENDING){s.capacityRefused++;continue;}
  const {id,symbol,d,first,checkFrom,level,stop,take1,target,cost}=q;
  const p={id,symbol,d,first,checkFrom,level,stop,take1,target,cost,cursor:checkFrom,phase:phase(s,first),};
  p.arms=Object.fromEntries(keys.map(k=>[k,makeArm(p,VARIANTS[k])]));s.pending.push(p);
 }
 return s;
}
export function recoveryStudyView(s,now){
 if(s?.policy!==POLICY)return null;
 if(s.state==='INCOMPLETE')return {policy:POLICY,state:s.state,reason:s.reason,slot:s.slot,notTrade:true,ordersSent:0,changesPortfolio:false,automaticPromotion:false};
 const eligible=(z,min)=>z.measured>=min&&z.days.length>=3&&z.expected>0&&z.missing/z.expected<=.05&&z.paired/z.expected>=.95&&z.net>0&&z.stress>0&&z.pairedNet>0&&z.pairedStress>0;
 const trainingComplete=s.slot>=s.since+7*DAY,holdoutComplete=s.slot>=s.since+14*DAY;
 const candidate=trainingComplete?keys.filter(k=>k!=='BASE_30'&&eligible(s.cohorts.TRAIN[k],100)).sort((a,b)=>s.cohorts.TRAIN[b].pairedStress-s.cohorts.TRAIN[a].pairedStress||a.localeCompare(b))[0]??null:null;
 const validated=!!(candidate&&holdoutComplete&&eligible(s.cohorts.HOLDOUT[candidate],60));
 return {policy:POLICY,state:now-s.slot>=3*M?'STALE':'SHADOW',slot:s.slot,since:s.since,phase:phase(s,s.slot),cycles:s.cycles,missingCycles:s.missingCycles,inputMissing:s.inputMissing,offered:s.offered,resolved:s.resolved,pending:s.pending.length,capacityRefused:s.capacityRefused,boundaryRefused:s.boundaryRefused,cohorts:s.cohorts,recent:s.recent,candidate,validated,automaticPromotion:false,changesPortfolio:false,notTrade:true,ordersSent:0,fundingVerified:false,notes:'Separate #359 forward cohort. Same candidate stream as #356, BASE_30 control; 8bps chase cap, 1.0 net RR, confirmed retest without ROOM gate, 50% TP1 and next-bar cost+stress protection. Proportional modeled fees, not executable fills. 128 in-flight technical cap, missing data counted. 7d train + 7d holdout, no automatic promotion. Funding and liquidation unknown.'};
}
