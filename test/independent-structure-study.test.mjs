import test from 'node:test';
import assert from 'node:assert/strict';
import {confirmedSwings,independentStructureSnapshot,independentStructureReplay} from '../lib/independent-structure-study.mjs';
import {HORIZONS} from '../lib/matched-horizon-study.mjs';
const m=60000,base=Date.UTC(2026,11,6);
const bar=(i,c)=>({t:base+i*m,o:c,h:c+.1,l:c-.1,c,v:100,b:60});
test('pivot is observable only after two right-hand closed bars, not at pivot time',()=>{
 const a=[100,101,103,101,100].map((c,i)=>bar(i,c));
 assert.equal(confirmedSwings(a.slice(0,4)).length,0);
 assert.deepEqual(confirmedSwings(a),[{kind:'HIGH',price:103.1,pivotAt:base+3*m,confirmedAt:base+5*m}]);
 const outside=a.map((b,i)=>i===2?{...b,l:90}:b);
 assert.equal(confirmedSwings(outside).length,0);
});
test('EMA context uses only 250 contiguous completed candles; missing flow is unknown',()=>{
 const a=Array.from({length:250},(_,i)=>bar(i,100+i*.01)),at=base+250*m;
 const r=independentStructureSnapshot(a,at);
 assert.ok(r.ema[9]>r.ema[20]&&r.ema[20]>r.ema[50]&&r.ema[50]>r.ema[200]);
 assert.equal(r.candidates.ema20_50,1);assert.equal(r.candidates.ema9_20_context200,1);
 assert.equal(r.flow,null);assert.equal(r.zigzag,0);
 assert.equal(independentStructureSnapshot(a,at+m),null);
 assert.equal(independentStructureSnapshot(a.slice(1),at),null);
 assert.equal(independentStructureSnapshot(a.map((b,i)=>i===100?{...b,t:b.t+m}:b),at),null);
});
test('independent ZigZag works in both directions without FORECAST and separates flow',()=>{
 for(const sign of [1,-1]){
  const values=Array.from({length:250},(_,i)=>i<240?100:100+sign*[0,1,2,1,0,-1,-2,-3,-2,-1][i-240]);
  const a=values.map((c,i)=>bar(i,c)),at=base+250*m;
  const r=independentStructureSnapshot(a,at,{at,sign});
  assert.equal(r.zigzag,sign);assert.equal(r.candidates.zigzag_flow,sign);
  const opposed=independentStructureSnapshot(a,at,{at,sign:-sign});
  assert.equal(opposed.zigzag,sign);assert.equal(opposed.candidates.zigzag_flow,0);
  assert.equal(independentStructureSnapshot(a,at,{at:at-m,sign}).flow,null);
 }
});
test('same anchors, all horizons, purged split and explicitly descriptive results',()=>{
 const a=Array.from({length:1000},(_,i)=>bar(i,100+Math.sin(i/5)));
 const r=independentStructureReplay(a,b=>({at:b.at(-1).t+m,sign:1}));
 assert.ok(r.completeAnchors>0);assert.ok(r.missing.PENDING>0);
 assert.equal(r.all.anchors,r.completeAnchors);
 assert.ok(r.training.anchors+r.holdout.anchors<r.all.anchors);
 for(const model of Object.values(r.all.models))for(const side of ['LONG','SHORT'])for(const h of HORIZONS)assert.equal(model[side].horizons[h].n,model[side].n);
 assert.equal(r.readyForPromotion,false);assert.equal(r.ordersSent,0);assert.equal(r.fundingIncluded,false);
 assert.equal(r.overlapPossible,true);
});
