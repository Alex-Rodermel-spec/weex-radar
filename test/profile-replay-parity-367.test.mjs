import test from 'node:test';
import assert from 'node:assert/strict';
import {stepMarketProfiles} from '../lib/market-profiles-367.mjs';
import {replayPair,auditBatches,focusedTrain,screenEconomics} from '../scripts/weex-profile-replay-367.mjs';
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

test('focused replay reuses actual seed and refuses mixed modes, never emits holdout',async()=>{
 const [a,b,c]=fixture();const x=await focusedTrain([a,b,c],'ECONOMICS');
 assert.equal(x.complete,false);assert.equal(x.phase,'TRAIN');assert.equal(x.checked,3);
 assert.deepEqual(Object.keys(x.groups['CRYPTO/LONG']),['BASE_30','ATR_COST']);
 const y=await focusedTrain([a,b,c],'HORIZON');
 assert.deepEqual(Object.keys(y.groups['FX/SHORT']),['BASE_30','ATR_COST','ATR_H60','ATR_H120','ATR_TIME_DECAY_60','ATR_MAKER_RETEST']);
 assert.equal(y.sourceSha256,x.sourceSha256);
 await assert.rejects(focusedTrain([b,c],'ECONOMICS'),/ORIGINAL_PROFILE_SEED/);
 assert.equal(screenEconomics(x.groups['CRYPTO/LONG']),'INSUFFICIENT_SAMPLE');
 const s=stepMarketProfiles(null,a.canonicalTiming,a.rows,a.slot,a.canonicalDecision.observedAt,'ECONOMICS');
 assert.throws(()=>stepMarketProfiles(s,b.canonicalTiming,b.rows,b.slot,b.canonicalDecision.observedAt),/MODE_MISMATCH/);
});
test('cost-first replay screens low ATR before all extended entries; production spec remains unchanged',()=>{
 const t=T,now=t+1000,bar=(at)=>({t:at,o:100,h:100.1,l:99.9,c:100,v:100,b:50});
 const rows=[{symbol:'BTCUSDT',book:{spreadBps:4},closedBars:Array.from({length:105},(_,i)=>bar(t-(105-i)*M))}];
 const q={id:'p',symbol:'BTCUSDT',d:1,first:t+2*M,checkFrom:t,observedAt:now,level:100,stop:99,take1:101.2,target:102.4,cost:30,plan:{rewardBps:210}};
 const timing={slot:t,pending:[q]};
 const x=stepMarketProfiles(null,timing,rows,t,now,'HORIZON'),base=stepMarketProfiles(null,timing,rows,t,now);
 assert.equal(x.pending[0].arms.BASE_30.state,'WAIT');
 for(const [k,v] of Object.entries(x.pending[0].arms))if(k!=='BASE_30')assert.equal(v.reason,'LOW_ATR_VS_COST');
 assert.equal(Object.keys(base.pending[0].arms).length,14);
 assert.equal(base.researchMode,undefined);
});
test('screen only proceeds after sufficient paired data and positive relative stress advantage',()=>{
 const a={expected:120,paired:120,missing:0,measured:100,days:[1,2,3],pairedNet:5,pairedStress:4,net:-10};
 assert.equal(screenEconomics({ATR_COST:a}),'HORIZON_RESEARCH');
 assert.equal(screenEconomics({ATR_COST:{...a,pairedStress:-1}}),'NO_COST_ADVANTAGE');
 assert.equal(screenEconomics({ATR_COST:{...a,measured:99}}),'INSUFFICIENT_SAMPLE');
});

test('server parity status returns flags and never raw checkpoint records',async()=>{
 const {profileReplayEvidence}=await import('../lib/profile-replay-parity-368.mjs');
 const [a,b]=fixture();
 assert.deepEqual(profileReplayEvidence(a,b),{state:'EXACT_STATE_MATCH',slot:b.slot,notTrade:true,ordersSent:0,automaticPromotion:false,changesPortfolio:false});
 assert.equal(profileReplayEvidence(null,b).state,'SOURCE_UNAVAILABLE');
 assert.equal(profileReplayEvidence(a,{...b,marketProfiles:{...b.marketProfiles,offered:42}}).state,'UNVERIFIED');
});
test('compact local export retains the exact profile replay inputs',async()=>{
 const {compactProfileBatch}=await import('../scripts/weex-profile-export-368.mjs');
 const [a,b]=fixture();
 assert.equal(replayPair(compactProfileBatch({...a,unifiedPilot:{secret:'do-not-export'}}),compactProfileBatch(b)).state,'EXACT_STATE_MATCH');
 assert.equal(Object.hasOwn(compactProfileBatch(a),'unifiedPilot'),false);
});
test('ASTRA receives frozen pre-profile 101 trades and bounded TRAIN only',async()=>{
 const {trainingBrief}=await import('../lib/astra-weekly-342.mjs');
 const {LEGACY_ECONOMICS:l}=await import('../lib/legacy-economics-368.mjs');
 assert.equal(Object.values(l.groups).reduce((a,v)=>a+v.n,0),101);
 assert.equal(Object.values(l.exits).reduce((a,v)=>a+v.n,0),101);
 assert.ok(Math.abs(l.totals.grossUSD-l.totals.costUSD-l.totals.netUSD)<1e-6);
 const m={measured:20,expected:25,net:-10,stress:-20,pairedNet:5,paired:25,missing:0,skipped:5};
 const b={slot:l.cutoff+M,marketProfiles:{since:l.cutoff,cohorts:{TRAIN:{'CRYPTO/LONG':{BASE_30:m,ATR_COST:m,H120:m}},HOLDOUT:{'CRYPTO/LONG':{BASE_30:{...m,net:123456789}}}}}};
 const x=trainingBrief(b);assert.equal(x.legacyEconomics.total[0],101);
 assert.equal(x.legacyEconomics.purpose,'RETROSPECTIVE_DIAGNOSTIC_NOT_HOLDOUT');
 assert.equal(x.marketProfileTrain.length,3);assert.equal(x.marketProfileTrain[1].arm,'ATR_COST');
 assert.ok(!JSON.stringify(x).includes('123456789'));assert.ok(Buffer.byteLength(JSON.stringify(x))<=6000);
});
