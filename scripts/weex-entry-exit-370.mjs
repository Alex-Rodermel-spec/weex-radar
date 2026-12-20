// Local-only, exact persisted #370 source replay. No cloud writes or settings.
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {readBatches} from './weex-profile-replay-367.mjs';
import {gapCoverage413,studyCoverage413,recordArchiveGap413} from '../lib/study-recovery-376.mjs';
import {preStudyFinance372} from '../lib/financial-reporting-372.mjs';
import {ENTRY_EXIT_370,GROUPS_370,stepEntryExit370,nominate370,qualifies370,costScreen370} from '../lib/entry-exit-370.mjs';
import {pilotReplay370,entryExitReplay370,createPortfolio370,stepPortfolio370,portfolioSummary370,comparePortfolios370} from '../lib/portfolio-replay-370.mjs';
const M=60000,SPAN=10080*M,flags={notTrade:true,ordersSent:0,automaticPromotion:false,changesPortfolio:false,actualCostsVerified:false};
const complete=s=>s.missingCycles===0&&s.inputMissing===0&&s.capacityRefused===0&&s.pending.length===0;
const selections=s=>Object.fromEntries(GROUPS_370.map(k=>[k,nominate370(s.cohorts.TRAIN[k])]));
const base=Object.fromEntries(GROUPS_370.map(k=>[k,'BASE_30']));
function validateNomination(n,s,digest){
 if(n?.policy!=='entry-exit-optuna-370-v1'||n.phase!=='TRAIN'||n.sourceSha256!==digest||n.complete!==true||n.ordersSent!==0||n.automaticPromotion!==false||n.holdoutExposed!==false||n.state!=='RESEARCH_ONLY'||Object.keys(n.groups??{}).length!==GROUPS_370.length)throw Error('INVALID_TRAIN_NOMINATION');
 const expected=selections(s);
 for(const k of GROUPS_370)if(!Object.hasOwn(n.groups,k)||n.groups[k].nomination!==expected[k])throw Error('NOMINATION_MISMATCH '+k);
 return expected;
}
export async function replay370(batches,{nomination=null,seedPrevious=null,declaredGaps=[]}={}){
 let state=null,previous=null,first=null,last=null,checked=0,pilotChecked=0,trainDigest=null,selected=null,portfolioDiagnostic372=null;const hash=createHash('sha256'),portfolios={},recentStates=new Map();let recoveredLag=0,declaredCoverage=null,seenGaps=0;
 for await(const b of batches){
  if(b?.policy==='market-memory-gap-413-v1'){
   if(nomination||first===null||!declaredCoverage||b.slot!==last+M||b.slot!==declaredGaps[seenGaps])throw Error('UNDECLARED_TRAIN_GAP');
   const next=stepEntryExit370(state,null,[],b.slot,b.slot);
   if(next?.slot!==b.slot||next.inputMissing!==state.inputMissing+1)throw Error('GAP_TRANSITION_FAILED');
   state=recordArchiveGap413(state,next,b.slot);seenGaps++;last=b.slot;checked++;
   hash.update(JSON.stringify(b)+'\n');recentStates.set(b.slot,state);
   while(recentStates.size>8)recentStates.delete(recentStates.keys().next().value);
   continue;
  }
  if(b?.policy!=='market-memory-v1'||b.entryExit370?.policy!==ENTRY_EXIT_370)throw Error('SOURCE_UNAVAILABLE');
  if(first===null){first=b.slot;declaredCoverage=gapCoverage413(first,declaredGaps);if(!declaredCoverage||declaredCoverage.gapCount!==declaredGaps.length||nomination&&declaredGaps.length)throw Error('INVALID_TRAIN_GAP_MANIFEST');if(b.entryExit370.since!==first||b.entryExit370.cycles!==1||entryExitReplay370(null,b,{seedPrevious}).state!=='EXACT_SEED_MATCH')throw Error('ORIGINAL_370_SEED_REQUIRED');portfolioDiagnostic372=preStudyFinance372(b);}
  else{
   if(b.slot!==last+M||b.entryExit370.since!==first||b.entryExit370.state==='INCOMPLETE'||b.canonicalTiming?.slot!==b.slot||b.canonicalDecision?.slot!==b.slot||!Number.isSafeInteger(b.canonicalDecision.observedAt)||b.canonicalDecision.observedAt<b.slot||b.canonicalDecision.observedAt>=b.slot+M||!Array.isArray(b.rows)||new Set(b.rows.map(r=>r.symbol)).size!==b.rows.length)throw Error('ENTRY_EXIT_PARITY_FAILED '+b.slot);
   if(previous.slot===b.slot-M){
    if(pilotReplay370(previous,b).state!=='EXACT_PILOT_STATE_MATCH')throw Error('PILOT_PARITY_FAILED '+b.slot);
    pilotChecked++;
   }else if(!declaredGaps.includes(b.slot-M))throw Error('PILOT_SOURCE_GAP');
  }
  if(!studyCoverage413(b.entryExit370)||(!declaredGaps.length&&b.entryExit370.archiveGapRecovery)||declaredGaps.includes(b.slot))throw Error('INCOMPLETE_STUDY_SOURCE');
  if(b.slot>=first+3*SPAN)throw Error('OUTSIDE_FROZEN_WINDOWS');
  const ph=b.slot<first+SPAN?'TRAIN':b.slot<first+2*SPAN?'HOLDOUT':'FORWARD';
  if(ph!=='TRAIN'){
   if(!nomination)throw Error('HOLDOUT_IN_TRAIN_INPUT');
   if(trainDigest===null){
    if(last!==first+SPAN-M||previous.entryExit370.slot!==last||!complete(state))throw Error('TRAIN_INCOMPLETE');
    trainDigest=hash.digest('hex');selected=validateNomination(nomination,state,trainDigest);
   }
   if(!portfolios[ph]){
    const boundary=first+(ph==='HOLDOUT'?SPAN:2*SPAN);
    if(b.slot!==boundary)throw Error('PHASE_SOURCE_GAP');
    portfolios[ph]={base:createPortfolio370(boundary,base),candidate:createPortfolio370(boundary,selected)};
   }
  }else hash.update(JSON.stringify(b)+'\n');
  const events=[];
  state=previous===null?structuredClone(b.entryExit370):stepEntryExit370(state,b.canonicalTiming,b.rows,b.slot,b.canonicalDecision.observedAt,ph==='TRAIN'?{}:{onBar:e=>events.push(e)});
  // A budget-delayed archived checkpoint may be an EXACT earlier state,
  // while all intervening immutable input snapshots exist. Reconstruct
  // sequentially; verify the persisted state at its own slot and require
  // exact full replay at the end. Never waive a missing input or mismatch.
  const stored=b.entryExit370,persistedAt=stored.slot;
  if(state?.slot!==b.slot||!Number.isSafeInteger(persistedAt)||persistedAt>b.slot)throw Error('ENTRY_EXIT_PARITY_FAILED '+b.slot);
  const corresponding=persistedAt===b.slot?state:recentStates.get(persistedAt);
  if(!corresponding||!isDeepStrictEqual(corresponding,stored))throw Error('ENTRY_EXIT_PARITY_FAILED '+b.slot);
  if(persistedAt!==b.slot)recoveredLag++;
  recentStates.set(b.slot,state);
  // Bounded references to immutable previous replay states, not full archives.
  while(recentStates.size>8)recentStates.delete(recentStates.keys().next().value);
  if(ph!=='TRAIN')for(const k of ['base','candidate'])portfolios[ph][k]=stepPortfolio370(portfolios[ph][k],events,b.rows,b.slot,b.canonicalDecision.observedAt);
  previous=b;last=b.slot;checked++;
 }
 if(!state||checked<2)throw Error('NO_REPLAY_SOURCE');
 if(!nomination){
  const coverage=studyCoverage413(state);
  if(seenGaps!==declaredGaps.length||!coverage||!isDeepStrictEqual(coverage,declaredCoverage))throw Error('TRAIN_GAP_MANIFEST_MISMATCH');
  const full=last===first+SPAN-M&&previous.entryExit370.slot===last&&checked===10080&&pilotChecked===coverage.pilotChecked&&state.pending.length===0;
  return {policy:'entry-exit-train-370-v1',phase:'TRAIN',first,last,checked,pilotChecked,sourceSha256:hash.digest('hex'),complete:full,...(seenGaps?{sourceCoverage:coverage}:{}),recoveredLagSnapshots:recoveredLag,groups:state.cohorts.TRAIN,portfolioDiagnostic372,holdoutExposed:false,portfolioVerified:false,...flags};
 }
 if(!trainDigest)throw Error('HOLDOUT_SOURCE_REQUIRED');
 const reports={};
 for(const ph of Object.keys(portfolios)){
  const end=first+(ph==='HOLDOUT'?2:3)*SPAN,done=last>=end-M&&previous.entryExit370.slot===last&&!state.pending.some(p=>p.phase===ph);
  const a=portfolioSummary370(portfolios[ph].base),c=portfolioSummary370(portfolios[ph].candidate);
  const groups=Object.fromEntries(GROUPS_370.map(k=>[k,{arm:selected[k],passed:!!(done&&selected[k]&&qualifies370(state.cohorts[ph][k][selected[k]],60))}]));
  reports[ph]={complete:done,groups,base:a,candidate:c,state:!done?'COLLECTING':Object.values(groups).some(x=>x.arm&&!x.passed)?'GROUP_REJECTED':!Object.values(selected).some(Boolean)?'NO_TRAIN_WINNER':comparePortfolios370(a,c)};
 }
 const passed=reports.HOLDOUT?.state==='RESEARCH_PORTFOLIO_PASS'&&reports.FORWARD?.state==='RESEARCH_PORTFOLIO_PASS';
 return {policy:'entry-exit-validation-370-v1',phase:'VALIDATION_ONLY',sourceSha256:trainDigest,checked,pilotChecked,selection:selected,reports,portfolioVerified:passed,state:passed?'RESEARCH_REVIEW_ONLY':'NOT_QUALIFIED',...flags,notes:'Independent frozen candidate maps, same capital/risk admission and sampled anchors, X20 matched; actual funding, fills, liquidation and account costs remain unverified. No activation.'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [mode,path,file,seedFile]=process.argv.slice(2);
 if(!path||!['train','validate'].includes(mode)||(mode==='validate'&&!file))throw Error('Usage: node scripts/weex-entry-exit-370.mjs train batches.jsonl [predecessor.json] OR validate batches.jsonl nomination.json [predecessor.json]');
 const nomination=mode==='validate'?JSON.parse(await readFile(file,'utf8')):null;
 const predecessor=mode==='train'?file:seedFile;
 const seedPrevious=predecessor?JSON.parse(await readFile(predecessor,'utf8')):null;
 console.log(JSON.stringify(await replay370(readBatches(path),{nomination,seedPrevious}),null,2));
}

