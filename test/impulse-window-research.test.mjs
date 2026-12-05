import test from 'node:test';
import assert from 'node:assert/strict';
import {detectImpulseWindow,replayImpulseWindow} from '../lib/impulse-window-research.mjs';
const m=60000,base=Date.UTC(2026,11,5);
const bar=(i,o,h,l,c)=>({time:base+i*m,closeTime:base+(i+1)*m,open:o,high:h,low:l,close:c,volume:10});
const prefix=Array.from({length:35},(_,i)=>i<30?bar(i,100,100.1,99.9,100):bar(i,100,100.01,99.99,100));
test('first expansion is causal and symmetric; stale/gapped context is rejected',()=>{
 const long=detectImpulseWindow([...prefix,bar(35,100,100.08,99.995,100.075)]);
 assert.equal(long.sign,1);assert.equal(long.compressed,true);
 const short=detectImpulseWindow([...prefix,bar(35,100,100.005,99.92,99.925)]);
 assert.equal(short.sign,-1);assert.equal(short.compressed,true);
 assert.equal(detectImpulseWindow([...prefix,bar(35,100,100.008,99.995,100.005)]),null);
 assert.equal(detectImpulseWindow([...prefix,bar(36,100,100.08,99.995,100.075)]),null);
});
test('replay fixed anchors, costs, no overlap across split, no lookahead trade approval',()=>{
 const rows=Array.from({length:300},(_,i)=>i%40===35?bar(i,100,100.08,99.995,100.075):
 i%40>=30&&i%40<35?bar(i,100,100.01,99.99,100):bar(i,100,100.1,99.9,100));
 const r=replayImpulseWindow(rows);
 assert.equal(r.available,true);assert.ok(r.all.baseline.n>0);
 assert.equal(r.all.baseline.n,r.all.compression.n+r.all.withoutCompression.n);
 assert.ok(r.training.baseline.n+r.holdout.baseline.n<=r.all.baseline.n);
 for(const x of Object.values(r.all.baseline.outcomes)){assert.equal(x.n,r.all.baseline.n);assert.equal(x.meanNetProxyBps,-26);}
 assert.equal(r.readyForPromotion,false);assert.equal(r.ordersSent,0);
 assert.equal(replayImpulseWindow(rows.filter((_,i)=>i!==42)).available,false);
});
