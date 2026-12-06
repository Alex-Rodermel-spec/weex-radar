import test from 'node:test';
import assert from 'node:assert/strict';
import {HORIZONS,scoreMatchedHorizons,matchedPressureReplay,priorHourDirection} from '../lib/matched-horizon-study.mjs';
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

test('fixed stop exits permanently before later recovery for both directions',()=>{
 for(const sign of [1,-1]){
  const bars=rows.map((b,i)=>({t:b.t,o:100,h:100.2,l:99.8,c:100}));
  bars[8]=sign===1?{...bars[8],l:99.4}:{...bars[8],h:100.6};
  bars[30]=sign===1?{...bars[30],h:102,c:102}:{...bars[30],l:98,c:98};
  const r=scoreMatchedHorizons({at,sign,bars,now:end});
  assert.equal(r.fixedStopHorizons[5].reason,'HORIZON');
  assert.equal(r.fixedStopHorizons[10].reason,'STOP_TOUCH');
  assert.equal(r.fixedStopHorizons[10].exitMinute,8);
  assert.equal(r.fixedStopHorizons[10].netProxyBps,-76);
  assert.deepEqual(r.fixedStopHorizons[240],r.fixedStopHorizons[10]);
  assert.equal(r.fixedStopHorizons[30].netProxyBps,-76);
  assert.equal(r.horizons[30].netProxyBps,174);
 }
});
test('gap through stop uses worse open rather than optimistic stop fill',()=>{
 for(const sign of [1,-1]){
  const bars=rows.map(b=>({t:b.t,o:100,h:100.2,l:99.8,c:100}));
  bars[3]=sign===1?{...bars[3],o:99,l:98.8}:{...bars[3],o:101,h:101.2};
  const r=scoreMatchedHorizons({at,sign,bars,now:end});
  assert.equal(r.fixedStopHorizons[5].reason,'STOP_OPEN');
  assert.equal(r.fixedStopHorizons[5].exitMinute,3);
  assert.equal(r.fixedStopHorizons[5].netProxyBps,-126);
  assert.deepEqual(r.fixedStopHorizons[240],r.fixedStopHorizons[5]);
 }
});
test('fixed stop aggregate shares the complete cohort and reports stopped outcomes',()=>{
 const bars=Array.from({length:1000},(_,i)=>({t:at+i*m,o:100,h:102,l:99,c:101}));
 const r=matchedPressureReplay(bars,()=>({candidates:{flow:1}}));
 for(const h of HORIZONS){
  const v=r.all.flow.LONG.horizons[h].fixedStop;
  assert.equal(v.n,r.completeAnchors);
  assert.equal(v.stopped,v.n);
  assert.equal(v.meanNetProxyBps,-76);
  assert.equal(v.positive,0);
 }
 assert.equal(r.fixedStopBps,50);
});

test('prior-hour context uses only 61 contiguous completed candles',()=>{
 const bars=Array.from({length:61},(_,i)=>({t:at-(61-i)*m,o:100,h:102,l:98,c:100+i/100}));
 assert.equal(priorHourDirection(bars,at),1);
 assert.equal(priorHourDirection(bars.map((b,i)=>({...b,c:100-i/100})),at),-1);
 assert.equal(priorHourDirection(bars.map(b=>({...b,c:100})),at),0);
 assert.equal(priorHourDirection(bars.slice(1),at),null);
 assert.equal(priorHourDirection(bars,at+m),null);
 assert.equal(priorHourDirection(bars.map((b,i)=>i===30?{...b,t:b.t+m}:b),at),null);
});
test('trend context partitions known flow without dropping unknown or choosing a winner',()=>{
 const bars=Array.from({length:1000},(_,i)=>({t:at+i*m,o:100,h:102,l:98,c:100+i/1000}));
 const r=matchedPressureReplay(bars,prior=>({candidates:{flow:Math.floor(prior.at(-1).t/(20*m))%2?1:-1}}));
 for(const key of ['all','training','holdout']){
  const a=r.trendContext[key];
  assert.equal(a.baseline.n,a.aligned.n+a.opposed.n+a.neutral.n);
  assert.equal(a.baseline.n+a.unknown.n,r[key].flow.LONG.n+r[key].flow.SHORT.n);
  assert.equal(a.aligned.short,0);assert.equal(a.opposed.long,0);
  assert.equal(a.neutral.n,0);
 }
 assert.ok(r.trendContext.all.aligned.n>0);
 assert.ok(r.trendContext.all.opposed.n>0);
 assert.ok(r.trendContext.all.unknown.n>0);
 assert.equal(r.readyForPromotion,false);
});
