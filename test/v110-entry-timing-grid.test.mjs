import test from 'node:test';
import assert from 'node:assert/strict';
import {captureTimingGrid,captureFollowerTiming,timingReturn,summarizeTimingGrid} from '../lib/v110-entry-timing-grid.mjs';
const MIN=60000,t=Date.UTC(2026,11,4,5),now=t+60*MIN;
const r={symbol:'XRPUSDT',direction:'SHORT',sentAt:t,entryTimingGrid:[30,57,28,40,50,60]};
test('delayed return uses changed short reference, not subtraction alone',()=>{
 assert.ok(Math.abs(timingReturn(r,5,5)-27/.997)<1e-10);
 assert.ok(Math.abs(timingReturn(r,10,15)-(-7/.9943))<1e-10);
 assert.equal(timingReturn(r,0,15),28);
 assert.equal(timingReturn({...r,direction:'LONG'},5,5),27/1.003);
});
test('complete future path only; missing and duplicate close never fabricate a result',()=>{
 const first=t+MIN,bars=Array.from({length:30},(_,i)=>({time:first+i*MIN,closeTime:first+(i+1)*MIN,close:100-(i+1)/100}));
 const receipt={frozenAt:t,direction:'SHORT',referencePrice:100};
 assert.deepEqual(captureFollowerTiming(receipt,bars,now),[5,10,15,20,25,30]);
 assert.equal(captureFollowerTiming(receipt,bars.slice(0,29),now),null);
 assert.equal(captureFollowerTiming(receipt,[...bars,bars[5]],now),null);
 assert.equal(captureFollowerTiming(receipt,bars,t+30*MIN),null);
 assert.equal(captureTimingGrid(Array(30).fill(null)),null);
});
test('same matched samples across delays, legacy partial cohorts separate and missing not a loss',()=>{
 const legacy={symbol:'ZECUSDT',direction:'LONG',sentAt:t,windows:{5:{status:'OBSERVED',moveBps:10},10:{status:'OBSERVED',moveBps:20},15:{status:'OBSERVED',moveBps:30},20:{status:'OBSERVED',moveBps:40},30:{status:'OBSERVED',moveBps:50}}};
 const d=summarizeTimingGrid({forecastRows:[r,legacy,{...r,sentAt:t+MIN}]},now).forecast.all;
 assert.equal(d.anchors,2);
 assert.equal(d.full5mHold.n,2);
 assert.equal(d.full15mHold.n,1);
 assert.equal(d.full15mHold.missing,1);
 assert.equal(d.legacy15mHold.n,2);
 assert.ok(Object.values(d.full15mHold.byDelay).every(x=>x.n===1));
 assert.equal(d.full15mHold.byDelay[0].meanAfterCostBps,6);
});
