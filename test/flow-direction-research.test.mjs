import test from 'node:test';
import assert from 'node:assert/strict';
import {replayFlowDirection} from '../lib/flow-direction-research.mjs';
const m=60000,base=Date.UTC(2026,11,5);
const one=Array.from({length:180},(_,i)=>({time:base+i*m,closeTime:base+(i+1)*m,open:100,close:100,high:101,low:99,volume:10}));
const raw=one.map(b=>[b.time,'100','101','99','100','10',b.closeTime,'1000',10,'7','700']);
const now=one.at(-1).closeTime+1000;
test('independent flow selects only closed known rows, no price direction if flat',()=>{
 const r=replayFlowDirection(one,raw,now);
 assert.equal(r.available,true);assert.ok(r.completeAnchors>0);
 assert.equal(r.all.models.flowOnly.n,r.completeAnchors);
 assert.equal(r.all.models.priceMomentum.n,0);
 assert.equal(r.all.models.aligned.n,0);
 assert.equal(r.all.models.acceleratingFlow.n,0);
 assert.equal(r.all.models.flowOnly.horizons[5].meanNetProxyBps,-26);
 assert.equal(r.readyForPromotion,false);
});
test('unknown flow excluded equally and gapped candles rejected',()=>{
 const r=replayFlowDirection(one,raw.filter((_,i)=>i%5!==0),now);
 assert.equal(r.completeAnchors,0);
 assert.equal(replayFlowDirection(one.filter((_,i)=>i!==42),raw,now).available,false);
});
