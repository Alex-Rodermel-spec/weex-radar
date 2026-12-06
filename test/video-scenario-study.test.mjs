import test from 'node:test';
import assert from 'node:assert/strict';
import {scenarioAggregate,scenarioPivots,freezeScenario,doubleBreak,replayScenario} from '../lib/video-scenario-study.mjs';
const M=60000,t=1800000000000;
const mk=(prices,step)=>prices.map((x,i)=>({t:t+i*step*M,o:x+.2,c:x+.5,h:x+1,l:x,v:100,b:60}));
test('UTC aggregation cannot see forming or missing bars',()=>{
 const a=mk([100,101,102,103,104,105],1);assert.equal(scenarioAggregate(a,1,3,t+5*M).length,1);assert.equal(scenarioAggregate(a.filter((_,i)=>i!==1),1,3,t+6*M).length,1);
});
test('confirmed double bottom only after second pivot confirmed and neckline crossed',()=>{
 const a=mk([100,99,98,99,100,99,98.05,99,100,102],3),end=t+30*M;
 assert.equal(scenarioPivots(a,3,t+24*M).filter(x=>x.kind==='L').length,1);
 assert.equal(doubleBreak(a,3,t+27*M,t+3*M,1),null);
 const hit=doubleBreak(a,3,end,t+3*M,1);assert.ok(hit);assert.equal(hit.neck,101);assert.equal(hit.confirmedAt,t+27*M);
 const mirror=a.map(b=>({...b,o:200-b.o,c:200-b.c,h:200-b.l,l:200-b.h,b:100-b.b}));
 assert.ok(doubleBreak(mirror,3,end,t+3*M,-1));
});
test('no trend or incomplete history produces no fabricated trades',()=>{
 assert.equal(freezeScenario(mk(Array(20).fill(100),240),t+20*240*M),null);
 assert.equal(replayScenario(mk(Array(120).fill(100),1),[]).all.anchors,0);
});
