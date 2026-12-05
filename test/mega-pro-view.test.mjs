import test from 'node:test';
import assert from 'node:assert/strict';
import {scoreFrame,makeProView,appendHistory} from '../mega-pro-view.mjs';
const now=1796504400000;
const frame=(intervalMinutes,price=100)=>({intervalMinutes,closedAt:now-60000,price,ema20:99,ema50:98,atr14:1,rsi14:70});
const payload=()=>({available:true,exchange:'WEEX',symbol:'ETHUSDT',notTrade:true,timeframes:[frame(1),frame(5),frame(10)]});
test('bounded technical scores, reject missing data and stale candles',()=>{
 assert.equal(scoreFrame(frame(1)),100);
 assert.equal(scoreFrame({...frame(1),atr14:0}),null);
 const v=makeProView(payload(),'ETHUSDT',now);
 assert.equal(v.score,100);assert.equal(v.side,'LONG');assert.equal(v.agree,3);
 assert.equal(v.entry,99.7);assert.equal(v.notTrade,true);assert.equal(v.readyForPromotion,false);
 assert.equal(makeProView(payload(),'BTCUSDT',now),null);
 assert.equal(makeProView(payload(),'ETHUSDT',now+120000),null);
 const bad=payload();bad.timeframes[1].intervalMinutes=15;assert.equal(makeProView(bad,'ETHUSDT',now),null);
});
test('short, mixed and history deduplication',()=>{
 const d=payload();d.timeframes=d.timeframes.map(f=>({...f,ema20:101,ema50:102,rsi14:30}));
 const v=makeProView(d,'ETHUSDT',now);assert.equal(v.side,'SHORT');assert.ok(v.entry>v.price);
 d.timeframes=d.timeframes.map(f=>({...f,ema20:100,ema50:100,rsi14:50}));
 const neutral=makeProView(d,'ETHUSDT',now);assert.equal(neutral.entry,null);
 const h=appendHistory([{at:v.at-60000,score:-20},{at:v.at,score:99}],v);
 assert.equal(h.length,2);assert.equal(h[1].score,-100);
 assert.equal(appendHistory(h,v).length,2);
});
