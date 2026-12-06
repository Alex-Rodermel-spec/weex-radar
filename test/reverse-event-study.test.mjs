import test from 'node:test';
import assert from 'node:assert/strict';
import {precursorFeatures,reverseEventStudy} from '../lib/reverse-event-study.mjs';
const m=60000,base=Date.UTC(2026,11,5);
const bars=Array.from({length:400},(_,i)=>({t:base+i*m,o:100,c:100,h:100.1,l:99.9,v:10,b:7}));
test('fixed anchors, flat controls and cost, no fabricated wins',()=>{
 const r=reverseEventStudy(bars);
 assert.equal(r.available,true);assert.ok(r.all.anchors>0);
 assert.equal(r.all.labels.OTHER,r.all.anchors);
 assert.equal(r.all.rules['5_FLOW'].n,r.all.anchors);
 assert.equal(r.all.rules['5_FLOW'].meanNetBps,-26);
 assert.equal(r.all.rules['5_FLOW'].positive,0);
 assert.equal(r.all.rules['5_FLOW'].tp,0);
 assert.ok(r.training.anchors+r.holdout.anchors<=r.all.anchors);
 assert.equal(r.readyForPromotion,false);assert.equal(r.ordersSent,0);
});
test('past features do not depend on future bars, symmetric sell vote, gaps rejected',()=>{
 const a=precursorFeatures(bars.slice(0,45),5);
 const b=precursorFeatures(bars.slice(0,45).map(x=>({...x,b:3})),5);
 assert.equal(a.votes.FLOW,1);assert.equal(b.votes.FLOW,-1);
 assert.equal(precursorFeatures(bars.slice(0,45).filter((_,i)=>i!==10),5),null);
 const changed=bars.map((x,i)=>i>=45?{...x,c:101,h:101.1}:x);
 assert.deepEqual(precursorFeatures(changed.slice(0,45),5),a);
});
test('future close labels and non-events are exhaustive',()=>{
 const moved=bars.map((x,i)=>{const p=100*(1+.01*Math.floor(i/20)%2);return {...x,o:p,c:p,h:p+.1,l:p-.1}});
 const r=reverseEventStudy(moved);
 assert.equal(Object.values(r.all.labels).reduce((a,b)=>a+b,0),r.all.anchors);
 for(const a of Object.values(r.all.rules)){assert.equal(a.tp+a.fp,a.n);assert.ok(a.n<=r.all.anchors)}
});
