import test from 'node:test';
import assert from 'node:assert/strict';
import {archivePaperCheckpoint,sixPointEvidence} from '../lib/six-point-358.mjs';
const H=3600000,M=60000;
const b={slot:H-M,unifiedPilot:{slot:H-M,state:'MODEL_RUNNING',history:[{id:'one'}]}};
test('immutable checkpoint copied and read back; not independent backup',async()=>{
 const store=new Map();const io={write:async(p,s,o)=>{assert.equal(o.access,'private');assert.equal(o.allowOverwrite,false);store.set(p,s);},read:async p=>({stream:new Response(store.get(p)).body})};
 const r=await archivePaperCheckpoint(b,H,io);assert.equal(r.state,'READBACK_VERIFIED');assert.equal(r.independentBackup,false);assert.equal(JSON.parse([...store.values()][0]).sections.unifiedPilot.history[0].id,'one');
});
test('checkpoint rejects stale source, corrupt copy and unavailable storage',async()=>{
 assert.equal((await archivePaperCheckpoint({...b,slot:0},H,{})).state,'SOURCE_NOT_VERIFIED');
 assert.equal((await archivePaperCheckpoint(b,H,{write:async()=>{},read:async()=>({stream:new Response('wrong').body})})).state,'READBACK_MISMATCH');
 assert.equal((await archivePaperCheckpoint(b,H,{write:async()=>{throw Error('offline');}})).state,'STORAGE_UNAVAILABLE');
});
test('six point evidence never substitutes alignment for direct receipt, costs remain modeled',()=>{
 const h=[{direction:'LONG',entryPrice:101,plannedLevel:100,notional:100,costBps:20,netBeforeFunding:-.1,funding:'UNKNOWN',reason:'TIME'},{reason:'STOP'}];
 const v={unifiedPilot:{history:h},canonicalDecision:{sourceAudit:{sources:{RADAR:{alignmentMarkets:31},FORECAST:{directMarkets:0},FOLLOWER:{declaredMarkets:1}}},decisions:[]}};
 const r=sixPointEvidence(b,v);assert.equal(r.sources.state,'NOT_VERIFIED');assert.equal(r.sources.scannerHealthVerified,false);assert.equal(r.entry.plannedLevelKnown,1);assert.ok(Math.abs(r.entry.meanAdverseChaseBps-100)<1e-8);assert.equal(r.costs.covered,1);assert.equal(r.costs.modeledCostUSD,.2);assert.equal(r.costs.grossBeforeModeledCostUSD,.1);assert.equal(r.costs.fundingUnknown,2);assert.equal(r.exit.reasons.TIME,1);assert.equal(r.evolution.profitEstablished,false);assert.equal(r.history.independentBackupVerified,false);
});
test('missing data remains unknown, even validated study is not active',()=>{
 const a=sixPointEvidence(b,{profitStudy:{validated:true}});assert.equal(a.entry.meanAdverseChaseBps,null);assert.equal(a.costs.modeledCostUSD,null);assert.equal(a.exit.state,'RESEARCH_VALIDATED_NOT_APPLIED');assert.equal(a.sources.bySource.RADAR.direct,null);
});
