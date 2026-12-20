// Exact replay first. #379 records repeatedly unavailable archived inputs as
// explicit missing observations, never as signals or fills. A contaminated
// research epoch is archived by immutable prior-slot reference before a fresh
// prospective study begins. No paper ledger or settings are reset.
import {MEMORY_SYMBOLS} from '../memory-universe.mjs';
import {stepMarketProfiles,PROFILE_POLICY} from './market-profiles-367.mjs';
import {stepEntryExit370,ENTRY_EXIT_370} from './entry-exit-370.mjs';
const M=60000,MAX_READS=4,MAX_SEED_LOOKBACK=120*M,GAP_RETRIES=3,COUNT=10080,SPAN=COUNT*M,MAX_GAPS=50,MAX_RUN=5;
const SPECS={marketProfiles:{policy:PROFILE_POLICY,step:stepMarketProfiles},entryExit370:{policy:ENTRY_EXIT_370,step:stepEntryExit370}};
const valid=(s,k)=>s?.policy===SPECS[k].policy&&s.state!=='INCOMPLETE'&&Number.isSafeInteger(s.slot)&&s.slot%M===0&&Number.isSafeInteger(s.since)&&s.since<=s.slot&&Array.isArray(s.pending)&&s.cohorts&&Number.isSafeInteger(s.cycles);
const safeInput=(b,t)=>b?.slot===t&&b?.canonicalTiming?.slot===t&&Array.isArray(b.canonicalTiming.pending)&&Array.isArray(b.rows)&&b.canonicalDecision?.slot===t&&Number.isSafeInteger(b.canonicalDecision.observedAt)&&b.canonicalDecision.observedAt>=t&&b.canonicalDecision.observedAt<t+M;
const flags={notTrade:true,ordersSent:0,automaticPromotion:false,changesPortfolio:false};
// Recorded missing inputs, not synthetic observations. At least 99.5% coverage
// per frozen 7d phase, at most five consecutive missing minutes. First and
// exact TRAIN-end minute must be observed. Legacy unenumerated gaps fail closed.
export function gapCoverage413(first,slots=[]){
 if(!Number.isSafeInteger(first)||first%M||!Array.isArray(slots)||slots.length>3*MAX_GAPS)return null;
 let last=first,run=0;const counts=[0,0,0],train=[];
 for(const t of slots){
  if(!Number.isSafeInteger(t)||t%M||t<=last||t>=first+3*SPAN||t===first+SPAN-M)return null;
  run=t===last+M?run+1:1;
  if(run>MAX_RUN)return null;
  const phase=Math.floor((t-first)/SPAN);if(++counts[phase]>MAX_GAPS)return null;
  if(phase===0)train.push(t);last=t;
 }
 let runs=0;for(let i=0;i<train.length;i++)if(i===0||train[i]!==train[i-1]+M)runs++;
 return {policy:'bounded-train-gaps-413-v1',gapSlots:train,gapCount:train.length,observedCount:COUNT-train.length,pilotChecked:COUNT-1-train.length-runs,minimumCoverage:.995,actualPortfolioVerified:false};
}
export function studyCoverage413(s){
 if(!s||s.missingCycles!==0||s.capacityRefused!==0)return null;
 const g=s.archiveGapRecovery;
 if(!g)return s.inputMissing===0?gapCoverage413(s.since):null;
 if(!Array.isArray(g.slots)||g.count!==g.slots.length||!g.count||g.firstSlot!==g.slots[0]||g.lastSlot!==g.slots.at(-1)||g.reason!=='ARCHIVE_INPUT_UNAVAILABLE_AFTER_RETRIES'||s.inputMissing!==g.count||g.lastSlot>s.slot)return null;
 return gapCoverage413(s.since,g.slots);
}
export function recordArchiveGap413(state,next,t){
 const old=state.archiveGapRecovery;
 next.archiveGapRecovery={count:(old?.count??0)+1,firstSlot:old?.firstSlot??t,lastSlot:t,reason:'ARCHIVE_INPUT_UNAVAILABLE_AFTER_RETRIES',...(!old||Array.isArray(old.slots)?{slots:[...(old?.slots??[]),t]}:{})};
 return next;
}
export async function recoverStudies376(prior,slot,{read,clock=Date.now,deadline=clock()+4000,steps=SPECS,maxReads=MAX_READS,allowGapRecovery=false}={}){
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
 const status=(k,state,extra={})=>{report.studies[k]={state,checkpointSlot:states[k]?.slot??null,lagMinutes:valid(states[k],k)?Math.max(0,(slot-M-states[k].slot)/M):null,...(states[k]?.archiveGapRecovery?{archiveGapRecovery:states[k].archiveGapRecovery,qualificationBlocked:true,boundedTrainCoverage:studyCoverage413(states[k])}:{}),...extra};};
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
    if(!safeInput(b,t)){
     const prev=prior?.researchRecovery376?.studies?.[k];
     const attempts=prev?.nextRead===t&&prev?.lastAttemptSlot<slot?Math.min(GAP_RETRIES,(prev.attempts??0)+1):1;
     // Only count separate persisted cron cycles. Unavailable includes transient
     // failures; never infer that the object was definitively deleted.
     status(k,'RECOVERING',{reason:'ARCHIVE_INPUT_UNAVAILABLE',nextRead:t,attempts,lastAttemptSlot:slot});
     if(!allowGapRecovery||attempts<GAP_RETRIES)continue;
     try{
      const next=steps[k].step(states[k],null,[],t,t);
      if(!valid(next,k)||next.slot!==t||next.inputMissing!==(states[k].inputMissing??0)+1)continue;
      recordArchiveGap413(states[k],next,t);
      states[k]=next;status(k,'RECOVERING',{reason:'ARCHIVE_GAP_RECORDED'});
     }catch{/* preserve the checkpoint and retry */}
     continue;
    }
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
   if(states[k].slot===slot-M){
    // Preserve bounded, enumerated gaps in the same epoch. Only an unbounded
    // or unverified gap (or universe change) forces a new prospective epoch.
    const universeChanged=(states[k].universeSize??31)!==MEMORY_SYMBOLS.length;
    const rollover=allowGapRecovery&&prior?.slot===slot-M&&prior?.[k]?.slot===slot-M&&(universeChanged||states[k].archiveGapRecovery&&!studyCoverage413(states[k]));
    status(k,'READY',rollover?{rolloverFrom:prior.slot,rolloverReason:universeChanged?'UNIVERSE_CHANGED':'ARCHIVE_GAP'}:{});
   }else if(states[k].slot<slot-M){
    const prev=report.studies[k];
    status(k,'RECOVERING',{reason:prev?.reason??'BACKLOG',nextRead:states[k].slot+M,...(prev?.nextRead===states[k].slot+M?{attempts:prev.attempts,lastAttemptSlot:prev.lastAttemptSlot}:{})});
   }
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
   const rollover=r.rolloverFrom===slot-M&&s?.slot===slot-M&&(s.archiveGapRecovery||r.rolloverReason==='UNIVERSE_CHANGED');
   const next=steps[k].step(rollover?null:s,timing,rows,slot,observedAt);
   if(!valid(next,k)||next.slot!==slot){r.state='RECOVERING';r.reason='CURRENT_STATE_INVALID';continue;}
   if(rollover)next.previousEpoch379={checkpointSlot:r.rolloverFrom,since:s.since,gaps:s.archiveGapRecovery??null,unresolved:s.pending.length,universeSize:s.universeSize??31,reason:r.rolloverReason==='UNIVERSE_CHANGED'?'NEW_PROSPECTIVE_RESEARCH_AFTER_UNIVERSE_CHANGE':'NEW_PROSPECTIVE_RESEARCH_AFTER_ARCHIVE_GAP'};
   states[k]=next;report.studies[k]={state:'CURRENT',checkpointSlot:slot,lagMinutes:0,...(next.archiveGapRecovery?{archiveGapRecovery:next.archiveGapRecovery,qualificationBlocked:true,boundedTrainCoverage:studyCoverage413(next)}:{}),...(next.previousEpoch379?{previousEpoch379:next.previousEpoch379}:{})};
  }catch{r.state='RECOVERING';r.reason='CURRENT_STEP_ERROR';}
 }
 return recovery;
}

