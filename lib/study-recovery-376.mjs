// #376 recovery is replay-only: never re-seed an existing lost study or skip
// an unknown input. Use the exact archived canonical observation and closed bars.
import {stepMarketProfiles,PROFILE_POLICY} from './market-profiles-367.mjs';
import {stepEntryExit370,ENTRY_EXIT_370} from './entry-exit-370.mjs';
const M=60000,MAX_READS=4,MAX_SEED_LOOKBACK=120*M;
const SPECS={marketProfiles:{policy:PROFILE_POLICY,step:stepMarketProfiles},entryExit370:{policy:ENTRY_EXIT_370,step:stepEntryExit370}};
const valid=(s,k)=>s?.policy===SPECS[k].policy&&s.state!=='INCOMPLETE'&&Number.isSafeInteger(s.slot)&&s.slot%M===0&&Number.isSafeInteger(s.since)&&s.since<=s.slot&&Array.isArray(s.pending)&&s.cohorts&&Number.isSafeInteger(s.cycles);
const safeInput=(b,t)=>b?.slot===t&&b?.canonicalTiming?.slot===t&&Array.isArray(b.canonicalTiming.pending)&&Array.isArray(b.rows)&&b.canonicalDecision?.slot===t&&Number.isSafeInteger(b.canonicalDecision.observedAt)&&b.canonicalDecision.observedAt>=t&&b.canonicalDecision.observedAt<t+M;
const flags={notTrade:true,ordersSent:0,automaticPromotion:false,changesPortfolio:false};
export async function recoverStudies376(prior,slot,{read,clock=Date.now,deadline=clock()+4000,steps=SPECS,maxReads=MAX_READS}={}){
 const names=Object.keys(SPECS),states=Object.fromEntries(names.map(k=>[k,prior?.[k]??null]));
 const report={policy:'study-recovery-376-v1',slot,reads:0,studies:{},...flags};
 const cache=new Map();
 const allowed=()=>typeof read==='function'&&clock()<deadline&&report.reads<Math.min(MAX_READS,maxReads);
 async function load(t){
  if(cache.has(t))return cache.get(t);
  if(!allowed())return null;
  report.reads++;
  const task=(async()=>{let timer;try{
   return await Promise.race([Promise.resolve().then(()=>read(t)),new Promise(r=>{timer=setTimeout(()=>r(null),Math.max(1,Math.min(2500,deadline-clock())));})]);
  }catch{return null;}finally{clearTimeout(timer);}})();
  cache.set(t,task);return task;
 }
 const status=(k,state,extra={})=>{report.studies[k]={state,checkpointSlot:states[k]?.slot??null,lagMinutes:valid(states[k],k)?Math.max(0,(slot-M-states[k].slot)/M):null,...extra};};
 // Recover the nearest previous intact checkpoint before the destructive marker.
 const searches=[];
 for(const k of names){
  if(valid(states[k],k)){status(k,'READY');continue;}
  if(!states[k]&&!prior){status(k,'NEW_STUDY');continue;}
  const marker=states[k]?.slot??prior?.slot;
  const previous=prior?.researchRecovery376?.studies?.[k];
  const origin=Number.isSafeInteger(previous?.origin)?previous.origin:marker;
  const seek=Number.isSafeInteger(previous?.seek)?previous.seek:origin-M;
  if(!Number.isSafeInteger(origin)||!Number.isSafeInteger(seek)||seek<origin-MAX_SEED_LOOKBACK){status(k,'BLOCKED',{reason:'SEED_NOT_FOUND',origin,seek});continue;}
  status(k,'RECOVERING',{reason:'SEED_REQUIRED',origin,seek});
  if(allowed())searches.push([k,origin,seek,load(seek)]);
 }
 for(const [k,origin,seek,task] of searches){
  const b=await task,x=b?.[k];
  if(b?.slot===seek&&valid(x,k)&&x.slot<=seek){states[k]=x;status(k,'RECOVERING',{seedSlot:x.slot});}
  else status(k,'RECOVERING',{reason:'SEED_NOT_FOUND_AT_SLOT',origin,seek:seek-M});
 }
 // Replay contiguous archived minutes in chronological order. Parallel reads
 // are bounded; exact original timestamps and state transitions are retained.
 const active=names.filter(k=>valid(states[k],k)&&states[k].slot<slot-M);
 if(active.length&&allowed()){
  const first=Math.min(...active.map(k=>states[k].slot+M)),tasks=[];
  for(let t=first;t<slot&&allowed();t+=M)tasks.push([t,load(t)]);
  for(const [t,task] of tasks){
   const b=await task;
   for(const k of active){
    if(states[k].slot+M!==t||clock()>=deadline)continue;
    if(!safeInput(b,t)){status(k,'RECOVERING',{reason:'ARCHIVE_INPUT_UNAVAILABLE',nextRead:t});continue;}
    try{
     const next=steps[k].step(states[k],b.canonicalTiming,b.rows,t,b.canonicalDecision.observedAt);
     if(!valid(next,k)||next.slot!==t){status(k,'RECOVERING',{reason:'REPLAY_STATE_INVALID',nextRead:t});continue;}
     states[k]=next;status(k,'RECOVERING');
    }catch{status(k,'RECOVERING',{reason:'REPLAY_ERROR',nextRead:t});}
   }
  }
 }
 for(const k of names){
  if(valid(states[k],k)){
   if(states[k].slot===slot-M)status(k,'READY');
   else if(states[k].slot<slot-M)status(k,'RECOVERING',{reason:report.studies[k]?.reason??'BACKLOG',nextRead:states[k].slot+M});
   else status(k,'BLOCKED',{reason:'FUTURE_CHECKPOINT'});
  }
 }
 return {states,report};
}
export function advanceRecoveredStudies376(recovery,timing,rows,slot,observedAt,{steps=SPECS}={}){
 const {states,report}=recovery;
 for(const k of Object.keys(SPECS)){
  const s=states[k],r=report.studies[k];
  if(r.state!=='READY'&&r.state!=='NEW_STUDY')continue;
  if(!safeInput({slot,canonicalTiming:timing,rows,canonicalDecision:{slot,observedAt}},slot)){r.state='RECOVERING';r.reason='CURRENT_INPUT_UNAVAILABLE';continue;}
  try{
   const next=steps[k].step(s,timing,rows,slot,observedAt);
   if(!valid(next,k)||next.slot!==slot){r.state='RECOVERING';r.reason='CURRENT_STATE_INVALID';continue;}
   states[k]=next;report.studies[k]={state:'CURRENT',checkpointSlot:slot,lagMinutes:0};
  }catch{r.state='RECOVERING';r.reason='CURRENT_STEP_ERROR';}
 }
 return recovery;
}
