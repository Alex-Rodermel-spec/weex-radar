import test from 'node:test';
import assert from 'node:assert/strict';
import {marketWatch,rankWatches,overviewDue,freshWeexRow,radarCandidates} from '../desktop-watch.mjs';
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

test('auto scan is due every minute, including between 5m closes',()=>{
 const t=Date.UTC(2026,11,6,13,45,15);
 assert.equal(overviewDue(t,0),true);
 assert.equal(overviewDue(t+59999,t),false);
 for(let i=1;i<=5;i++)assert.equal(overviewDue(t+i*60000,t+(i-1)*60000),true);
 assert.equal(overviewDue(t,t+1),false);
 assert.equal(overviewDue(t,NaN),false);
});
test('successful HTTP scan is not evidence that its candles are fresh',()=>{
 assert.equal(freshWeexRow(row,now),true);
 assert.equal(freshWeexRow({...row,candleCloseTime:now-360001},now),false);
 assert.equal(freshWeexRow({...row,candleCloseTime:now+1},now),false);
 assert.equal(freshWeexRow({...row,exchange:'Bybit'},now),false);
});

test('RADAR strip excludes WATCH, fallback, stale and expired candidates',()=>{const r={...row,symbol:'ETHUSDT',direction:'SHORT',expiresAt:now+1000};assert.deepEqual(radarCandidates([row,r,{...r,symbol:'XRPUSDT',expiresAt:now},{...r,symbol:'SOLUSDT',exchange:'Bybit'},{...r,symbol:'ALGOUSDT',candleCloseTime:now-360001}],now).map(x=>x.symbol),['ETHUSDT']);assert.equal(radarCandidates([r],now+1000).length,0);});
