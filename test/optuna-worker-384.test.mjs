import test from 'node:test';
import assert from 'node:assert/strict';
import {MEMORY_SYMBOLS} from '../memory-universe.mjs';
import {stepEntryExit370,GROUPS_370} from '../lib/entry-exit-370.mjs';
import {entryExitReplay370} from '../lib/portfolio-replay-370.mjs';
import {createUnifiedPilot,stepUnifiedPilot,applyOwnerPaperMode,applyDynamicCapacity,applyEntryQuality} from '../lib/unified-paper-pilot-347.mjs';
import {replay370} from '../scripts/weex-entry-exit-370.mjs';
import {optunaEnvelope380,readOptunaCandidate380,optunaPath380} from '../lib/optuna-intake-380.mjs';
import {selectTrainWindow384,runOptunaWorker384} from '../scripts/weex-optuna-worker-384.mjs';
import {gapCoverage413,studyCoverage413,recordArchiveGap413,recoverStudies376,advanceRecoveredStudies376} from '../lib/study-recovery-376.mjs';
import {stepMarketProfiles} from '../lib/market-profiles-367.mjs';
const M=60000,T=1797487200000,END=T+10079*M,NOW=END+2*M;
function batch(slot){return {policy:'market-memory-v1',slot,rows:[],canonicalTiming:{slot,pending:[]},canonicalDecision:{slot,observedAt:slot+100},canonicalLifecycle:{slot,observedAt:slot+100,records:{}}};}
function seed(){const a=batch(T);a.entryExit370=stepEntryExit370(null,a.canonicalTiming,a.rows,T,T+100);a.unifiedPilot=stepUnifiedPilot(createUnifiedPilot(T),a.canonicalTiming,a.canonicalLifecycle,a.rows,T,T+100);return a;}
function rollover(){const a=seed(),p=batch(T-M);p.entryExit370=stepEntryExit370(null,p.canonicalTiming,p.rows,T-M,T-M+100);p.entryExit370.universeSize=MEMORY_SYMBOLS.length+1;
 a.entryExit370.previousEpoch379={checkpointSlot:p.slot,since:p.entryExit370.since,gaps:null,unresolved:0,universeSize:p.entryExit370.universeSize,reason:'NEW_PROSPECTIVE_RESEARCH_AFTER_UNIVERSE_CHANGE'};
 const b=batch(T+M);b.entryExit370=stepEntryExit370(a.entryExit370,b.canonicalTiming,b.rows,b.slot,b.slot+100);const x=applyEntryQuality(applyDynamicCapacity(applyOwnerPaperMode(a.unifiedPilot,b.slot),b.slot),b.slot);b.unifiedPilot=stepUnifiedPilot(x,b.canonicalTiming,b.canonicalLifecycle,b.rows,b.slot,b.slot+100);return {p,a,b};}
