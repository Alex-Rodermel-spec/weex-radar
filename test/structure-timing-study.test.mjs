import test from 'node:test';
import assert from 'node:assert/strict';
import {scenarioPivots,nativeTrend,localStructureBreak,replayStructureTiming} from '../lib/video-scenario-study.mjs';
const M=60000,T=1800000000000;
const candle=(t,c,h=c+1,l=c-1)=>({t,o:c,h,l,c,v:10,b:5});
test('one-right pivot is available one bar earlier; no future leakage',()=>{
 const a=[10,11,15,12,11].map((c,i)=>candle(T+i*M,c));
 assert.equal(scenarioPivots(a,1,T+3*M,1).length,0);
 assert.equal(scenarioPivots(a,1,T+4*M,1)[0].confirmedAt,T+4*M);
 assert.equal(scenarioPivots(a,1,T+4*M,2).length,0);
 assert.equal(scenarioPivots(a,1,T+5*M,2)[0].confirmedAt,T+5*M);
});
test('native weekly context uses actual exchange alignment, excludes open candle and gaps',()=>{
 const d=10080*M,t=T+12345;
 const a=Array.from({length:5},(_,i)=>[t+i*d,100+i*10,112+i*10,99+i*10,110+i*10,1,t+(i+1)*d-1]);
 const at=t+4*d;
 assert.equal(nativeTrend(a,10080,at).direction,1);
 assert.equal(nativeTrend(a,10080,at).asOf,at);
 assert.equal(nativeTrend(a.filter((_,i)=>i!==2),10080,at),null);
 assert.equal(nativeTrend(a.slice(0,4),10080,at+d),null);
});
test('structure trigger cannot use a level confirmed by the crossing candle',()=>{
 const a=Array.from({length:15},(_,i)=>candle(T+i*M,100-i));
 assert.equal(localStructureBreak(a,1,T+15*M,1,1),null);
});
test('empty feeds are reported as absent and cannot generate results',()=>{
 const r=replayStructureTiming([],{},[],[]);
 assert.equal(r.diagnostics.eligibleWindows,0);assert.equal(r.contextCounts.bothKnown,0);
 assert.equal(r.readyForPromotion,false);
 assert.equal(r.groups['60_FIB'].all.models.CHOCH_1_5.entered,0);
});
