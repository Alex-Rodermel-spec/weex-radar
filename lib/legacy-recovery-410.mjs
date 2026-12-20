// Historic controls are archival evidence, never restarted or combined with
// the active USD pilot. Reuse its exact #409 verified private source.
import {createHash} from 'node:crypto';
const M=60000,DAY=1440*M,LEVS=[2,5,10,20,50];
const flags={notTrade:true,ordersSent:0,automaticPromotion:false,changesPortfolio:false,restarted:false};
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const finite=Number.isFinite,stamp=t=>Number.isSafeInteger(t)&&t%M===0;
const close=(a,b)=>Math.abs(a-b)<.001;
const common=(p,policy,t)=>p?.policy===policy&&stamp(p.startAt)&&p.endAt===p.startAt+3*DAY&&stamp(p.slot)&&p.slot<=t&&p.slot>=p.startAt-M&&(p.ordersSent===undefined||p.ordersSent===0)&&p.notTrade!==false;
const accounts=a=>Array.isArray(a)&&a.length===5&&LEVS.every((x,i)=>a[i]?.leverage===x&&finite(a[i].balance));
const states=['RUNNING','FINALIZING','FINISHED','FINISHED_INCOMPLETE','INCOMPLETE'];
const valid={
 autoTrial:(p,t)=>common(p,'weex-auto-trader-72h-v1',t)&&states.includes(p.state)&&accounts(p.accounts)&&p.accounts.every(a=>Array.isArray(a.history)&&a.history.every(h=>finite(h?.netEur))&&close(a.balance,50+a.history.reduce((s,h)=>s+h.netEur,0))),
 megaPaper:(p,t)=>common(p,'weex-mega-paper-341-v1',t)&&states.includes(p.state)&&finite(p.balance)&&finite(p.equity)&&Array.isArray(p.history)&&p.history.every(h=>finite(h?.netBeforeFunding))&&close(p.balance,250+p.history.reduce((s,h)=>s+h.netBeforeFunding,0)),
 allSignals:(p,t)=>common(p,'weex-all-signals-v1',t)&&states.includes(p.state)&&accounts(p.accounts)&&p.accounts.every(a=>finite(a.carryBalance)&&Number.isSafeInteger(a.carryTrades)&&Number.isSafeInteger(a.closed)&&a.closed>=0&&a.active&&a.unresolved&&Array.isArray(a.recent))&&p.research&&p.stats&&p.groups
};
export const LEGACY_KEYS=Object.freeze(Object.keys(valid));
const info=(p,k)=>({state:'ARCHIVE_RESTORED',originalState:p.state,sourceStateSlot:p.slot,historySha256:digest(p),...(k==='megaPaper'?{trades:p.history.length,balance:p.balance,currency:'USD'}:k==='autoTrial'?{trades:p.accounts.reduce((s,a)=>s+a.history.length,0),balance:p.accounts.reduce((s,a)=>s+a.balance,0),currency:'EUR'}:{trades:p.accounts.reduce((s,a)=>s+a.carryTrades+a.closed,0),balance:p.accounts.reduce((s,a)=>s+a.balance,0),currency:'EUR'})});
export function legacyArchived410(report,k){return report?.sections?.[k]?.state==='ARCHIVE_RESTORED';}
export async function recoverLegacy410(prior,slot,{read,clock=Date.now,deadline=clock()+4000}={}){
 const old=prior?.legacyRecovery410??null,anchor=prior?.pilotRecovery409;
 const out={report:old,states:{}};
 if(anchor?.state!=='RECOVERED'||!stamp(anchor.sourceSlot)||anchor.sourceSlot>=slot||!Array.isArray(prior?.unifiedPilot?.history))return out;
 if(old?.sourceSlot===anchor.sourceSlot&&['ARCHIVE_RESTORED','PARTIAL_ARCHIVE','SOURCE_REJECTED'].includes(old.state))return out;
 // One read, only once per five minutes after a transient failure. Never
 // read the entire 7d archive or try to recreate historical wallets.
 if(old?.sourceSlot===anchor.sourceSlot&&stamp(old.checkedSlot)&&slot-old.checkedSlot<5*M)return out;
 const report={...flags,state:'SOURCE_UNAVAILABLE',sourceSlot:anchor.sourceSlot,checkedSlot:slot,sections:{}};
 let timer,b;
 try{if(typeof read!=='function'||clock()>=deadline)return {report,states:{}};b=await Promise.race([read(anchor.sourceSlot),new Promise(r=>{timer=setTimeout(()=>r(null),Math.max(1,Math.min(3000,deadline-clock())));})]);}catch{return {report,states:{}};}finally{clearTimeout(timer);}
 if(!b)return {report,states:{}};
 const p=b.unifiedPilot;
 if(b.slot!==anchor.sourceSlot||!Array.isArray(p?.history)||p.history.length!==anchor.sourceHistory||p.balance!==anchor.sourceBalance||digest(p.history)!==anchor.sourceHistorySha256||digest(prior.unifiedPilot.history.slice(0,p.history.length))!==anchor.sourceHistorySha256)return {report:{...report,state:'SOURCE_REJECTED'},states:{}};
 const restored={};
 for(const k of LEGACY_KEYS){
  const v=b[k],current=prior[k];
  // Never replace another intact control with an older one.
  if(valid[k](current,prior.slot)&&!legacyArchived410(old,k)){report.sections[k]={state:'EXISTING_CONTROL_RETAINED',originalState:current.state};continue;}
  if(!valid[k](v,b.slot)){report.sections[k]={state:v==null?'ABSENT_IN_VERIFIED_SOURCE':'INVALID_HISTORICAL_STATE'};continue;}
  restored[k]=structuredClone(v);report.sections[k]=info(v,k);
 }
 report.state=LEGACY_KEYS.every(k=>['ARCHIVE_RESTORED','EXISTING_CONTROL_RETAINED'].includes(report.sections[k].state))?'ARCHIVE_RESTORED':'PARTIAL_ARCHIVE';
 return {report,states:restored};
}

