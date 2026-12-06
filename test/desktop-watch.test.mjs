import test from 'node:test';
import assert from 'node:assert/strict';
import {marketWatch,rankWatches,overviewDue,freshWeexRow} from '../desktop-watch.mjs';
const now=1796554800000;
const row={symbol:'BTCUSDT',status:'ok',exchange:'WEEX',candleCloseTime:now-60000,direction:null,indicators:{trend15:'UP',rsi:60},shadowIndicators:{available:true,plusDI14:24,minusDI14:10,priceVsVwapPct:.4}};
test('four-vote context is a watch, not a confirmed signal',()=>{
 assert.deepEqual(marketWatch(row,now),{label:'LONG WATCH',side:'LONG',rank:4,kind:'WATCH'});
 const short={...row,indicators:{trend15:'DOWN',rsi:40},shadowIndicators:{available:true,plusDI14:10,minusDI14:24,priceVsVwapPct:-.4}};
 assert.equal(marketWatch(short,now).label,'SHORT WATCH');
 const mixed={...row,indicators:{trend15:'DOWN',rsi:40}};
 assert.equal(marketWatch(mixed,now).kind,'NEUTRAL');
});
test('RADAR status is independent of technical watches and expires',()=>{
 const r={...row,direction:'SHORT',expiresAt:now+1000};
 assert.equal(marketWatch(r,now).label,'RADAR? SHORT');
 assert.equal(marketWatch(r,now+1000).label,'LONG WATCH');
});
test('unknown, stale, future and fallback never rank as watches',()=>{
 for(const r of [null,{...row,exchange:'Bybit'},{...row,status:'error'},{...row,candleCloseTime:now-360001},{...row,candleCloseTime:now+1},{...row,indicators:{trend15:'UP',rsi:NaN}},{...row,shadowIndicators:{available:false}}])
  assert.equal(marketWatch(r,now).kind,'UNAVAILABLE');
});
test('ranking excludes active RADAR, neutral and stale, preserves observed vote count',()=>{
 const three={...row,symbol:'ETHUSDT',indicators:{trend15:'UP',rsi:50}};
 const rows=[three,{...row,symbol:'SOLUSDT'},row,{...row,symbol:'XRPUSDT',direction:'LONG',expiresAt:now+1000},{...row,symbol:'DOGEUSDT',candleCloseTime:now-600000}];
 assert.deepEqual(rankWatches(rows,now).map(x=>[x.symbol,x.rank]),[['SOLUSDT',4],['BTCUSDT',4],['ETHUSDT',3]]);
 assert.equal(rankWatches(rows,now,1).length,2);
});

test('auto scan follows 5m close plus settling delay, not arbitrary 3m cycle',()=>{
 const t=Date.UTC(2026,11,6,13,45);
 const last=t-38000;
 assert.equal(overviewDue(t+14999,last),false);
 assert.equal(overviewDue(t+15000,last),false); // 60s manual/auto rate floor
 assert.equal(overviewDue(t+22000,last),true);
 assert.equal(overviewDue(t+299999,t+22000),false);
 assert.equal(overviewDue(t+315000,t+22000),true);
 assert.equal(overviewDue(t+15000,t-180000),true);
});
test('successful HTTP scan is not evidence that its candles are fresh',()=>{
 assert.equal(freshWeexRow(row,now),true);
 assert.equal(freshWeexRow({...row,candleCloseTime:now-360001},now),false);
 assert.equal(freshWeexRow({...row,candleCloseTime:now+1},now),false);
 assert.equal(freshWeexRow({...row,exchange:'Bybit'},now),false);
});
