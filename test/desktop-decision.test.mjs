import test from 'node:test';
import assert from 'node:assert/strict';
import {decisionView} from '../desktop-decision.mjs';
const now=Date.UTC(2026,11,6,14,40,30),symbol='ETHUSDT';
const radar={symbol,status:'ok',exchange:'WEEX',direction:'LONG',candleCloseTime:now-30000,expiresAt:now+150000,price:100,stop:99,take:102,livePrice:100.1,indicators:{trend15:'UP',rsi:60},shadowIndicators:{available:true,plusDI14:24,minusDI14:10,priceVsVwapPct:.4}};
const base={symbol,now,overviewAt:now-5000,radar};
test('real candidate preserves reference prices and calculates reward/risk, never authorizes trade',()=>{
 const v=decisionView(base);
 assert.equal(v.state,'RADAR_CHECK');assert.equal(v.entry,100);assert.equal(v.take,102);assert.equal(v.stop,99);assert.equal(v.rr,2);assert.equal(v.quote,100.1);assert.equal(v.deadline,radar.expiresAt);assert.equal(v.tradeReady,false);
 const short=decisionView({...base,radar:{...radar,direction:'SHORT',stop:101,take:98}});
 assert.equal(short.rr,2);assert.equal(short.direction,'SHORT');
});
test('stale or malformed levels, wrong symbol and fallback never present active levels',()=>{
 for(const patch of [{now:now+150000,overviewAt:now+149000},{overviewAt:now-90001},{symbol:'BTCUSDT'},{radar:{...radar,stop:101}},{radar:{...radar,exchange:'Bybit'}},{radar:{...radar,livePrice:null}},{radar:{...radar,expiresAt:now+300000}}]){
  const v=decisionView({...base,...patch});assert.notEqual(v.state,'RADAR_CHECK');assert.equal(v.entry,null);assert.equal(v.stop,null);assert.equal(v.take,null);assert.equal(v.deadline,null);assert.equal(v.tradeReady,false);
 }
});
test('early warning uses source expiry, not a fictional time to entry',()=>{
 const early={symbol,level:'EARLY_WATCH',direction:'SHORT',watchType:'PRE_BREAK',candleCloseTime:now-10000,expiresAt:now+50000};
 const v=decisionView({symbol,now,early});
 assert.equal(v.state,'EARLY_WATCH');assert.equal(v.deadline,early.expiresAt);assert.equal(v.entry,null);assert.equal(v.tradeReady,false);
 assert.equal(decisionView({symbol,now:early.expiresAt,early}).state,'NO_ENTRY');
 assert.equal(decisionView({symbol:'BTCUSDT',now,early}).state,'NO_ENTRY');
});
test('opposing context visible; never convert agreement into entry',()=>{
 const v=decisionView({...base,early:{symbol,level:'EARLY_WATCH',direction:'SHORT',candleCloseTime:now-10000,expiresAt:now+50000},forecast:{symbol,at:now,side:'LONG',score:80},pressure:{symbol,at:now,buy5:45},structure:{symbol,at:now,maxAge:92000,direction:'SHORT',interval:'1m'}});
 assert.match(v.reason,/против RADAR/);assert.match(v.context.forecast,/80/);assert.match(v.context.pressure,/55.0/);assert.match(v.context.structure,/SHORT/);assert.equal(v.tradeReady,false);
});
