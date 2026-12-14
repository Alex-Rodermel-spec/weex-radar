import test from 'node:test';import assert from 'node:assert/strict';
import {prepareTuningAnchors,evaluateTuning,simulateZone,ZONES,BASE} from '../lib/fib-wfo-362.mjs';
const M=60000,t=1800000000000;
const bar=(t,o,h,l,c)=>({t,o,h,l,c,v:10,b:5});
const cfg={zone:BASE,right:2,adx:25,impulse:0,buffer:0,body:.35,wait:60,stopATR:.3,rr:2,hold:30,chase:15,ema:false,rsi:false};
test('364 configurable replay needs prior closed features; no warmup means no invented fill',()=>{
 const ctx={d:1,origin:90,extreme:110,atr:1},path=Array.from({length:240},(_,i)=>bar(t+i*M,108,109,107,108));path[5]=bar(t+5*M,104,104,101,102);path[9]=bar(t+9*M,105,108,104,108);
 const five=new Map([[t+5*M,bar(t+5*M,104,108,101,108)]]);
 assert.equal(simulateZone(ctx,ZONES[BASE],path,five,t,36,'CRYPTO','BTCUSDT',cfg,new Map()).state,'SKIP');
});
test('364 trial only uses selected chronological window, no invalid parameter acceptance',()=>{
 assert.equal(evaluateTuning([],'CRYPTO','IMPULSE_TREND',t,t+240*M,cfg).trades,0);
 assert.throws(()=>evaluateTuning([],'CRYPTO','IMPULSE_TREND',t,t+240*M,{...cfg,hold:999}),/INVALID_TUNING_CONFIG/);
 assert.equal(prepareTuningAnchors([],'CRYPTO','BTCUSDT',{start:t,end:t+240*M}).anchors.length,0);
});
