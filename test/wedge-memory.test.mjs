import test from 'node:test';
import assert from 'node:assert/strict';
import {wedgeSnapshot,stepWedgeMemory} from '../lib/wedge-memory.mjs';
const M=60000,t=1800000000000;
const bars=Array.from({length:220},(_,i)=>({t:t+i*M,o:100,h:101,l:99,c:100,v:100,b:50}));
test('missing history and flat candles do not invent wedges or pressure',()=>{
 assert.equal(wedgeSnapshot([],3*M).state,'UNAVAILABLE');
 const a=stepWedgeMemory(null,{symbol:'BTCUSDT',at:t+220*M,live:{time:t+220*M},closedBars:bars},t+220*M+1000);
 assert.equal(a.frames[3].state,'NO_PATTERN');assert.equal(a.frames[15].state,'UNAVAILABLE');assert.equal(a.pending.length,0);assert.equal(a.ordersSent,0);
});
test('frozen event is evaluated on future complete bars only with fixed costs',()=>{
 const p={id:'a',symbol:'BTCUSDT',minutes:3,kind:'FALLING_WEDGE',d:1,entryAt:t,choch:true,pressure:true,scenarioAligned:false,news:'UNAVAILABLE'};
 const r=stepWedgeMemory({pending:[p]},{symbol:'BTCUSDT',at:t+30*M,live:{time:t+30*M},closedBars:bars.slice(0,30)},t+30*M+1000);
 assert.equal(r.outcomes[0].netBps[30],-26);assert.equal(r.pending.length,0);
 const q=stepWedgeMemory({pending:[p]},{symbol:'BTCUSDT',at:t+30*M,live:{time:t+30*M},closedBars:bars.slice(1,30)},t+30*M+1000);
 assert.equal(q.outcomes[0].status,'MISSING_PATH');
});
