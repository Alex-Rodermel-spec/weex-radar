import test from 'node:test';
import assert from 'node:assert/strict';
import {recoverStudies376,advanceRecoveredStudies376} from '../lib/study-recovery-376.mjs';
import {stepMarketProfiles,marketProfilesView} from '../lib/market-profiles-367.mjs';
import {stepEntryExit370,entryExit370View} from '../lib/entry-exit-370.mjs';
import {readMasterInput} from '../lib/master-quality.mjs';
const M=60000,T=1797347220000;
const input=slot=>({slot,rows:[],canonicalTiming:{slot,pending:[]},canonicalDecision:{slot,observedAt:slot+100}});
const seed=slot=>({...input(slot),marketProfiles:stepMarketProfiles(null,input(slot).canonicalTiming,[],slot,slot+100),entryExit370:stepEntryExit370(null,input(slot).canonicalTiming,[],slot,slot+100)});
const buf=x=>({stream:new Response(JSON.stringify(x)).body});
const empty={policy:'mega-confluence-v1',slot:T,observedAt:T+100,rows:[],receiptHistory:{RADAR:true,FORECAST:true,FOLLOWER:true},observation:'NO_CANDIDATES'};
test('no signal is a validated observation; positive candidate and corrupt candidate have priority',async()=>{
 let paths=[];const read=async p=>{paths.push(p);return p.endsWith('.empty.json')?buf(empty):null};
 assert.deepEqual(await readMasterInput(T,read),empty);assert.equal(paths.length,2);
 const candidate={...empty,rows:[{id:'a'}]};assert.deepEqual(await readMasterInput(T,async p=>p.endsWith('.empty.json')?buf(empty):buf(candidate)),candidate);
 assert.equal(await readMasterInput(T,async p=>p.endsWith('.empty.json')?buf(empty):buf({broken:true})),null);
 for(const invalid of [{...empty,receiptHistory:{RADAR:true,FORECAST:false,FOLLOWER:true}},{...empty,rows:[{}]},{...empty,observedAt:T+M}])assert.equal(await readMasterInput(T,async p=>p.endsWith('.empty.json')?buf(invalid):null),null);
});
test('three separate unavailable archive probes record one missing input; catch up and retain the bounded-gap epoch, reject legacy unenumerated gaps',async()=>{
 let prior=seed(T);const read=async t=>t===T+M?null:input(t);
 const original=structuredClone(prior.entryExit370);
 for(let t=T+3*M;t<=T+5*M;t+=M){const r=await recoverStudies376(prior,t,{read,allowGapRecovery:true});
  if(t<T+5*M){assert.equal(r.states.entryExit370.slot,T);assert.equal(r.report.studies.entryExit370.attempts,(t-T)/M-2);}
  else{assert.equal(r.states.entryExit370.slot,t-M);assert.equal(r.states.entryExit370.inputMissing,1);assert.equal(r.states.entryExit370.archiveGapRecovery.count,1);assert.equal(r.states.entryExit370.since,T);assert.equal(r.report.studies.entryExit370.rolloverFrom,undefined);}
  advanceRecoveredStudies376(r,input(t).canonicalTiming,[],t,t+100);
  prior={...input(t),...r.states,researchRecovery376:r.report};
 }
 assert.equal(prior.entryExit370.slot,T+5*M);assert.equal(prior.entryExit370.inputMissing,1);assert.equal(prior.entryExit370.offered,original.offered);assert.deepEqual(prior.entryExit370.cohorts,original.cohorts);
 assert.ok(Object.values(entryExit370View(prior.entryExit370,T+5*M).candidates).every(x=>x.state==='INCOMPLETE_INPUT'));
 assert.ok(Object.values(marketProfilesView(prior.marketProfiles,T+5*M).candidates).every(x=>x.arm===null));
 const t=T+6*M,r=await recoverStudies376(prior,t,{read,allowGapRecovery:true});assert.equal(r.report.studies.entryExit370.rolloverFrom,undefined);
 advanceRecoveredStudies376(r,input(t).canonicalTiming,[],t,t+100);
 assert.equal(r.states.entryExit370.since,T);assert.equal(r.states.entryExit370.inputMissing,1);assert.deepEqual(r.states.entryExit370.archiveGapRecovery.slots,[T+M]);
 const legacy=structuredClone(prior);delete legacy.entryExit370.archiveGapRecovery.slots;delete legacy.marketProfiles.archiveGapRecovery.slots;
 const r2=await recoverStudies376(legacy,t,{read,allowGapRecovery:true});assert.equal(r2.report.studies.entryExit370.rolloverFrom,t-M);
 advanceRecoveredStudies376(r2,input(t).canonicalTiming,[],t,t+100);
 assert.equal(r2.states.entryExit370.since,t);assert.equal(r2.states.entryExit370.inputMissing,0);assert.equal(r2.states.entryExit370.previousEpoch379.gaps.count,1);assert.equal(prior.entryExit370.since,T);
});
test('a recovered exact archive does not create a gap or rollover',async()=>{
 let prior=seed(T);const t=T+3*M,r=await recoverStudies376(prior,t,{read:async s=>s===T+M?null:input(s),allowGapRecovery:true});prior={...input(t),...r.states,researchRecovery376:r.report};
 const r2=await recoverStudies376(prior,t+M,{read:async s=>input(s),allowGapRecovery:true});assert.equal(r2.states.entryExit370.slot,t);assert.equal(r2.states.entryExit370.archiveGapRecovery,undefined);assert.equal(r2.report.studies.entryExit370.state,'READY');
});

