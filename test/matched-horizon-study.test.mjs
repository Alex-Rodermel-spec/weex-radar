import test from 'node:test';
import assert from 'node:assert/strict';
import {HORIZONS,scoreMatchedHorizons,matchedPressureReplay} from '../lib/matched-horizon-study.mjs';
const m=60000,at=Date.UTC(2026,11,6),end=at+241*m;
const rows=Array.from({length:241},(_,i)=>({t:at+i*m,o:100,h:102,l:99,c:101}));
test('same delayed fill and complete cohort for all horizons, both directions',()=>{
 for(const sign of [1,-1]){
  const r=scoreMatchedHorizons({at,sign,bars:rows,now:end});
  assert.equal(r.state,'OBSERVED');assert.equal(r.entryAt,at+m);assert.equal(r.completedAt,end);
  assert.deepEqual(Object.keys(r.horizons).map(Number),HORIZONS);
  for(const h of HORIZONS)assert.deepEqual(r.horizons[h],{grossBps:sign*100,netProxyBps:sign*100-26,maeBps:sign===1?-100:-200,mfeBps:sign===1?200:100});
 }
});
test('unfinished, missing, duplicate and invalid candles never enter matched cohort',()=>{
 const score=(bars,now=end)=>scoreMatchedHorizons({at,sign:1,bars,now}).state;
 assert.equal(score(rows,end-1),'PENDING');
 assert.equal(score(rows.slice(0,-1)),'MISSING');
 assert.equal(score(rows.filter((_,i)=>i!==6)),'MISSING');
 assert.equal(score([...rows,rows[6]]),'MISSING');
 assert.equal(score(rows.map((b,i)=>i===6?{...b,h:90}:b)),'MISSING');
 assert.equal(score([...rows,{...rows[0],t:end}]),'OBSERVED');
});
test('entry ignores prior decision and delay-bar prices; adverse path expands over time',()=>{
 const bars=rows.map((b,i)=>i===0?{...b,o:50,l:49}:i===1?{...b,o:80,l:79}:i===20?{...b,l:60}:b);
 // entry is the open of row 1, the minute after the decision. Row 0 is latency.
 const r=scoreMatchedHorizons({at,sign:1,bars,now:end});
 assert.equal(r.entryProxy,80);assert.equal(r.horizons[5].maeBps,-125);assert.equal(r.horizons[30].maeBps,-2500);
});
test('same complete sample at every horizon, causal snapshots and purged split',()=>{
 const bars=Array.from({length:1000},(_,i)=>({t:at+i*m,o:100,h:102,l:99,c:101}));
 let calls=0;
 const r=matchedPressureReplay(bars,prior=>{
  calls++;assert.equal(prior.length,10);
  return {candidates:{flow:1,accelerating:-1,responds:0,weakResponse:0,opposed:0}};
 });
 assert.equal(calls,r.anchors);assert.ok(r.completeAnchors>0);assert.ok(r.missing.PENDING>0);
 assert.equal(r.all.flow.LONG.n,r.completeAnchors);
 assert.equal(r.all.accelerating.SHORT.n,r.completeAnchors);
 for(const h of HORIZONS)assert.equal(r.all.flow.LONG.horizons[h].n,r.completeAnchors);
 assert.ok(r.training.flow.LONG.n+r.holdout.flow.LONG.n<r.all.flow.LONG.n);
 assert.equal(r.fundingIncluded,false);assert.equal(r.readyForPromotion,false);
});
