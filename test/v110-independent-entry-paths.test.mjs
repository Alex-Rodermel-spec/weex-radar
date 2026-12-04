import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateIndependentPath as evaluate,summarizeIndependentPaths} from '../lib/v110-independent-entry-paths.mjs';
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
