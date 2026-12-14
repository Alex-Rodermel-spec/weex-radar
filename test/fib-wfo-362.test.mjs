import test from 'node:test';import assert from 'node:assert/strict';
import {adx14,simulateZone,score,walkForward,ZONES,BASE} from '../lib/fib-wfo-362.mjs';
const M=60000,D=86400000,t=1800000000000;
const bar=(t,o,h,l,c)=>({t,o,h,l,c,v:10,b:5});
test('362 ADX uses supplied closed bars only; short history unavailable',()=>{
 assert.equal(adx14([]),null);const a=Array.from({length:30},(_,i)=>bar(t+i*M,100+i,102+i,99+i,101+i));assert.equal(adx14(a),100);
});
test('362 waits for a complete price path; origin breach invalidates before entry',()=>{
 const ctx={d:1,origin:90,extreme:110},path=Array.from({length:240},(_,i)=>bar(t+i*M,108,109,107,108));assert.equal(simulateZone(ctx,ZONES[BASE],path.slice(1),new Map(),t,36,'CRYPTO','BTCUSDT'),null);
 path[3]=bar(t+3*M,108,109,89,90);assert.equal(simulateZone(ctx,ZONES[BASE],path,new Map(),t,36,'CRYPTO','BTCUSDT').reason,'ORIGIN_BROKEN');
});
test('362 no fill on touch alone; candidate needs a future open and closed confirmation',()=>{
 const ctx={d:1,origin:90,extreme:110},path=Array.from({length:240},(_,i)=>bar(t+i*M,108,109,107,108));path[2]=bar(t+2*M,108,109,99,102);
 assert.equal(simulateZone(ctx,ZONES[BASE],path,new Map(),t,36,'CRYPTO','BTCUSDT').reason,'NO_CONFIRMED_RETEST');
});
test('362 missing results are not wins and equity history shortage is explicit',()=>{
 assert.equal(score([{arms:[null]}],0).known,0);assert.equal(walkForward([],'EQUITY','CALM_TREND',0,60*D).state,'INSUFFICIENT_HISTORY');
 const r=walkForward([],'CRYPTO','CALM_TREND',0,60*D);assert.ok(r.folds.length>0);assert.ok(r.folds.every(f=>f.choice===null&&!f.accepted));
});

test('362 confirmed close, delayed open and conservative stop-first execution',()=>{
 const ctx={d:1,origin:90,extreme:110},path=Array.from({length:240},(_,i)=>bar(t+i*M,108,109,107,108));
 // Base zone 97.64--102.36. Touch starts in the first minute of the confirming bar.
 path[5]=bar(t+5*M,104,104,101,102);
 path[6]=bar(t+6*M,102,103,101,103);
 path[7]=bar(t+7*M,103,104,102,104);
 path[8]=bar(t+8*M,104,105,103,105);
 path[9]=bar(t+9*M,105,108,104,108);
 const five=new Map([[t+5*M,bar(t+5*M,104,108,101,108)]]);
 // Entry must be at 11, not 9 or 10; both stop and target touched in that bar.
 path[11]=bar(t+11*M,108,130,95,108);
 const v=simulateZone(ctx,ZONES[BASE],path,five,t,36,'CRYPTO','BTCUSDT');
 assert.equal(v.state,'MEASURED');assert.equal(v.entryAt,t+11*M);assert.equal(v.reason,'STOP');assert.ok(v.net<0);
});
