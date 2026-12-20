// Restore only a previously persisted, reconciled PAPER ledger. No new start,
// no retrospective entries, no writes beyond the ordinary immutable minute.
import {createHash} from 'node:crypto';
import {PILOT} from './unified-paper-pilot-347.mjs';
import {stepUnifiedPaper} from './mega-unified-paper.mjs';
const M=60000,MAX_BACK=120,MAX_READS=6;
const int=Number.isSafeInteger,finite=Number.isFinite;
const stamp=t=>int(t)&&t%M===0;
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const flags={notTrade:true,ordersSent:0,automaticPromotion:false};
const sum=h=>h.reduce((n,x)=>n+x.netBeforeFunding,0);
export function validPilot409(p,t){
 if(p?.pilot!==PILOT||p.policy!=='weex-unified-paper-v1'||!['MODEL_RUNNING','FINISHED'].includes(p.state)||p.slot!==t||!stamp(p.startAt)||p.startAt>t||p.endAt!==p.startAt+4320*M||p.initial!==250||p.ordersSent!==0||p.notTrade!==true||![p.balance,p.equity,p.peak,p.maxDrawdown].every(finite)||!p.arms||!p.daily||!p.reasons||!int(p.cycles)||!int(p.missingCycles)||!Array.isArray(p.history)||p.history.length>1000||!Array.isArray(p.positions)||!Array.isArray(p.pending)||!Array.isArray(p.seen)||!Array.isArray(p.audit)||!int(p.maxConcurrent)||p.maxConcurrent<1||p.maxConcurrent>31)return false;
 const seen=new Set();
 for(const h of p.history){
  if(typeof h?.id!=='string'||seen.has(h.id)||!finite(h.netBeforeFunding)||!finite(h.stressBeforeFunding)||!stamp(h.entryAt)||!stamp(h.exitAt)||h.exitAt<h.entryAt||h.exitAt>t)return false;seen.add(h.id);
 }
 for(const x of [...p.positions,...p.pending]){if(typeof x?.id!=='string'||seen.has(x.id))return false;seen.add(x.id);}
 return Math.abs(p.balance-250-sum(p.history))<1e-6&&p.maxDrawdown>=0&&p.peak>=p.equity-1e-6&&p.positions.every(x=>finite(x.markNetBeforeFunding))&&Math.abs(p.equity-p.balance-p.positions.reduce((s,x)=>s+x.markNetBeforeFunding,0))<1e-6;
}
// A missing object is different from a read error or a corrupt checkpoint.
// Scan newest-to-oldest; never jump over an ambiguous object. Search progress
// is persisted separately, limited to six reads per normal cron.
export async function findPilot409(prior,slot,{probe,clock=Date.now,deadline=clock()+7000}={}){
 const marker=prior?.unifiedPilot,previous=prior?.pilotRecovery409;
 if(marker?.state!=='CHECKPOINT_LOST'||marker.pilot!==PILOT||!stamp(marker.slot)||marker.slot>=slot)return {report:previous??null,source:null};
 const origin=marker.slot;
 const resume=previous?.origin===origin&&stamp(previous.seek)&&previous.seek<origin?previous.seek:origin-M;
 const report={...flags,state:'RECOVERING',origin,seek:resume,reads:0};
 if(previous?.origin===origin&&previous.state==='RECOVERED')return {source:null,report:{...report,state:'BLOCKED',reason:'RECOVERY_MARKER_CONFLICT'}};
 if(typeof probe!=='function')return {source:null,report:{...report,state:'BLOCKED',reason:'ARCHIVE_READER_UNAVAILABLE'}};
 // Read a small chunk concurrently; process the results strictly in time order.
 const times=Array.from({length:MAX_READS},(_,i)=>resume-i*M).filter(t=>t>=origin-MAX_BACK*M);
 if(!times.length)return {source:null,report:{...report,state:'BLOCKED',reason:'BOUNDED_ARCHIVE_NOT_FOUND'}};
 const attempts=await Promise.all(times.map(async t=>{
  let timer;try{
   if(clock()>=deadline)return {state:'UNAVAILABLE'};
   return await Promise.race([probe(t),new Promise(r=>{timer=setTimeout(()=>r({state:'UNAVAILABLE'}),Math.max(1,Math.min(3000,deadline-clock())));})]);
  }catch{return {state:'UNAVAILABLE'};}finally{clearTimeout(timer);}
 }));
 report.reads=times.length;
 for(let i=0;i<times.length;i++){
  const t=times[i],q=attempts[i];report.seek=t;
  if(q?.state==='ABSENT'){report.seek=t-M;continue;}
  if(q?.state!=='VALID'||q.batch?.slot!==t)return {source:null,report:{...report,reason:'ARCHIVE_READ_UNVERIFIED'}};
  const b=q.batch,p=b.unifiedPilot;
  if(p?.state==='CHECKPOINT_LOST'&&p.pilot===PILOT&&stamp(p.slot)&&p.slot<=t){report.seek=t-M;continue;}
  if(!validPilot409(p,t))return {source:null,report:{...report,state:'BLOCKED',reason:'ARCHIVE_LEDGER_NOT_RECONCILED'}};
  return {source:b,report:{...report,sourceSlot:t,sourceHistory:p.history.length,sourceBalance:p.balance,sourceHistorySha256:digest(p.history),sourceOpen:p.positions.length,sourcePending:p.pending.length,reason:'SOURCE_VERIFIED'}};
 }
 return {source:null,report:{...report,reason:'CONTINUE_BOUNDED_SEARCH'}};
}
export function restorePilot409(found,rows,slot,now){
 const b=found?.source,r=found?.report,p=b?.unifiedPilot;
 if(!b||!r||!validPilot409(p,b.slot)||b.slot>=slot||!stamp(slot)||!int(now)||now<slot||now>=slot+M)return {pilot:null,report:r??null};
 // No backfilled entries: existing pending orders are explicitly canceled.
 // Existing open positions are reconciled via the original price-path kernel.
 // Keep the entire old ledger if an open exit cannot be verified.
 const s=structuredClone(p);
 for(const x of s.pending){
  s.reasons.RECOVERY_GAP=(s.reasons.RECOVERY_GAP??0)+1;
  s.audit.push({id:x.id,symbol:x.symbol,direction:x.d===1?'LONG':'SHORT',at:slot,state:'REJECTED',reason:'RECOVERY_GAP'});
 }
 s.audit=s.audit.slice(-80);s.pending=[];
 if(s.state==='FINISHED'){
  if(s.positions.length)return {pilot:null,report:{...r,state:'BLOCKED',reason:'FINISHED_WITH_OPEN_POSITION'}};
  s.missingCycles+=Math.max(0,(slot-s.slot)/M-1);s.slot=slot;
 }
 let next;try{next=s.state==='FINISHED'?s:stepUnifiedPaper(s,[],rows,slot,now);}catch{return {pilot:null,report:{...r,reason:'EXIT_REPLAY_ERROR'}};}
 const oldIDs=new Set(p.positions.map(x=>x.id));
 if(!validPilot409(next,slot)||digest(next.history.slice(0,p.history.length))!==r.sourceHistorySha256||next.history.slice(p.history.length).some(x=>!oldIDs.has(x.id))||next.positions.some(x=>x.missingSince!==undefined)||next.pending.length||next.positions.length+next.history.length-p.history.length!==p.positions.length){
  return {pilot:null,report:{...r,reason:'EXIT_PATH_UNVERIFIED'}};
 }
 if(next.adaptive)next.adaptive.status='RECOVERY_NO_NEW_ENTRIES';
 const report={...r,state:'RECOVERED',reason:'ORIGINAL_LEDGER_RECONCILED',restoredAt:slot,missedMinutes:(slot-b.slot)/M-1,canceledPending:p.pending.length,closedDuringReconciliation:next.history.length-p.history.length,balance:next.balance,historyCount:next.history.length,openCount:next.positions.length,historyPreserved:true};
 return {pilot:next,report};
}