// A transient read failure must never become a new wallet or research epoch.
// Exact prior is the only normal read. After confirmed gaps scan bounded
// chronological windows; no fallback across an uncertain newer checkpoint.
export async function selectPredecessor410(slot,{probe,cachedProbe,clock=Date.now,deadline=clock()+7000}={}){
 if(!stamp(slot)||typeof probe!=='function')return {batch:null,reason:'INVALID_REQUEST'};
 const bounded=async(task,ms)=>{
  if(clock()>=deadline)return null;
  let timer;
  try{return await Promise.race([Promise.resolve().then(task).catch(()=>null),new Promise(r=>{timer=setTimeout(()=>r(null),Math.max(1,Math.min(ms,deadline-clock())));})]);}finally{clearTimeout(timer);}
 };
 const validAt=(q,t)=>q?.state==='VALID'&&q.batch?.slot===t;
 for(let first=1;first<=30;){
  if(clock()>=deadline)return {batch:null,reason:'READ_BUDGET'};
  const count=first===1?1:Math.min(5,31-first),ts=Array.from({length:count},(_,i)=>slot-(first+i)*M);
  let results=await bounded(()=>Promise.all(ts.map(t=>Promise.resolve().then(()=>probe(t)).catch(()=>null))),2500);
  // A positive exact cached read of an immutable minute can safely rescue a
  // transient origin timeout. NEVER infer absence from cache; never override
  // explicit INVALID or an authoritative ABSENT. One bounded retry only.
  if(first===1&&typeof cachedProbe==='function'&&(!results?.[0]||results[0].state==='UNAVAILABLE')){
   const t=ts[0];
   const cached=await bounded(()=>cachedProbe(t),1200);
   if(validAt(cached,t))return {batch:cached.batch,reason:'EXACT_PREVIOUS_IMMUTABLE_CACHE'};
   const retry=await bounded(()=>probe(t),2200);
   if(validAt(retry,t))return {batch:retry.batch,reason:'EXACT_PREVIOUS_ORIGIN_RETRY'};
   results=[retry];
  }
  if(!results)return {batch:null,reason:'READ_UNVERIFIED'};
  for(let i=0;i<results.length;i++){
   const q=results[i],t=ts[i];
   if(q?.state==='ABSENT')continue;
   if(validAt(q,t))return {batch:q.batch,reason:first===1?'EXACT_PREVIOUS':'VERIFIED_EARLIER_AFTER_ABSENCE'};
   return {batch:null,reason:'READ_UNVERIFIED'};
  }
  first+=count;
 }
 return {batch:null,reason:'NO_VERIFIED_PREDECESSOR_IN_30_MINUTES'};
}
