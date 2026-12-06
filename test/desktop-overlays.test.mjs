import test from 'node:test';
import assert from 'node:assert/strict';
import {addDesktopEma,chartStructure} from '../desktop-overlays.mjs';
import {desktopCandles} from '../api/desktop-chart.mjs';
const m=60000,base=Date.UTC(2026,11,1);
const bars=values=>values.map((c,i)=>({time:base+i*m,open:c,high:c+.1,low:c-.1,close:c,volume:1}));
test('EMA200 is unavailable before its actual warmup, EMA9 follows recurrence',()=>{
 const rows=bars(Array.from({length:201},(_,i)=>100+i));
 addDesktopEma(rows);
 assert.equal(rows[198].ema200,null);
 assert.equal(rows[199].ema200,199.5);
 assert.ok(Math.abs(rows[200].ema200-(199.5+(300-199.5)*2/201))<1e-10);
 assert.equal(rows[7].ema9,null);assert.ok(Math.abs(rows[8].ema9-104)<1e-10);
 assert.ok(Math.abs(rows[9].ema9-105)<1e-10);
});
test('ZigZag is only confirmed two closed candles later',()=>{
 const rows=bars([100,101,103,101,100]);
 assert.equal(chartStructure(rows.slice(0,4),m).points.length,0);
 const p=chartStructure(rows,m).points[0];
 assert.equal(p.kind,'HIGH');assert.equal(p.time,base+2*m);assert.equal(p.confirmedAt,base+5*m);
 assert.equal(chartStructure(rows.map((b,i)=>i===2?{...b,low:90}:b),m).points.length,0);
});
test('compression represents price range only, not accumulation or a signal',()=>{
 const rows=bars(Array.from({length:40},(_,i)=>i<30?100+Math.sin(i)*3:100+Math.sin(i)*.1));
 rows.slice(0,30).forEach(b=>{b.high+=1;b.low-=1});
 const r=chartStructure(rows,m);
 assert.ok(r.range);assert.equal(r.notTrade,true);assert.equal(r.range.start,base+30*m);
});
test('extended route displays actual EMA200 history, keeps 75 candles and ignores forming candle',()=>{
 const raw=Array.from({length:501},(_,i)=>[base+i*m,100,101,99,100,10,base+(i+1)*m-1]);
 const r=desktopCandles(raw,'1m',base+500*m+1000,true);
 assert.equal(r.historyBars,500);assert.equal(r.chart.length,75);assert.equal(r.chart.at(-1).time,base+499*m);
 assert.equal(r.chart.at(-1).ema200,100);assert.equal(r.structure.notTrade,true);
 const short=desktopCandles(raw.slice(-126),'1m',base+500*m+1000,true);
 assert.equal(short.chart.at(-1).ema200,null);
});
