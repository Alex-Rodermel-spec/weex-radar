// #370 bounded shadow research. Reuses frozen canonical plans, #367
// economics and baseline execution, existing ENTRY ROOM. No account or orders.
// New arms are deliberately different execution hypotheses, not exact #347 PnL.
import {MEMORY_SYMBOLS,memoryGroup} from '../memory-universe.mjs';
import {profileEvidence,advanceProfileArm,PROFILE_ARMS} from './market-profiles-367.mjs';
import {entryRoom} from './decision-desk-350.mjs';
import {sessionForMarket} from './mega-market-entry.mjs';
export const ENTRY_EXIT_370='entry-exit-370-v1';
const M=60000,DAY=1440*M,SPAN=7*DAY,WINDOW=252*M,MAX_PENDING=96;
const finite=Number.isFinite,int=Number.isSafeInteger,pos=x=>finite(x)&&x>0;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
export const GROUPS_370=['CRYPTO','METALS','FX','EQUITY'].flatMap(g=>['LONG','SHORT'].map(d=>g+'/'+d));
export const ARMS_370=Object.freeze({
 BASE_30:{h:30,control:true},ATR_COST:{h:30,control:true,atr:true},
 ATR_CHASE_ROOM_30:{h:30,atr:true,quality:true},
 ATR_DIRECT_120:{h:120,atr:true,quality:true},
 ATR_RETEST_60:{h:60,atr:true,quality:true,retest:true},
 ATR_RETEST_120:{h:120,atr:true,quality:true,retest:true},
 ATR_RETEST_240:{h:240,atr:true,quality:true,retest:true},
 ATR_RETEST_DECAY_120:{h:120,atr:true,quality:true,retest:true,decay:true},
 ATR_RETEST_PROTECT_120:{h:120,atr:true,quality:true,retest:true,protect:true},
 ATR_MAKER_120:{h:120,atr:true,quality:true,maker:true}
});
const KEYS=Object.keys(ARMS_370),PHASES=['TRAIN','HOLDOUT','FORWARD'];
const terminal=a=>['DONE','SKIP','MISSING'].includes(a.state);
const stop=(p,b)=>p.d*((p.d===1?b.l:b.h)-p.stop)<=0;
const take=(p,b)=>p.d*((p.d===1?b.h:b.l)-p.take1)>=0;
const inc=(o,k)=>o[k]=(o[k]??0)+1;
const phase=(s,t)=>PHASES[Math.min(2,Math.max(0,Math.floor((t-s.since)/SPAN)))];
const blank=()=>({expected:0,measured:0,skipped:0,missing:0,wins:0,net:0,stress:0,gains:0,losses:0,gross:0,cost:0,paired:0,pairedNet:0,pairedStress:0,days:[],reasons:{},mfeBps:0,maeBps:0,chaseBps:0,holdMinutes:0,source:{}});
const metrics=()=>Object.fromEntries(GROUPS_370.map(k=>[k,Object.fromEntries(KEYS.map(a=>[a,blank()]))]));
const mark=(a,state,reason)=>Object.assign(a,{state,reason});
const observedSource=q=>['COMMON','SMART_LINKED'].includes(q.source)?q.source:'UNKNOWN';
function arm(p,k){
 const spec=ARMS_370[k],a={state:'WAIT',scheduled:p.first,orderAt:null};
 if(spec.atr&&(!pos(p.evidence.atr)||!finite(p.evidence.atrBps)))mark(a,'MISSING','ATR_MISSING');
 else if(spec.atr&&p.evidence.atrBps<p.evidence.atrCost*p.cost)mark(a,'SKIP','LOW_ATR_VS_COST');
 if(!terminal(a)&&spec.quality&&p.room.state==='UNKNOWN')mark(a,'MISSING','ROOM_MISSING');
 return a;
}
function finish(a,p,reason,at,exit){
 Object.assign(a,{state:'DONE',reason,exitAt:at,exit,net:10000*p.d*(exit/a.entry-1)-a.cost});
}
function admit(a,p,spec,entry,t){
 const d=p.d,atr=p.evidence.atr,cost=p.cost;
 if(!sessionForMarket(p.evidence.group,t)){mark(a,'SKIP','PROFILE_SESSION');return false;}
 if(!pos(entry)||d*(entry-p.level)<0||d*(p.take1-entry)<=0){mark(a,'SKIP','ENTRY_OUTSIDE_PLAN');return false;}
 const risk=10000*d*(1-p.stop/entry)+cost,reward=10000*d*(p.target/entry-1)-cost;
 if(!(risk>0)||risk>250){mark(a,'SKIP','LEVERAGE_STOP_BUFFER');return false;}
 if(!(reward>0)){mark(a,'SKIP','TARGET_BELOW_COST');return false;}
 if(reward/risk<1){mark(a,'SKIP','LOW_FILL_NET_RR');return false;}
 // Threshold is a frozen research hypothesis, not a production setting.
 if(d*(entry-p.level)>.25*atr){mark(a,'SKIP','CHASE_ATR');return false;}
 if(10000*atr/entry<p.evidence.atrCost*cost){mark(a,'SKIP','LOW_FILL_ATR_VS_COST');return false;}
 const room=finite(p.room.barrier)?Math.min(reward,10000*d*(p.room.barrier/entry-1)-cost):reward;
 if(room/risk<1){mark(a,'SKIP','ROOM_NET_RR');return false;}
 Object.assign(a,{state:'OPEN',entry,entryAt:t,stop:p.stop,target:p.target,cost,mfe:0,decayNext:false});
 return true;
}
function advanced(p,a,spec,b){
 const t=b.t,d=p.d;
 if(a.state==='WAIT'){
  if(t<p.first){if(stop(p,b)||take(p,b)||d*(b.c-p.level)<0)mark(a,'SKIP','INVALIDATED_BEFORE_ENTRY');return;}
  if(spec.retest||spec.maker){
   // A closed retest is evidence; the next minute is the earliest fill.
   // Do not fill on the confirmation candle or use its future high/low at entry.
   if(t>=p.first+10*M){mark(a,'SKIP',spec.maker?'LIMIT_NOT_FILLED':'NO_RETEST');return;}
   if(a.orderAt===null){
    if(stop(p,b)||take(p,b)){mark(a,'SKIP','INVALIDATED_BEFORE_ENTRY');return;}
    if(d*((d===1?b.l:b.h)-p.level)<=0&&d*(b.c-p.level)>=0)a.orderAt=t+M;
    return;
   }
   if(t<a.orderAt)return;
   if(spec.maker){
    if(d*(b.o-p.level)<=0){mark(a,'SKIP','LIMIT_MARKETABLE_OR_GAP');return;}
    if(take(p,b)){mark(a,'SKIP','AMBIGUOUS_TARGET_BEFORE_LIMIT');return;}
    if(d*((d===1?b.l:b.h)-p.level)>=0)return;
    if(!admit(a,p,spec,p.level,t))return;
    if(stop(p,b))finish(a,p,'STOP',t+M,p.stop);
    return; // Never credit target or excursion on ambiguous limit candle.
   }
   if(t!==a.orderAt){mark(a,'MISSING','RETEST_FILL_SLOT_MISSING');return;}
  }else if(t!==p.first){mark(a,'MISSING','FILL_SLOT_MISSING');return;}
  if(!admit(a,p,spec,b.o,t))return;
 }
 if(d*(b.o-a.stop)<=0){finish(a,p,'STOP_GAP',t,b.o);return;}
 if(d*(a.target-b.o)<=0){finish(a,p,'TARGET',t,a.target);return;}
 if(a.decayNext){finish(a,p,'TIME_DECAY_NEXT_OPEN',t,b.o);return;}
 if(d*((d===1?b.l:b.h)-a.stop)<=0){finish(a,p,a.protected?'PROTECTED_STOP':'STOP',t+M,a.stop);return;}
 if(d*((d===1?b.h:b.l)-a.target)>=0){finish(a,p,'TARGET',t+M,a.target);return;}
 if(t+M>=a.entryAt+spec.h*M){finish(a,p,'TIME',t+M,b.c);return;}
 a.mfe=Math.max(a.mfe,d*((d===1?b.h:b.l)-a.entry));
 if(spec.decay&&t+M>=a.entryAt+spec.h*M/2&&a.mfe<.6*p.evidence.atr)a.decayNext=true;
 // A completed bar may arm a modeled break-even + 10bps stress stop only
 // for the NEXT bar, never retroactively on the bar that established MFE.
 if(spec.protect&&!a.protected&&a.mfe>=Math.abs(a.entry-p.stop)){
  const lock=a.entry*(1+d*(a.cost+10)/10000);
  if(d*(b.c-lock)>0&&d*(lock-a.stop)>0){a.stop=lock;a.protected=true;}
 }
}
export function advance370(p,a,key,b){
 if(terminal(a))return;
 const spec=ARMS_370[key];
 if(spec.control)advanceProfileArm(p,a,PROFILE_ARMS[key],b);else advanced(p,a,spec,b);
 // Conservative excursions: complete pre-exit bars + observed model exit.
 // Do not attribute unknown post-stop high/low to a trade.
 if(!pos(a.entry))return;
 const d=p.d;
 let high=0,low=0;
 if(a.state==='DONE'){
  const exit=finite(a.exit)?a.exit:a.entry*(1+d*(a.net+a.cost)/10000);
  high=Math.max(0,10000*d*(exit/a.entry-1));low=Math.max(0,-10000*d*(exit/a.entry-1));
 }else if(a.state==='OPEN'&&!(spec.maker&&b.t===a.entryAt)){
  high=Math.max(0,10000*d*((d===1?b.h:b.l)/a.entry-1));low=Math.max(0,-10000*d*((d===1?b.l:b.h)/a.entry-1));
 }
 a.auditMfe=Math.max(a.auditMfe??0,high);a.auditMae=Math.max(a.auditMae??0,low);
}
function record(s,p){
 const g=s.cohorts[p.phase][p.key],base=p.arms.BASE_30;
 for(const k of KEYS){const a=p.arms[k],z=g[k];z.expected++;inc(z.reasons,a.reason??a.state);
  const src=z.source[p.source]??={expected:0,measured:0,net:0,stress:0};src.expected++;
  if(a.state==='MISSING')z.missing++;else if(a.state==='SKIP')z.skipped++;else if(a.state==='DONE'){
   z.measured++;z.wins+=Number(a.net>0);z.net+=a.net;z.stress+=a.net-10;z.gains+=Math.max(0,a.net);z.losses+=Math.max(0,-a.net);
   z.cost+=a.cost;z.gross+=a.net+a.cost;z.mfeBps+=a.auditMfe??0;z.maeBps+=a.auditMae??0;z.chaseBps+=10000*p.d*(a.entry/p.level-1);z.holdMinutes+=(a.exitAt-a.entryAt)/M;
   const day=Math.floor(a.entryAt/DAY);if(!z.days.includes(day))z.days.push(day);
   src.measured++;src.net+=a.net;src.stress+=a.net-10;
  }
  if(['DONE','SKIP'].includes(a.state)&&['DONE','SKIP'].includes(base.state)){
   const v=a.state==='DONE'?a.net:0,b=base.state==='DONE'?base.net:0;z.paired++;z.pairedNet+=v-b;z.pairedStress+=(a.state==='DONE'?v-10:0)-(base.state==='DONE'?b-10:0);
  }
 }
 s.resolved++;
 // Bounded audit of model outcomes, not orders or raw market history.
 s.recent.push({id:p.id,symbol:p.symbol,key:p.key,source:p.source,first:p.first,phase:p.phase,arms:Object.fromEntries(KEYS.map(k=>{const a=p.arms[k];return [k,{state:a.state,reason:a.reason,entryAt:a.entryAt??null,entry:a.entry??null,exitAt:a.exitAt??null,net:a.net??null,mfe:a.auditMfe??null,mae:a.auditMae??null}]}))});
 s.recent=s.recent.slice(-12);
}
export function stepEntryExit370(prior,timing,rows,slot,now,{onBar}={}){
 if(!int(slot)||slot%M||!int(now)||now<slot||now>=slot+M||prior?.slot>=slot)return prior??null;
 if(prior?.state==='INCOMPLETE')return prior;
 if(prior&&prior.policy!==ENTRY_EXIT_370)throw Error('ENTRY_EXIT_POLICY_MISMATCH');
 const s=prior?structuredClone(prior):{policy:ENTRY_EXIT_370,since:slot,slot:slot-M,universeSize:MEMORY_SYMBOLS.length,cycles:0,missingCycles:0,inputMissing:0,capacityRefused:0,spacingRefused:0,boundaryRefused:0,offered:0,resolved:0,pending:[],last:{},recent:[],cohorts:Object.fromEntries(PHASES.map(k=>[k,metrics()]))};
 s.cycles++;s.missingCycles+=Math.max(0,(slot-s.slot)/M-1);s.slot=slot;
 const by=new Map();for(const r of rows??[])by.set(r.symbol,by.has(r.symbol)?null:r);
 const maps=new Map();function bars(sym){if(!maps.has(sym)){const m=new Map();for(const b of by.get(sym)?.closedBars??[])m.set(b.t,m.has(b.t)?null:b);maps.set(sym,m);}return maps.get(sym);}
 const pending=[];
 for(const p of s.pending){
  const map=bars(p.symbol),end=Math.min(slot,p.first+WINDOW);
  while(p.cursor<end&&!KEYS.every(k=>terminal(p.arms[k]))){
   const b=map.get(p.cursor);if(!valid(b,p.cursor)){if(slot-p.cursor<=3*M)break;for(const a of Object.values(p.arms))if(!terminal(a))mark(a,'MISSING','MISSING_CLOSED_PATH');break;}
   for(const k of KEYS){
    const a=p.arms[k];if(terminal(a))continue;
    const wasOpen=a.state==='OPEN';advance370(p,a,k,b);
    // Optional local replay observer, never invoked by the live scheduler.
    if(onBar&&pos(a.entry))onBar({key:k,anchor:{id:p.id,symbol:p.symbol,key:p.key,source:p.source,d:p.d,first:p.first,level:p.level,stop:p.stop,take1:p.take1,target:p.target,cost:p.cost},arm:{...a},bar:{...b},entered:!wasOpen});
   }p.cursor+=M;
  }
  if(p.cursor>=p.first+WINDOW)for(const a of Object.values(p.arms))if(!terminal(a))mark(a,'MISSING','UNRESOLVED_HORIZON');
  if(KEYS.every(k=>terminal(p.arms[k])))record(s,p);else pending.push(p);
 }
 s.pending=pending;
 if(timing?.slot!==slot||!Array.isArray(timing.pending)){s.inputMissing++;return s;}
 if(slot>=s.since+3*SPAN)return s;
 for(const q of [...timing.pending].sort((a,b)=>String(a.id).localeCompare(String(b.id)))){
  if(q.checkFrom!==slot||q.observedAt!==now||!MEMORY_SYMBOLS.includes(q.symbol)||![1,-1].includes(q.d)||![q.level,q.stop,q.take1,q.target].every(pos)||q.d*(q.level-q.stop)<=0||q.d*(q.take1-q.level)<=0||q.d*(q.target-q.take1)<=0||!finite(q.cost)||q.cost<0||!(q.plan?.rewardBps>0)||!int(q.first)||q.first%M||q.first<=slot||q.first>slot+3*M||typeof q.id!=='string')continue;
  if(s.pending.some(p=>p.id===q.id))continue;
  s.offered++;
  const epoch=Math.floor((q.first-s.since)/SPAN);
  if(epoch>=3||epoch!==Math.floor((slot-s.since)/SPAN)||q.first+WINDOW>=s.since+(epoch+1)*SPAN){s.boundaryRefused++;continue;}
  if(q.first-(s.last[q.symbol]??-Infinity)<30*M){s.spacingRefused++;continue;}
  if(s.pending.length>=MAX_PENDING){s.capacityRefused++;continue;}
  const {id,symbol,d,first,checkFrom,level,stop,take1,target,cost}=q,evidence=profileEvidence(q,by.get(symbol),by.get('BTCUSDT'),slot);
  const p={id,symbol,d,first,checkFrom,level,stop,take1,target,cost,source:observedSource(q),cursor:checkFrom,phase:phase(s,first),key:memoryGroup(symbol)+'/'+(d===1?'LONG':'SHORT'),evidence,room:entryRoom(q,by.get(symbol),slot)};
  p.arms=Object.fromEntries(KEYS.map(k=>[k,arm(p,k)]));s.last[symbol]=first;s.pending.push(p);
 }
 return s;
}
export function qualifies370(z,min){
 return !!z&&[z.expected,z.measured,z.paired,z.missing,z.net,z.stress,z.pairedNet,z.pairedStress,z.gains,z.losses].every(finite)&&z.expected>0&&z.measured>=min&&z.measured<=z.expected&&z.paired>=.95*z.expected&&z.paired<=z.expected&&z.missing>=0&&z.missing<=.05*z.expected&&Array.isArray(z.days)&&new Set(z.days).size>=3&&Math.min(z.net,z.stress,z.pairedNet,z.pairedStress)>0&&z.losses>0&&z.gains/z.losses>=1.25;
}
export function costScreen370(z,min=100){
 return !!z&&[z.expected,z.measured,z.paired,z.missing,z.pairedNet,z.pairedStress].every(finite)&&z.expected>0&&z.measured>=min&&z.measured<=z.expected&&z.paired>=.95*z.expected&&z.paired<=z.expected&&z.missing>=0&&z.missing<=.05*z.expected&&Array.isArray(z.days)&&new Set(z.days).size>=3&&z.pairedNet>0&&z.pairedStress>0;
}
export function nominate370(g){
 if(!costScreen370(g?.ATR_COST))return null;
 return KEYS.filter(a=>a!=='BASE_30'&&!ARMS_370[a].maker&&qualifies370(g[a],100)).sort((a,b)=>g[b].stress/g[b].expected-g[a].stress/g[a].expected||a.localeCompare(b))[0]??null;
}
export function entryExit370View(s,now){
 if(s?.policy!==ENTRY_EXIT_370)return null;
 const flags={notTrade:true,ordersSent:0,automaticPromotion:false,changesPortfolio:false,portfolioVerified:false,actualCostsVerified:false};
 if(s.state==='INCOMPLETE')return {policy:ENTRY_EXIT_370,state:s.state,reason:s.reason,slot:s.slot,...flags};
 const fresh=finite(now)&&now>=s.slot&&now-s.slot<3*M,complete=!s.archiveGapRecovery&&s.missingCycles===0&&s.inputMissing===0&&s.capacityRefused===0;
 const settled=ph=>!s.pending.some(p=>p.phase===ph);
 const train=complete&&s.slot>=s.since+SPAN&&settled('TRAIN'),holdout=complete&&s.slot>=s.since+2*SPAN&&settled('HOLDOUT'),forward=complete&&s.slot>=s.since+3*SPAN&&settled('FORWARD');
 const candidates=Object.fromEntries(GROUPS_370.map(k=>{
  const g=s.cohorts.TRAIN[k],arm=train?nominate370(g):null;
  const h=!!(arm&&holdout&&qualifies370(s.cohorts.HOLDOUT[k][arm],60)),f=!!(h&&forward&&qualifies370(s.cohorts.FORWARD[k][arm],60));
  return [k,{arm,holdoutPassed:h,forwardPassed:f,paperActivation:false,state:!fresh?'STALE':!complete?'INCOMPLETE_INPUT':!train?'TRAIN_COLLECTING':!arm?'NO_TRAIN_WINNER':!holdout?'HOLDOUT_PENDING':!h?'HOLDOUT_REJECTED':!forward?'FORWARD_PENDING':!f?'FORWARD_REJECTED':'PORTFOLIO_REVIEW_REQUIRED'}];
 }));
 return {policy:ENTRY_EXIT_370,state:fresh?'SHADOW':'STALE',phase:phase(s,s.slot),since:s.since,slot:s.slot,archiveGapRecovery:s.archiveGapRecovery??null,previousEpoch379:s.previousEpoch379??null,cycles:s.cycles,missingCycles:s.missingCycles,inputMissing:s.inputMissing,capacityRefused:s.capacityRefused,spacingRefused:s.spacingRefused,boundaryRefused:s.boundaryRefused,offered:s.offered,resolved:s.resolved,pending:s.pending.length,cohorts:s.cohorts,candidates,recent:s.recent,...flags,notes:'Frozen observed ATR and pivot room; closed retest then next-open or conservative limit proxy, actual-fill holding clock 60/120/240; all costs kept, stress +10bps, funding unknown. MFE/MAE conservative lower bounds through model exit. Source is canonical origin, not independent agreement. Same sampled opportunities; per-opportunity models do not simulate portfolio capital or actual fills. No maker promotion.'};
}

