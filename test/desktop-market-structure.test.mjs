import test from 'node:test';
import assert from 'node:assert/strict';
import {causalMarketStructure} from '../desktop-overlays.mjs';
const m=60000,base=Date.UTC(2026,11,1);
const bars=values=>values.map((c,i)=>({time:base+i*m,open:c,high:c+.1,low:c-.1,close:c,volume:1}));
test('level is unavailable until two subsequent candles close',()=>{
 const rows=bars([100,101,103,101,100]);
 assert.equal(causalMarketStructure(rows.slice(0,4),m).resistance,null);
 const p=causalMarketStructure(rows,m).resistance;
 assert.equal(p.time,base+2*m);assert.equal(p.confirmedAt,base+5*m);
});
test('closed crossing of previously confirmed level produces one event, opposite crossing changes bias',()=>{
 const rows=bars([100,101,103,101,99,100,101,104,105,104,102,98,97,96]);
 const s=causalMarketStructure(rows,m);
 assert.ok(s.breaks.some(b=>b.direction==='LONG'&&b.type==='BREAK'));
 assert.ok(s.breaks.some(b=>b.direction==='SHORT'&&b.type==='CHoCH'));
 assert.ok(s.breaks.every(b=>b.levelConfirmedAt<b.confirmedAt&&b.confirmedAt===b.time+m));
 assert.equal(s.notTrade,true);
});
test('prefix events and pivot confirmations never change with future candles',()=>{
 const rows=bars([100,101,103,101,99,100,101,104,105,104,102,98,97,96,98,99,96,102,105,106,103,102,101,100]);
 const full=causalMarketStructure(rows,m);
 for(let i=1;i<=rows.length;i++){
  const p=causalMarketStructure(rows.slice(0,i),m);
  assert.deepEqual(p.breaks,full.breaks.filter(b=>b.confirmedAt<=base+i*m));
  assert.deepEqual(p.pivots,full.pivots.filter(b=>b.confirmedAt<=base+i*m));
 }
 assert.ok(full.pivots.some(p=>['HH','HL','LH','LL'].includes(p.label)));
});
test('a wick through resistance alone is not a close break',()=>{
 const rows=bars([100,101,103,101,99,100,101,102]);
 rows[7].high=105;
 assert.equal(causalMarketStructure(rows,m).breaks.length,0);
});