test('exact restart replay requires matching predecessor and fails on mutated rollover metadata',async()=>{
 const {p,a,b}=rollover();
 assert.equal(entryExitReplay370(null,a).state,'SEED_LINEAGE_UNVERIFIED');
 assert.equal(entryExitReplay370(null,a,{seedPrevious:p}).state,'EXACT_SEED_MATCH');
 assert.equal(entryExitReplay370(p,a).state,'EXACT_SEED_MATCH');
 assert.equal(entryExitReplay370(a,b).state,'EXACT_STATE_MATCH');
 const r=await replay370([a,b],{seedPrevious:p});assert.equal(r.checked,2);assert.equal(r.complete,false);assert.equal(r.pilotChecked,1);
 await assert.rejects(replay370([a,b]),/ORIGINAL_370_SEED_REQUIRED/);
 const bad=structuredClone(a);bad.entryExit370.previousEpoch379.unresolved=999;
 assert.equal(entryExitReplay370(null,bad,{seedPrevious:p}).state,'SEED_LINEAGE_UNVERIFIED');
 const tampered=structuredClone(a);tampered.entryExit370.resolved=999;
 assert.equal(entryExitReplay370(null,tampered,{seedPrevious:p}).state,'STATE_MISMATCH');
 const gap=structuredClone(p);gap.entryExit370.universeSize=MEMORY_SYMBOLS.length;gap.entryExit370.archiveGapRecovery={count:1,firstSlot:T-M,lastSlot:T-M,reason:'ARCHIVE_INPUT_UNAVAILABLE_AFTER_RETRIES'};
 const next=structuredClone(a);next.entryExit370.previousEpoch379={checkpointSlot:T-M,since:T-M,gaps:gap.entryExit370.archiveGapRecovery,unresolved:0,universeSize:MEMORY_SYMBOLS.length,reason:'NEW_PROSPECTIVE_RESEARCH_AFTER_ARCHIVE_GAP'};
 assert.equal(entryExitReplay370(null,next,{seedPrevious:gap}).state,'EXACT_SEED_MATCH');
});
function complete(){
 const a=seed(),s=structuredClone(a.entryExit370);s.slot=END;s.cycles=10080;
 const train={policy:'entry-exit-train-370-v1',phase:'TRAIN',complete:true,holdoutExposed:false,ordersSent:0,automaticPromotion:false,checked:10080,pilotChecked:10079,first:T,last:END,sourceSha256:'a'.repeat(64),groups:s.cohorts.TRAIN};
 const report={policy:'entry-exit-optuna-370-v1',phase:'TRAIN',complete:true,state:'RESEARCH_ONLY',holdoutExposed:false,ordersSent:0,automaticPromotion:false,sourceSha256:train.sourceSha256,sourceStart:T,sourceEnd:END,groups:Object.fromEntries(GROUPS_370.map(k=>[k,{state:'NO_COST_ADVANTAGE',nomination:null}]))};
 return {a,s,train,report};
}
const stream=x=>({stream:new Response(JSON.stringify(x)).body});
test('negative Optuna outcome persists as verified evidence, never a candidate',async()=>{
 const {s,train,report}=complete(),e=optunaEnvelope380(train,report,END+1000);assert.ok(e);
 const x=await readOptunaCandidate380(s,NOW,{read:async()=>stream(e)});
 assert.equal(x.status.state,'VERIFIED_NO_TRAIN_WINNER');assert.equal(x.status.reportVerified,true);assert.equal(x.plan,null);
 assert.equal(optunaEnvelope380(train,{...report,phase:'HOLDOUT'},END+1000),null);
 assert.equal((await readOptunaCandidate380(s,NOW,{read:async()=>stream({...e,generatedAt:NOW+1000})})).status.state,'REPORT_REJECTED');
 const g=s.cohorts.TRAIN['CRYPTO/LONG'];const m={expected:120,measured:110,paired:120,missing:0,net:250,stress:120,gains:300,losses:50,pairedNet:200,pairedStress:100,days:[1,2,3]};
 Object.assign(g.ATR_COST,m,{stress:60});Object.assign(g.ATR_DIRECT_120,m);
 report.groups['CRYPTO/LONG']={state:'REQUIRES_HOLDOUT_FORWARD_PORTFOLIO',nomination:'ATR_DIRECT_120',stressPerOpportunityBps:1};
 const unsupported=optunaEnvelope380(train,report,END+1000);assert.ok(unsupported);
 const y=await readOptunaCandidate380(s,NOW,{read:async()=>stream(unsupported)});
 assert.equal(y.status.state,'VERIFIED_NO_SUPPORTED_HYPOTHESIS');assert.equal(y.plan,null);
});
function status(s){return {state:'FRESH',notTrade:true,ordersSent:0,slot:END+M,completedAt:NOW-1000,entryExit370:{...s,state:'SHADOW',slot:END+M,pending:0}};}
test('worker waits with no private reads before complete train and rejects stale/gapped public status',async()=>{
 const {s}=complete(),x=status(s);assert.deepEqual(selectTrainWindow384(x,NOW),{first:T,last:END,count:10080});
 const read=async()=>assert.fail('forbidden private read');
 for(const bad of [{...x,state:'STALE'},{...x,completedAt:NOW-180000},{...x,ordersSent:1},{...x,entryExit370:{...x.entryExit370,cycles:10079}},{...x,entryExit370:{...x.entryExit370,inputMissing:1}}]){
  assert.equal((await runOptunaWorker384(bad,{now:NOW,read})).state,'WAITING_COMPLETE_TRAIN');
 }
 const y=await runOptunaWorker384(x,{now:NOW,read:async()=>null,writeReport:read,optimize:read});
 assert.equal(y.state,'BLOCKED_END_CHECKPOINT');
});
test('worker freezes exact TRAIN window, streams all slots once, verifies immutable report and reuses it',async()=>{
 const {a,s,train,report}=complete(),x=status(s);let reads=0,blob=null,writeCount=0,optimized=0;
 const read=async t=>{assert.ok(t>=T&&t<=END);reads++;const b=batch(t);b.entryExit370=t===END?s:a.entryExit370;b.unifiedPilot=a.unifiedPilot;return b;};
 const readReport=async(path,options)=>{assert.equal(path,optunaPath380(T));assert.equal(options.access,'private');assert.equal(options.useCache,false);return blob?{stream:new Response(blob).body}:null;};
 const writeReport=async(path,body,options)=>{assert.equal(path,optunaPath380(T));assert.equal(options.access,'private');assert.equal(options.allowOverwrite,false);writeCount++;blob=body;};
 const replay=async iterable=>{let i=0;for await(const b of iterable){assert.equal(b.slot,T+i*M);i++;}assert.equal(i,10080);return train;};
 const optimize=async r=>{assert.equal(r.holdoutExposed,false);optimized++;return report;};
 const good=await runOptunaWorker384(x,{now:NOW,read,readReport,writeReport,replay,optimize});
 assert.equal(good.state,'PRIVATE_REPORT_VERIFIED');assert.equal(good.winners,0);assert.equal(reads,10080);assert.equal(writeCount,1);assert.equal(optimized,1);
 const envelope=JSON.parse(blob),later=Math.max(NOW,envelope.generatedAt+M);
 const reuse=await runOptunaWorker384({...x,completedAt:later-1000},{now:later,read,readReport,writeReport,replay,optimize});
 assert.equal(reuse.state,'ALREADY_VERIFIED');assert.equal(reads,10081);assert.equal(writeCount,1);assert.equal(optimized,1);
});
test('worker blocks if any TRAIN batch disappears; optimizer and publisher are not called',async()=>{
 const {a,s}=complete(),x=status(s);let reads=0;
 const read=async t=>{reads++;if(t===T+M)return null;return {...batch(t),entryExit370:t===END?s:a.entryExit370,unifiedPilot:a.unifiedPilot};};
 const replay=async seq=>{for await(const b of seq){assert.ok(b.slot<=END);}assert.fail('should stop at gap');};
 await assert.rejects(runOptunaWorker384(x,{now:NOW,read,readReport:async()=>null,replay,optimize:async()=>assert.fail('no optimize'),writeReport:async()=>assert.fail('no write')}),/MISSING_TRAIN_BATCH/);assert.equal(reads,3);
});

