import test from 'node:test';
import assert from 'node:assert/strict';
import {captureStrongClosePath,normalizeStrongClosePath,mergeStrongClosePath,summarizeStrongClosePaths} from '../lib/v110-strong-close-path.mjs';
const now=Date.UTC(2026,11,1),MIN=60000;
test('legacy unknown and incomplete paths never become false misses',()=>{
 const rows=[
  {id:'a',sentAt:now-40*MIN,symbol:'ZECUSDT',direction:'LONG',strongClosePath:{n:30,f50:7,f100:null,a50:3}},
  {id:'b',sentAt:now-40*MIN,symbol:'ZECUSDT',direction:'SHORT'},
  {id:'c',sentAt:now-40*MIN,symbol:'ZECUSDT',direction:'LONG',strongClosePath:{n:8,f50:null,f100:null,a50:null}},
  {id:'d',sentAt:now-2*MIN,symbol:'ZECUSDT',direction:'LONG'}
 ];
 const d=summarizeStrongClosePaths(rows,now);
 assert.equal(d.all[5].observed,2);
 assert.equal(d.all[5].reached50bps,0);
 assert.equal(d.all[10].observed,1);
 assert.equal(d.all[10].unknown,2);
 assert.equal(d.all[10].pending,1);
 assert.equal(d.all[10].reached50bps,1);
 assert.equal(d.all[10].adverseFirst,1);
 assert.equal(d.all[10].first50bpsByMinute[6],1);
 assert.equal(d.all[10].reached50Pct,null);
 assert.equal(d.bySymbol.ZECUSDT.byDirection.SHORT[10].unknown,1);
});
test('never rewrite a frozen first crossing or accept logically impossible paths',()=>{
 const a=captureStrongClosePath([0,60,0,null,150]);
 assert.deepEqual(a,{n:3,f50:2,f100:null,a50:null});
 assert.deepEqual(mergeStrongClosePath(a,{n:30,f50:1,f100:9,a50:null}),a);
 assert.deepEqual(mergeStrongClosePath(a,{n:30,f50:2,f100:9,a50:4}),{n:30,f50:2,f100:9,a50:4});
 assert.equal(normalizeStrongClosePath({n:4,f50:4,f100:1,a50:null}),null);
 assert.equal(normalizeStrongClosePath({n:4,f50:null,f100:null,a50:5}),null);
});