test('current empty observation must not consume a previous-minute candidate',async()=>{
 const {canonicalDecisions}=await import('../lib/canonical-decision.mjs');
 const prev={policy:'mega-confluence-v1',slot:T-M,observedAt:T-M+100,rows:[{id:'p',symbol:'BTCUSDT',source:'RADAR',direction:'LONG',at:T-M,decisionAt:T-M+100,entryAt:T+M}]};
 const now=T+100,rows=[{symbol:'BTCUSDT',at:T+50,sessionPreference:'IN_MODEL_SESSION',book:{spreadBps:1}}];
 const s=canonicalDecisions([empty,prev],rows,[],T,now);assert.equal(s.inputSlot,T-M);assert.equal(s.decisions.find(x=>x.symbol==='BTCUSDT').state,'CANDIDATE_WATCH');
 const e=canonicalDecisions([empty,null],rows,[],T,now);assert.equal(e.state,'OBSERVED');assert.equal(e.sourceAudit.inputRows,0);assert.ok(e.decisions.find(x=>x.symbol==='BTCUSDT').reasons.includes('NO_COMMON_RECEIPT'));
});
test('writer saves verified empty observation without calling news or occupying candidate path',async()=>{
 const {recordUnifiedStudy}=await import('../lib/unified-structure-study.mjs');let saved;
 const args={master:{history:empty.receiptHistory,freshCandidates:[]},observations:[],env:{WEEX_MEMORY_ENABLED:'true',WEEX_MEMORY_UNTIL:'CONTINUOUS'},clock:()=>T+100,read:async()=>({slot:T-M,completedAt:T-100,rows:[{symbol:'BTCUSDT',at:T-100}]}),fetchImpl:async()=>{throw Error('must not fetch')},write:async (path,raw,opts)=>{saved={path,raw,opts}}};
 const result=await recordUnifiedStudy(args);assert.equal(result.state,'NO_CANDIDATES_SAVED');assert.match(saved.path,/\.empty\.json$/);assert.equal(saved.opts.allowOverwrite,false);assert.equal(saved.opts.access,'private');assert.deepEqual(JSON.parse(saved.raw).rows,[]);
 saved=null;const partial=await recordUnifiedStudy({...args,master:{history:{RADAR:true,FORECAST:false,FOLLOWER:true}}});assert.equal(partial.state,'INPUT_INCOMPLETE');assert.equal(saved,null);
});
