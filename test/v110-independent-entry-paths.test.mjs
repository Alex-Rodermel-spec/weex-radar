import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateIndependentPath as evaluate,summarizeIndependentPaths,selectUnifiedDecisions} from '../lib/v110-independent-entry-paths.mjs';
test('each path works without other modules; follower uses frozen leaders and first local catch-up',()=>{
 assert.equal(evaluate('FOLLOWER',[0,0,9],{leaderCount:8}).minute,10);
 assert.equal(evaluate('FORECAST',[0,0,9]).state,'WATCH');
 assert.equal(evaluate('FORECAST',[0,-12,-5]).minute,10);
 assert.equal(evaluate('RADAR',[0]).minute,0);
 assert.equal(evaluate('FOLLOWER',[0,8],{}).state,'UNKNOWN');
});
test('late move is not a new entry; first observed decision is immutable',()=>{
 assert.equal(evaluate('FOLLOWER',[0,50,5],{leaderCount:8}).state,'EXPIRED');
 assert.equal(evaluate('FOLLOWER',[0,8,-40],{leaderCount:8}).minute,5);
 assert.equal(evaluate('FORECAST',[0,-26,-4]).state,'EXPIRED');
 assert.equal(evaluate('FORECAST',[0,0,0,0]).state,'EXPIRED');
});
test('research outcome uses the delayed price, matched immediate baseline, missing data separate',()=>{
 const t=Date.UTC(2026,11,4,8),now=t+3600000;
 const row={symbol:'XRPUSDT',direction:'LONG',frozenAt:t,leaderCount:8,entryTimingGrid:[0,10,20,30,70,90]};
 const out=summarizeIndependentPaths({followerRows:[row,{...row,symbol:'ZECUSDT',entryTimingGrid:undefined}]},now);
 assert.equal(out.FOLLOWER.forward.allKnownImmediate.n,1);
 assert.equal(out.FOLLOWER.forward.counts.UNKNOWN,1);
 assert.equal(out.FOLLOWER.forward.delays[10],1);
 assert.equal(out.FOLLOWER.forward.selectedImmediate.meanBps,20);
 assert.equal(out.FOLLOWER.forward.selectedPath.meanBps,59.94);
 assert.equal(out.FORECAST.all.anchors,0);
 assert.equal(out.readyForPromotion,false);
});

test('direction evidence exposes missing grids separately for forward LONG and SHORT',()=>{
 const t=Date.UTC(2026,11,4,8),now=t+3600000;
 const row={direction:'LONG',frozenAt:t,leaderCount:8,entryTimingGrid:[0,10,20,30,70,90]};
 const out=summarizeIndependentPaths({followerRows:[
  {...row,symbol:'XRPUSDT'},
  {...row,symbol:'ZECUSDT',entryTimingGrid:undefined},
  {...row,symbol:'BTCUSDT',direction:'SHORT'},
  {...row,symbol:'ETHUSDT',direction:'SHORT',leaderCount:1}
 ]},now);
 const {LONG,SHORT}=out.FOLLOWER.directionEvidence.forward;
 assert.deepEqual([LONG.anchors,LONG.completeGrid,LONG.missingGrid,LONG.unknownOther,LONG.evaluable,LONG.coveragePct],[2,1,1,0,1,50]);
 assert.deepEqual([SHORT.anchors,SHORT.completeGrid,SHORT.missingGrid,SHORT.unknownOther,SHORT.evaluable,SHORT.coveragePct],[2,2,0,1,1,50]);
 assert.equal(LONG.selected.n,1);
 assert.equal(SHORT.selected.n,1);
 assert.equal(out.RADAR.directionEvidence.forward.LONG.coveragePct,null);
 assert.equal(out.readyForPromotion,false);
});

test('unified router needs only one source, suppresses repeats and does not reverse active scenario',()=>{
 const t=Date.UTC(2026,11,4,8),min=60000;
 const p=(id,symbol,direction,source,at=t)=>({id,symbol,direction,source,at});
 const out=selectUnifiedDecisions([
  p('a','BTCUSDT','LONG','FOLLOWER'),
  p('b','BTCUSDT','LONG','FORECAST',t+min),
  p('c','BTCUSDT','SHORT','RADAR',t+2*min),
  p('d','BTCUSDT','SHORT','RADAR',t+15*min),
  p('e','ALGOUSDT','LONG','RADAR'),
  p('f','ALGOUSDT','SHORT','FOLLOWER'),
  p('g','ETHUSDT','LONG','FORECAST'),
  p('h','ETHUSDT','LONG','RADAR'),
  p('a','BTCUSDT','LONG','FOLLOWER')
 ]);
 assert.deepEqual(out.accepted.map(x=>x.id),['a','h','d']);
 assert.deepEqual(out.accepted[1].sources,['RADAR','FORECAST']);
 assert.deepEqual(out.counts,{invalid:0,duplicateId:1,mergedSameSide:2,conflictingSameTime:2,conflictingActiveScenario:1});
});
test('unified replay waits for the observable checkpoint and never needs future outcomes to select',()=>{
 const t=Date.UTC(2026,11,4,8),min=60000;
 const f={symbol:'XRPUSDT',direction:'LONG',frozenAt:t,leaderCount:8,entryTimingGrid:[0,10,20,30,70,90]};
 const before=summarizeIndependentPaths({followerRows:[f]},t+10*min).unifiedDecisionReplay;
 assert.equal(before.proposals,0);
 assert.equal(before.sourceStates.FOLLOWER.watch,1);
 const during=summarizeIndependentPaths({followerRows:[f]},t+11*min+1000).unifiedDecisionReplay;
 assert.equal(during.proposals,1);
 assert.equal(during.all.pending,1);
 assert.equal(during.all.delays[10],1);
 const after=summarizeIndependentPaths({followerRows:[f],confirmedRows:[{symbol:'XRPUSDT',direction:'LONG',sentAt:t+12*min}]},t+60*min).unifiedDecisionReplay;
 assert.equal(after.all.decisions,1);
 assert.equal(after.routingCounts.mergedSameSide,1);
 assert.equal(after.bySource.FOLLOWER.selected.meanBps,59.94);
 assert.equal(after.readyForPromotion,false);
});
test('unified replay can select with partial observed checkpoints but never fills missing earlier candles',()=>{
 const t=Date.UTC(2026,11,4,8),now=t+3600000;
 const row={symbol:'XRPUSDT',direction:'LONG',frozenAt:t,leaderCount:8,horizons:{5:{status:'OBSERVED',signedBps:8}}};
 const out=summarizeIndependentPaths({followerRows:[row,{...row,symbol:'ZECUSDT',horizons:{10:{status:'OBSERVED',signedBps:10}}}]},now).unifiedDecisionReplay;
 assert.equal(out.proposals,1);
 assert.equal(out.all.missingOutcome,1);
 assert.equal(out.sourceStates.FOLLOWER.missing,1);
});
