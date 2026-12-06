import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptiveMarketStructure} from '../desktop-overlays.mjs';
import {desktopCandles} from '../api/desktop-chart.mjs';
const m=60000,base=Date.UTC(2026,11,1);
const bars=values=>values.map((c,i)=>({time:base+i*m,open:c,high:c+.1,low:c-.1,close:c,volume:1}));
test('adaptive structure has warmup, frozen buffers, symmetric confirmed breaks and stable prefix events',()=>{
 for(const sign of [1,-1]){
 const rows=bars([...Array(20).fill(100),...([100,101,103,101,99,100,101,104,105,104,102,98,97,96,98,99,96,102,105,106,103,102,101,100].map(c=>100+sign*(c-100)))]);
 const full=adaptiveMarketStructure(rows,m);
 assert.ok(full.pivots.length>0);assert.ok(full.breaks.some(b=>b.direction===(sign===1?'LONG':'SHORT')));
 assert.ok(full.breaks.every(b=>b.levelConfirmedAt<b.confirmedAt&&(b.direction==='LONG'?b.price>b.threshold:b.price<b.threshold)));
 assert.ok(full.pivots.every(p=>p.confirmedAt===p.time+3*m&&p.breakBuffer===.25*p.atr));
 for(let i=1;i<=rows.length;i++){const p=adaptiveMarketStructure(rows.slice(0,i),m);assert.deepEqual(p.pivots,full.pivots.filter(x=>x.confirmedAt<=base+i*m));assert.deepEqual(p.breaks,full.breaks.filter(x=>x.confirmedAt<=base+i*m));}
 }
});
test('tiny oscillations relative to ATR do not become alternating swings',()=>{
 const rows=bars(Array.from({length:50},(_,i)=>100+Math.sin(i*Math.PI/3)*.02));
 // Wide overlapping candles keep the volatility scale large.
 rows.forEach(b=>{b.high=b.close+1;b.low=b.close-1});
 const r=adaptiveMarketStructure(rows,m);assert.ok(r.points.length<=1);
 assert.equal(r.notTrade,true);
});
test('actual taker split is preserved, missing and invalid fields stay unknown',()=>{
 const raw=Array.from({length:80},(_,i)=>[base+i*m,100,101,99,100,10,base+(i+1)*m-1,0,0,'6']);
 raw[75][9]='';raw[76][9]=11;raw[77][9]=null;raw[78][9]=0;
 const r=desktopCandles(raw,'1m',base+80*m+1000,true);
 for(const b of r.chart.filter(b=>[75,76,77].includes((b.time-base)/m)))assert.equal(b.takerBuyVolume,null);
 assert.equal(r.chart.at(-2).takerBuyVolume,0);assert.equal(r.chart.at(-2).takerSellVolume,10);
 assert.equal(r.chart.at(-1).takerBuyVolume,6);assert.equal(r.chart.at(-1).takerSellVolume,4);
 assert.equal(r.structure.adaptive.notTrade,true);
});
