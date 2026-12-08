import test from 'node:test';
import assert from 'node:assert/strict';
import {forwardSnapshot,forwardOutcome} from '../lib/forward-sampled.mjs';
const M=60000,T=1800000000000;
const candle=(t,o=100,c=101)=>({t,o,c,h:Math.max(o,c)+1,l:Math.min(o,c)-1,v:10,b:5});
test('stale or incomplete windows cannot generate signals and entry is future',()=>{
 const r=forwardSnapshot([candle(T)],{},[],[],T+5*M);
 assert.equal(r.state,'NO_FRESH_WINDOW');
 assert.ok(r.entryAt>r.observedAt);
 assert.deepEqual(r.arms,{B:null,C:null,D:null,E:null});
});
test('outcomes use fixed entry and complete horizon, directional costs and missing paths',()=>{
 const a=Array.from({length:5},(_,i)=>candle(T+i*M,100,101));
 const r=forwardOutcome(a,T,T+5*M);
 assert.equal(r.entry,100);
 assert.ok(Math.abs(r.horizons[5].LONG.netBps-74)<1e-8);
 assert.ok(Math.abs(r.horizons[5].SHORT.netBps+126)<1e-8);
 assert.equal(r.horizons[15].state,'PENDING');
 assert.equal(forwardOutcome(a.filter((_,i)=>i!==2),T,T+5*M).horizons[5].state,'MISSING');
});
