import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeCheckpoint376,decodeCheckpoint376,MAX_RAW_376,MAX_WIRE_376} from '../lib/checkpoint-storage-376.mjs';
import {recoverStudies376,advanceRecoveredStudies376} from '../lib/study-recovery-376.mjs';
import {PROFILE_POLICY,stepMarketProfiles} from '../lib/market-profiles-367.mjs';
import {ENTRY_EXIT_370,stepEntryExit370} from '../lib/entry-exit-370.mjs';
const M=60000,T=1797347220000;
const input=slot=>({policy:'market-memory-v1',slot,rows:[],canonicalTiming:{slot,pending:[]},canonicalDecision:{slot,observedAt:slot+100}});
const seed=slot=>({...input(slot),marketProfiles:stepMarketProfiles(null,input(slot).canonicalTiming,[],slot,slot+100),entryExit370:stepEntryExit370(null,input(slot).canonicalTiming,[],slot,slot+100)});
test('small legacy minute remains readable, storage metadata is nonenumerable',()=>{
 const b=seed(T),r=encodeCheckpoint376(b);assert.equal(r.storage.format,'LEGACY_JSON');assert.deepEqual(decodeCheckpoint376(r.payload),b);assert.equal(decodeCheckpoint376(r.payload).checkpointStorage376.format,'LEGACY_JSON');
});
test('overflow uses lossless hashed sections, keeps ledger, both studies and old research',()=>{
 const b={...seed(T),unifiedPilot:{balance:244.32,history:[{id:'unchanged'}]},financial372:{state:'SAVED'},profitStudy:{data:'x'.repeat(1900000)},entryDiagnostics:{data:'ø'.repeat(1900000)},qualityLab:{data:'y'.repeat(1000000)}};
 const r=encodeCheckpoint376(b),decoded=decodeCheckpoint376(r.payload);
 assert.ok(r.storage.rawBytes>MAX_WIRE_376);assert.ok(r.storage.wireBytes<MAX_WIRE_376);assert.equal(r.storage.sections.length,3);assert.deepEqual(decoded,b);assert.equal(decoded.checkpointStorage376.wireBytes,r.storage.wireBytes);
});
test('large market rows are losslessly packed when root itself is too large',()=>{
 const b={...seed(T),rows:[{symbol:'BTCUSDT',data:'a'.repeat(5500000)}],unifiedPilot:{balance:244.32}};
 const r=encodeCheckpoint376(b);assert.ok(r.storage.sections.some(s=>s.group==='market'));assert.deepEqual(decodeCheckpoint376(r.payload),b);
});
test('checksum, manifest, oversize and duplicate section tampering fail closed',()=>{
 const b={...seed(T),profitStudy:{data:'x'.repeat(4500000)}};
 const {payload}=encodeCheckpoint376(b);
 for(const mutate of [x=>x.packed376.sections.pop(),x=>x.packed376.sections.push(x.packed376.sections[0]),x=>x.packed376.sections[0].gzip='YQ==',x=>x.slot+=M,x=>x.packed376.rawBytes=MAX_RAW_376+1]){
  const x=JSON.parse(payload);mutate(x);assert.throws(()=>decodeCheckpoint376(JSON.stringify(x)));
 }
 assert.throws(()=>encodeCheckpoint376({...b,profitStudy:{data:'x'.repeat(MAX_RAW_376)}}));
});
test('recover both terminal BATCH_SIZE_LIMIT markers from exact archived predecessor',async()=>{
 const b=seed(T-M),prior={...input(T+M),marketProfiles:{policy:PROFILE_POLICY,state:'INCOMPLETE',slot:T,reason:'BATCH_SIZE_LIMIT'},entryExit370:{policy:ENTRY_EXIT_370,state:'INCOMPLETE',slot:T,reason:'BATCH_SIZE_LIMIT'}};
 const history=new Map([[T-M,b],[T,input(T)],[T+M,input(T+M)]]);let reads=0;
 const r=await recoverStudies376(prior,T+2*M,{read:async t=>{reads++;return history.get(t);}});
 assert.equal(r.report.studies.marketProfiles.state,'READY');assert.equal(r.report.studies.entryExit370.state,'READY');assert.equal(reads,3);
 advanceRecoveredStudies376(r,input(T+2*M).canonicalTiming,[],T+2*M,T+2*M+100);
 let p=b.marketProfiles,e=b.entryExit370;for(const t of [T,T+M,T+2*M]){p=stepMarketProfiles(p,input(t).canonicalTiming,[],t,t+100);e=stepEntryExit370(e,input(t).canonicalTiming,[],t,t+100);}
 assert.deepEqual(r.states.marketProfiles,p);assert.deepEqual(r.states.entryExit370,e);assert.equal(r.report.studies.entryExit370.state,'CURRENT');assert.equal(e.missingCycles,0);assert.equal(e.since,T-M);
});
test('missing archived minute stalls and never jumps, healthy study does not need archive reads',async()=>{
 const b=seed(T),target=T+3*M;let reads=0;
 const r=await recoverStudies376(b,target,{read:async t=>{reads++;return t===T+M?null:input(t);}});
 assert.equal(r.report.studies.entryExit370.reason,'ARCHIVE_INPUT_UNAVAILABLE');assert.equal(r.states.entryExit370.slot,T);
 advanceRecoveredStudies376(r,input(target).canonicalTiming,[],target,target+100);
 assert.equal(r.states.entryExit370.slot,T);assert.equal(r.states.marketProfiles.slot,T);
 const current=await recoverStudies376(seed(target-M),target,{read:async()=>{throw Error('must not read');}});
 assert.equal(current.report.reads,0);assert.equal(current.report.studies.entryExit370.state,'READY');
});
test('recovery read cap persists partial progress, no fabricated reseed',async()=>{
 const b=seed(T),target=T+10*M;const r=await recoverStudies376(b,target,{read:async t=>input(t)});
 assert.equal(r.report.reads,4);assert.equal(r.states.entryExit370.slot,T+4*M);assert.equal(r.states.entryExit370.since,T);
 const marker={...input(T+M),entryExit370:{policy:ENTRY_EXIT_370,state:'INCOMPLETE',slot:T,reason:'BATCH_SIZE_LIMIT'},marketProfiles:null};
 const missing=await recoverStudies376(marker,T+2*M,{read:async()=>null});assert.equal(missing.states.entryExit370.state,'INCOMPLETE');assert.notEqual(missing.report.studies.entryExit370.state,'NEW_STUDY');
});