test('lagged archived research checkpoint is reconstructed exactly, never fabricated',async()=>{
 const {p,a,b}=rollover();
 const c=batch(T+2*M);
 c.entryExit370=stepEntryExit370(b.entryExit370,c.canonicalTiming,c.rows,c.slot,c.slot+100);
 const x=applyEntryQuality(applyDynamicCapacity(applyOwnerPaperMode(b.unifiedPilot,c.slot),c.slot),c.slot);
 c.unifiedPilot=stepUnifiedPilot(x,c.canonicalTiming,c.canonicalLifecycle,c.rows,c.slot,c.slot+100);
 const lag={...b,entryExit370:a.entryExit370};
 const r=await replay370([a,lag,c],{seedPrevious:p});
 assert.equal(r.checked,3);assert.equal(r.recoveredLagSnapshots,1);
 const bad=structuredClone(lag);bad.entryExit370.resolved=999;
 await assert.rejects(replay370([a,bad,c],{seedPrevious:p}));
 await assert.rejects(replay370([a,c],{seedPrevious:p}));
});


test('bounded missing inputs preserve the epoch and never invent observations',async()=>{
 const a=seed(),t=T+M;
 const profile=stepMarketProfiles(null,a.canonicalTiming,[],T,T+100);
 const gap=recordArchiveGap413(a.entryExit370,stepEntryExit370(a.entryExit370,null,[],t,t),t);
 const profileGap=recordArchiveGap413(profile,stepMarketProfiles(profile,null,[],t,t),t);
 assert.equal(gap.inputMissing,1);assert.equal(gap.offered,0);
 assert.equal(studyCoverage413(gap).pilotChecked,10077);
 assert.equal(gapCoverage413(T,[T]),null);
 assert.equal(gapCoverage413(T,[END]),null);
 assert.equal(gapCoverage413(T,Array.from({length:6},(_,i)=>T+(i+1)*M)),null);
 assert.equal(gapCoverage413(T,Array.from({length:50},(_,i)=>T+(i*2+1)*M)).observedCount,10030);
 assert.equal(gapCoverage413(T,Array.from({length:51},(_,i)=>T+(i*2+1)*M)),null);
 const recovered=await recoverStudies376({slot:t,entryExit370:gap,marketProfiles:profileGap},t+M,{allowGapRecovery:true,read:async()=>assert.fail('unnecessary read')});
 const b=batch(t+M),advanced=advanceRecoveredStudies376(recovered,b.canonicalTiming,b.rows,b.slot,b.slot+100);
 for(const k of ['entryExit370','marketProfiles']){
  assert.equal(advanced.states[k].since,T);assert.equal(advanced.states[k].cycles,3);
  assert.deepEqual(advanced.states[k].archiveGapRecovery.slots,[t]);
 }
 const old=structuredClone(gap);delete old.archiveGapRecovery.slots;
 assert.equal(studyCoverage413(old),null);
});
test('replay accounts for declared gaps and rejects undeclared or altered sources',async()=>{
 const a=seed(),t=T+M,gap={policy:'market-memory-gap-413-v1',slot:t};
 const state=recordArchiveGap413(a.entryExit370,stepEntryExit370(a.entryExit370,null,[],t,t),t);
 const b=batch(t+M),c=batch(t+2*M);
 b.entryExit370=stepEntryExit370(state,b.canonicalTiming,b.rows,b.slot,b.slot+100);
 const bx=applyEntryQuality(applyDynamicCapacity(applyOwnerPaperMode(a.unifiedPilot,b.slot),b.slot),b.slot);
 b.unifiedPilot=stepUnifiedPilot(bx,b.canonicalTiming,b.canonicalLifecycle,b.rows,b.slot,b.slot+100);
 c.entryExit370=stepEntryExit370(b.entryExit370,c.canonicalTiming,c.rows,c.slot,c.slot+100);
 const cx=applyEntryQuality(applyDynamicCapacity(applyOwnerPaperMode(b.unifiedPilot,c.slot),c.slot),c.slot);
 c.unifiedPilot=stepUnifiedPilot(cx,c.canonicalTiming,c.canonicalLifecycle,c.rows,c.slot,c.slot+100);
 const r=await replay370([a,gap,b,c],{declaredGaps:[t]});
 assert.equal(r.checked,4);assert.equal(r.pilotChecked,1);assert.equal(r.complete,false);
 assert.equal(r.sourceCoverage.gapCount,1);assert.equal(r.sourceCoverage.actualPortfolioVerified,false);
 await assert.rejects(replay370([a,gap,b,c]),/UNDECLARED_TRAIN_GAP/);
 const bad=structuredClone(b);bad.entryExit370.resolved=999;
 await assert.rejects(replay370([a,gap,bad,c],{declaredGaps:[t]}),/ENTRY_EXIT_PARITY_FAILED/);
});
test('gapped TRAIN envelope must match the private manifest; no exact portfolio claim',async()=>{
 const {s,train,report}=complete(),t=T+M;
 s.inputMissing=1;s.archiveGapRecovery={count:1,firstSlot:t,lastSlot:t,slots:[t],reason:'ARCHIVE_INPUT_UNAVAILABLE_AFTER_RETRIES'};
 const cov=studyCoverage413(s);train.sourceCoverage=cov;train.pilotChecked=cov.pilotChecked;report.sourceCoverage=cov;
 assert.deepEqual(selectTrainWindow384(status(s),NOW),{first:T,last:END,count:10080});
 const e=optunaEnvelope380(train,report,END+1000);assert.ok(e);
 const x=await readOptunaCandidate380(s,NOW,{read:async()=>stream(e)});
 assert.equal(x.status.reportVerified,true);assert.equal(x.status.exactFullMinuteReplay,false);assert.equal(x.plan,null);
 assert.equal(optunaEnvelope380(train,{...report,sourceCoverage:gapCoverage413(T,[T+2*M])},END+1000),null);
 const bad=structuredClone(s);bad.inputMissing=2;assert.equal(selectTrainWindow384(status(bad),NOW),null);
});
