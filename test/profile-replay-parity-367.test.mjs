import test from 'node:test';
import assert from 'node:assert/strict';
import {stepMarketProfiles} from '../lib/market-profiles-367.mjs';
import {replayPair,auditBatches} from '../scripts/weex-profile-replay-367.mjs';
const M=60000,T=Date.UTC(2026,11,15,12);
function fixture(){
 const build=(slot,prior)=>{const observedAt=slot+1000,rows=[],canonicalTiming={slot,pending:[]},canonicalDecision={slot,observedAt};
 return {policy:'market-memory-v1',slot,rows,canonicalTiming,canonicalDecision,marketProfiles:stepMarketProfiles(prior,canonicalTiming,rows,slot,observedAt)};};
 const a=build(T,null),b=build(T+M,a.marketProfiles),c=build(T+2*M,b.marketProfiles);
 return [a,b,c];
}
test('exact replay using the original kernel and archived observation timestamp',async()=>{
 const [a,b,c]=fixture();assert.equal(replayPair(a,b).state,'EXACT_STATE_MATCH');
 const result=await auditBatches([a,b,c]);assert.equal(result.checked,2);assert.equal(result.state,'EXACT_PARITY');assert.equal(result.optunaConnected,false);
});
test('modified state, missing inputs and noncontiguous snapshots fail closed',()=>{
 const [a,b,c]=fixture();
 assert.throws(()=>replayPair(a,c),/NONCONTIGUOUS/);
 assert.throws(()=>replayPair(a,{...b,canonicalTiming:null}),/CANONICAL_INPUT/);
 assert.throws(()=>replayPair(a,{...b,canonicalDecision:null}),/OBSERVATION_TIME/);
 assert.throws(()=>replayPair(a,{...b,marketProfiles:{...b.marketProfiles,offered:42}}),/MISMATCH/);
});
test('unchanged carry is not counted as an executed replay',async()=>{
 const [a,b]=fixture(),carry={...b,marketProfiles:a.marketProfiles};
 assert.equal(replayPair(a,carry).state,'CARRIED_NOT_EXECUTED');
 await assert.rejects(auditBatches([a,carry]),/NO_EXECUTED_PAIR/);
 assert.throws(()=>replayPair(a,{...carry,marketProfiles:{...a.marketProfiles,offered:42}}),/UNEXPLAINED_CARRY/);
});
