import test from 'node:test';
import assert from 'node:assert/strict';
import {binaryPhoneNotice} from '../lib/binary-phone-alert.mjs';
import {binaryForecastNotice} from '../lib/forecast-ntfy.mjs';
import {parseConfirmedNotification} from '../lib/signal-quality.mjs';
import {parsePublishedForecast} from '../lib/forecast-journal.mjs';
import {forecastTopic} from '../lib/ntfy-forecast-topic.mjs';
const now=Date.UTC(2026,10,28,19,0,30);
const safety={
 symbol:'BTCUSDT',exchange:'WEEX',direction:'LONG',level:'NORMAL',
 status:'ok',price:100,livePrice:100,stop:99,take:103,
 candleCloseTime:now-15_000,expiresAt:now+90_000,
 closedFiveMinuteMoveBps:4.3,
 advisor:{status:'REVIEW'},entryQuality:{ok:true},
 costReview:{mode:'SHADOW_COSTS',status:'PASS_ESTIMATE',netRR:1.95},
 indicators:{volumeRatio:1.5},
 shadowIndicators:{available:true,adx14:28,plusDI14:30,minusDI14:12,priceVsVwapPct:0.22},
 retest:{LONG:{status:'CONFIRMED',trendAligned:true}}
};
test('binary ENTER exactly reflects full strict phone gate, without extra silent red labels',()=>{
 const green=binaryPhoneNotice(safety,{now,deadline:'19:02:00'});
 assert.equal(green.decision,'ENTER');
 assert.match(green.title,/^🟢 ВХОДИ · BTCUSDT 🟩 ⬆️ LONG/);
 assert.ok(green.message.split('\n').length<=5);
 // A fresh breakout may be approved before a later separately closed retest;
 // also 15bps is not automatically over-extended for MAJOR_CRYPTO.
 for(const [index,canEnter] of [
  [0,{...safety,retest:{LONG:{status:'PENDING'}}}],
  [1,{...safety,closedFiveMinuteMoveBps:15}]
 ]){
  const approved=binaryPhoneNotice(canEnter,{now});
  assert.equal(approved.decision,'ENTER','valid fresh breakout '+index+' must not be falsely red');
 }
 const variants=[
  {...safety,retest:{LONG:{status:'FAILED'}}},
  {...safety,closedFiveMinuteMoveBps:40,retest:{LONG:{status:'PENDING'}}},
  {...safety,indicators:{volumeRatio:1.1}},
  {...safety,costReview:{...safety.costReview,status:'LOW_NET_RR'}},
  {...safety,advisor:{status:'WAIT'}},
  {...safety,shadowIndicators:{...safety.shadowIndicators,adx14:17}},
  {...safety,expiresAt:now+3000}
 ];
 for(const s of variants){
  const res=binaryPhoneNotice(s,{now});
  assert.equal(res.decision,'DO_NOT_ENTER');
  assert.match(res.title,/^🔴 НЕ ВХОДИ/);
 }
 const early=binaryPhoneNotice({...safety,watchType:'PRE_BREAK'}, {early:true,now});
 assert.equal(early.decision,'DO_NOT_ENTER');
 assert.equal(early.message,'🔴 НЕ ВХОДИ');
});
test('binary confirmed phone text remains parseable in original encrypted outcome journal',()=>{
 const green=binaryPhoneNotice(safety,{now,deadline:'19:02:00'});
 const message={event:'message',sequence_id:'a'.repeat(32),
  time:Math.floor(now/1000),title:green.title,
  message:green.message+'\n🕒 Свеча 19:00:15 · отправка 19:00:30 · задержка 15с'};
 const row=parseConfirmedNotification(message);
 assert.ok(row);
 assert.equal(row.symbol,'BTCUSDT');
 assert.equal(row.direction,'LONG');
 assert.equal(row.decisionAtAlert,'CHECK');
 assert.equal(row.stop,99);
 assert.equal(row.take,103);
 assert.equal(row.netRRAtAlert,1.95);
 assert.match(green.message,/⏰ До 19:02:00 · сверь цену в WEEX/);
 const red=binaryPhoneNotice({...safety,indicators:{volumeRatio:1.1}},{now,deadline:'19:02:00'});
 assert.equal(red.decision,'DO_NOT_ENTER');
 assert.match(red.message,/^🔴 НЕ ВХОДИ/);
 assert.doesNotMatch(red.message,/SL |TP |📍 Вход:|Чистый R\/R/);
 const parsed=parseConfirmedNotification({...message,title:red.title,message:red.message+'\n🕒 Свеча 19:00:15 · отправка 19:00:30 · задержка 15с'});
 assert.equal(parsed,null,'rejected phone notices are not recorded as executed or confirmed trade signals');
});
const env={NTFY_TOPIC:'wr-'+'e'.repeat(32)};
const forecast={
 available:true,mode:'STANDALONE_WEEX_FORECAST_1_5_10',
 symbol:'XAUUSDT',exchange:'WEEX',notTrade:true,ordersSent:0,signalPermission:false,
 combinedDirection:'SHORT_BIAS',alignment:'THREE_TIMEFRAME_ALIGNMENT',
 primaryContext:{structure:'LOWER_HIGHS_LOW'},
 timeframes:[1,5,10].map((minutes,i)=>({
  intervalMinutes:minutes,closedAt:now-30_000-i*60_000,
  direction:'SHORT_BIAS',price:3659.26,rsi14:42,relativeVolume:1.55,
  atr14:5,voteAgreement:3,bollinger20:{position:'LOWER_HALF'}
 })),
 forecastV5:{available:true,direction:'MIXED',closedAt1m:now-30_000}
};
test('forecast identifies direction without claiming an entry; old journal still records price and V5',()=>{
 const m=binaryForecastNotice(forecast);
 assert.match(m.title,/^🔮 ПРОГНОЗ · XAUUSDT 🟥 ⬇️ SHORT$/u);
 assert.match(m.message,/^Горизонт: 5М · вход не подтверждён/);
 assert.match(m.message,/Цена 1М: 3659\.26/);
 assert.ok(m.message.split('\n').length<=5);
 assert.doesNotMatch(m.message,/сложный прогноз|ВХОДИ LONG/);
 const topic=forecastTopic(env);
 const parsed=parsePublishedForecast({
  event:'message',topic,sequence_id:'b'.repeat(32),
  time:Math.floor(now/1000),title:m.title,message:m.message
 },topic,now);
 assert.ok(parsed,'journal handles minimal new title');
 assert.equal(parsed.symbol,'XAUUSDT');
 assert.equal(parsed.strength,'STANDARD');
 assert.equal(parsed.v5Direction,'MIXED');
 assert.equal(parsed.reference,3659.26);
 assert.equal(parsePublishedForecast({
  event:'message',topic,sequence_id:'c'.repeat(32),
  time:Math.floor(now/1000),
  title:'🔴 НЕ ВХОДИ · XAUUSDT 🟩 ⬆️ SHORT',message:m.message
 },topic,now),null,'mismatched arrow rejected');
});
