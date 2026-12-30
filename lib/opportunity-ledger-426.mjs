// #426 private append-only shadow journal. No wallet mutation, exchange requests,
// optimizer calls or new cron. The successful minute checkpoint owns its slot.
import {createHash} from 'node:crypto';
import {BASE_POLICY426} from './managed-policy-426.mjs';
import {origin426} from './opportunity-provenance-426.mjs';
export const JOURNAL426='weex-opportunity-ledger-426-v1';
export const POLICY426=BASE_POLICY426;
const M=60000,MAX_EVENTS=1024,MAX_BYTES=512000,MAX_WINDOW=7*24*60*M;
const FLAGS={notTrade:true,ordersSent:0,automaticPromotion:false,changesPortfolio:false};
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const finite=x=>Number.isFinite(x)?x:null;
export const opportunityPath426=slot=>'market-memory/opportunities-426/minute-'+slot+'.json';
// Owner-approved, bounded opt-in. The old boolean alone is never sufficient:
// a missing/invalid window, explicit kill switch, preview, or expiry fails closed.
export function recordingWindow426(env){
 if(env?.VERCEL_ENV!=='production'||env.WEEX_LEARN_426_RECORD==='false')return null;
 const match=/^(\d{13}):(\d{13})$/.exec(env.WEEX_LEARN_426_RECORD_WINDOW??'');
 if(!match)return null;
 const start=Number(match[1]),end=Number(match[2]);
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start%M||end%M||end<=start||end-start>MAX_WINDOW)return null;
 return {start,end};
}
export function recording426(env,slot,now){
 const w=recordingWindow426(env);
 return !!w&&Number.isSafeInteger(slot)&&slot%M===0&&Number.isSafeInteger(now)&&slot>=w.start&&slot<w.end&&now>=slot&&now<w.end;
}
// The committed checkpoint owns the original slot, even if a late invocation
// finishes in the next minute. Never extend the invocation or trial deadline.
export function opportunityWriteDeadline426(env,slot,start,now){
 const w=recordingWindow426(env);
 if(!w||!recording426(env,slot,now)||!Number.isSafeInteger(start)||Math.floor(start/M)*M!==slot||now<start)return null;
 return Math.min(start+34000,w.end);
}
export function recordingStatus426(env,now){
 const w=recordingWindow426(env);
 const state=!w?'DISABLED':!Number.isSafeInteger(now)?'UNAVAILABLE':now<w.start?'SCHEDULED':now>=w.end?'EXPIRED':'ACTIVE';
 const maximumSlots=w?(w.end-w.start)/M:0;
 return {state,from:w?.start??null,until:w?.end??null,maximumSlots,maximumBytes:maximumSlots*MAX_BYTES,maximumBytesPerSlot:MAX_BYTES,evaluateEnabled:state==='ACTIVE'&&env.WEEX_LEARN_426_EVALUATE==='true',...FLAGS};
}
export function emit426(sink,stage,decision,p,reason=null,details={}){
 if(typeof sink!=='function')return;
 // A diagnostic callback must never interfere with a policy decision.
 try{sink(stage,decision,p,reason,details);}catch{}
}
export function recorder426(slot,codeCommit){
 let overflow=false;const events=[],keys=new Set();
 const emit=(stage,decision,p,reason=null,details={})=>{
  const origin=origin426(p),symbol=p?.symbol??null,direction=p?.direction??(p?.d===1?'LONG':p?.d===-1?'SHORT':null);
  const id=p?.id??'unresolved-'+hash([symbol,p?.entryAt??null,p?.inputSlot??slot,origin.lineage,p?.rawCount??null]).slice(0,32);
  const event={id,...origin,slot,stage,decision,reason,symbol,direction,
   policyId:p?.policyId??(p?.arm&&p.arm!=='MANAGED_422'?p.arm:POLICY426),codeCommit:/^[a-f0-9]{7,64}$/.test(codeCommit??'')?codeCommit:null,
   plannedAt:p?.first??p?.plannedAt??p?.entryAt??null,observedAt:p?.observedAt??p?.firstSeenAt??null,
   level:finite(p?.level),stop:finite(p?.stop),take1:finite(p?.take1),
   target:finite(p?.target),spreadBps:finite(p?.spreadBps),costBps:finite(p?.cost??p?.costBps),...details};
  const key=hash(event);if(keys.has(key))return;
  if(events.length>=MAX_EVENTS){overflow=true;return;}
  keys.add(key);events.push({...event,eventId:key});
 };
 const canonical=(decision)=>{
  for(const d of decision?.decisions??[])if(d.rawCount>0)
   emit('CANONICAL',d.state==='CANDIDATE_WATCH'?'CANDIDATE':'SKIP',{...d,inputSlot:decision.inputSlot},d.reasons?.join(',')||null,{rawCount:d.rawCount,validCount:d.validCount,inputSlot:decision.inputSlot});
 };
 const lifecycle=(prior,next)=>{
  for(const p of Object.values(next?.records??{})){
   const old=prior?.records?.[p.id];
   if(old&&old.state!==p.state)emit('LIFECYCLE',p.state,p,p.exitReason??null);
  }
 };
 const finish=({decision,ledgerState,halt,recordedMarkets}={})=>{
  // A candidate whose plan was frozen but never reached a running paper
  // ledger is not silently discarded (e.g. unavailable/corrupt state).
  const paper=new Set(events.filter(e=>e.stage==='PAPER').map(e=>e.id));
  for(const e of [...events])if(e.stage==='TIMING'&&e.decision==='PLAN_READY'&&!paper.has(e.id))
   emit('PAPER','SKIP',e,halt?'RISK_HALT':'PAPER_UNAVAILABLE');
  const data={policy:JOURNAL426,slot,codeCommit:/^[a-f0-9]{7,64}$/.test(codeCommit??'')?codeCommit:null,
   state:overflow?'INCOMPLETE':'RECORDED',inputState:decision?.state??'UNAVAILABLE',
   inputSlot:decision?.inputSlot??null,markets:recordedMarkets??null,ledgerState:ledgerState??null,halt:halt??null,events,...FLAGS};
  return {...data,sha256:hash(data)};
 };
 return {emit,canonical,lifecycle,finish};
}
export function validJournal426(j,slot){
 if(j?.policy!==JOURNAL426||j.slot!==slot||j.notTrade!==true||j.ordersSent!==0||j.automaticPromotion!==false||!Array.isArray(j.events)||j.events.length>MAX_EVENTS)return false;
 const {sha256,...body}=j;return sha256===hash(body)&&new Set(j.events.map(e=>e.eventId)).size===j.events.length&&j.events.every(e=>e.slot===slot);
}
export async function writeOpportunity426(j,{write,clock=Date.now,deadline}){
 const result=state=>({state,slot:j.slot,events:j.events.length,bytes:Buffer.byteLength(JSON.stringify(j)),...FLAGS});
 if(!validJournal426(j,j.slot))return result('INVALID');
 const raw=JSON.stringify(j);
 if(Buffer.byteLength(raw)>MAX_BYTES)return result('SIZE_LIMIT');
 const left=deadline-clock();
 if(!Number.isFinite(left)||left<500)return result('TIME_BUDGET');
 try{
  await write(opportunityPath426(j.slot),raw,{access:'private',allowOverwrite:false,addRandomSuffix:false,contentType:'application/json',abortSignal:AbortSignal.timeout(Math.ceil(left))});
  return result(j.state==='RECORDED'?'SAVED':'SAVED_INCOMPLETE');
 }catch(e){return result(/already exists|conflict|409/i.test(String(e?.message??''))?'ALREADY_EXISTS':'STORAGE_UNAVAILABLE');}
}
export const limits426=Object.freeze({events:MAX_EVENTS,bytes:MAX_BYTES});
