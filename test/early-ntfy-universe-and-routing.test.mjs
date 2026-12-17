import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {forecastTopic} from '../lib/forecast-ntfy.mjs';
import {internalRadarEarlyTopic} from '../lib/owner-entry-only.mjs';
import {ntfySend,publishNtfy} from '../lib/ntfy-alerts.mjs';
import {verifyTimerToken} from '../lib/scenario-timer.mjs';
import {parseEarlyNotification} from '../lib/early-study.mjs';
import {formatPhoneAlert} from '../lib/alert-presentation.mjs';
import {_test as safety} from '../api/signals.mjs';
import {
 forecastNotificationAllowed,
 PRIMARY_FORECAST_NOTIFICATION_SYMBOLS,
 RESEARCH_ONLY_FORECAST_NOTIFICATION_SYMBOLS
} from '../lib/forecast-notification-universe.mjs';

const now=()=>Date.now();
const candidate=(symbol,side='SHORT')=>({
 symbol,exchange:'WEEX',direction:side,level:'EARLY_WATCH',
 watchType:'PRE_BREAK',
 forecast:{mode:'PRE_BREAK_SCENARIO',direction:side,triggerPrice:99,
  invalidationPrice:101},
 livePrice:100,closePrice:100,
 candleCloseTime:now()-12000,expiresAt:now()+45000
});
async function captured(envValue,fn){
 const original=process.env.NTFY_TOPIC,previousFetch=globalThis.fetch,
  posts=[],reads=[];
 process.env.NTFY_TOPIC=envValue;
 globalThis.fetch=async(url,options={})=>{
  if(options.method!=='POST'){
   reads.push(url);
   return {ok:true,status:200,text:async()=>''};
  }
  const message=JSON.parse(options.body);
  posts.push(message);
  return {ok:true,status:200};
 };
 try{return await fn({posts,reads});}
 finally{
  globalThis.fetch=previousFetch;
  if(original===undefined)delete process.env.NTFY_TOPIC;
  else process.env.NTFY_TOPIC=original;
 }
}
test('30 markets unchanged; crypto16 + metals3 may notify, FX4 + equities7 cannot',()=>{
 assert.equal(safety.FORECAST_SYMBOLS.length,30);
 assert.equal(PRIMARY_FORECAST_NOTIFICATION_SYMBOLS.length,19);
 assert.equal(RESEARCH_ONLY_FORECAST_NOTIFICATION_SYMBOLS.length,11);
 for(const s of ['AMDUSDT','MSFTUSDT','EURUSDT','JPYUSDT','GOOGLUSDT'])
  assert.equal(forecastNotificationAllowed(s),false);
 for(const s of ['BTCUSDT','XRPUSDT','1000SHIBUSDT','XAUUSDT','XAGUSDT'])
  assert.equal(forecastNotificationAllowed(s),true);
});
test('PRE_BREAK 1m warning from 30 scan returns to ORIGINAL Radar ntfy for eligible crypto/metals only',async()=>{
 const primary='wr-'+('a'.repeat(32));
 await captured(primary,async({posts,reads})=>{
  const signals=['AMDUSDT','MSFTUSDT','EURUSDT','BTCUSDT','XAUUSDT']
   .map(s=>candidate(s));
  const r=await ntfySend('early',signals);
  assert.equal(r.delivered,2);
  assert.equal(r.failed,0);
  assert.equal(posts.length,2);
  assert.deepEqual(posts.map(p=>p.title.match(/(?:BTCUSDT|XAUUSDT)/)?.[0]),['BTCUSDT','XAUUSDT']);
  assert.ok(posts.every(p=>p.topic===primary));
  assert.ok(posts.every(p=>p.topic!==forecastTopic({NTFY_TOPIC:primary})));
  assert.ok(reads.every(url=>url.includes(primary)));
  assert.ok(posts.every(p=>p.message.includes('только после подтверждения 5М')&&p.message.includes('Подтверждение:')&&p.message.includes('Отмена сценария:')));
  assert.ok(posts.every(p=>!p.message.includes('WEEX\\nWEEX')));
  for(const p of posts){
   assert.equal(p.actions.length,1);
   assert.deepEqual(p.actions[0],{action:'view',label:'Открыть таймер',url:p.click,clear:false});
   assert.match(p.click,/^https:\/\/weex-radar\.vercel\.app\/scenario-timer\.html#/);
   assert.ok(!p.click.includes(primary));
   const d=verifyTimerToken(p.click.split('#')[1],Date.now(),{NTFY_TOPIC:primary});
   assert.ok(d);assert.equal(d.id,p.sequence_id);assert.ok(p.title.includes(d.symbol));
   const parsed=parseEarlyNotification({...p,event:'message',time:Math.floor(d.sent/1000)});
   assert.equal(parsed.symbol,d.symbol);assert.equal(parsed.invalidationPrice,d.invalidation);
   assert.equal(parsed.entry,100);
   assert.doesNotMatch(p.message,/Радар проверяет сам|Возможное ПАДЕНИЕ|Следующая проверка 5М/);
   assert.match(p.message,/Последняя проверка 5М:/);
  }
 });
});
test('all 13 excluded FX/equities still make ZERO Radar early notifications',async()=>{
 const primary='wr-'+('b'.repeat(32));
 await captured(primary,async({posts})=>{
  const r=await ntfySend('early',RESEARCH_ONLY_FORECAST_NOTIFICATION_SYMBOLS.map(s=>candidate(s)));
  assert.equal(r.delivered,0);
  assert.equal(posts.length,0);
 });
});
test('confirmed 5m alert continues to use original WEEX Radar topic',async()=>{
 const primary='wr-'+('c'.repeat(32));
 await captured(primary,async({posts,reads})=>{
  const r=await ntfySend('confirmed',[{
   symbol:'BTCUSDT',exchange:'WEEX',direction:'LONG',level:'STRONG',
   livePrice:100,stop:97,take:105,status:'ok',entryQuality:{ok:true},
   advisor:{status:'REVIEW'},costReview:{mode:'SHADOW_COSTS',status:'PASS_ESTIMATE',netRR:1.8},
   indicators:{volumeRatio:1.5},closedFiveMinuteMoveBps:10,
   shadowIndicators:{available:true,adx14:30,plusDI14:32,minusDI14:10,priceVsVwapPct:0.2},
   candleCloseTime:now()-12000,expiresAt:now()+60000
  }]);
  assert.equal(r.delivered,1);
  assert.equal(posts.length,1);
  assert.equal(posts[0].topic,primary);
  assert.match(posts[0].title,/^🟢 ВХОДИ/);
  assert.equal(posts[0].actions,undefined);
  const rejected=await ntfySend('confirmed',[{
   symbol:'BTCUSDT',exchange:'WEEX',direction:'LONG',level:'STRONG',
   livePrice:100,stop:97,take:105,candleCloseTime:now()-12000,expiresAt:now()+60000
  }]);
  assert.equal(rejected.delivered,0);
  assert.equal(rejected.finalRejected,1);
  assert.equal(posts.length,1,'rejected signal must never appear on phone');
  assert.ok(reads.every(x=>x.includes(primary)));
 });
});
test('missing primary topic cannot leak early messages to Blob/Forecast',async()=>{
 const old=process.env.NTFY_TOPIC;
 const fetch0=globalThis.fetch;let calls=0;
 delete process.env.NTFY_TOPIC;
 globalThis.fetch=async()=>{calls++;throw Error('must not contact ntfy')};
 try{
  const r=await ntfySend('early',[candidate('BTCUSDT')]);
  assert.equal(r.enabled,false);
  assert.equal(r.delivered,0);
  assert.equal(calls,0);
 }finally{
  globalThis.fetch=fetch0;
  if(old!==undefined)process.env.NTFY_TOPIC=old;
 }
});
test('early PRE_BREAK routes internally in production; confirmed 5m remains on owner Radar',()=>{
 const early=readFileSync(new URL('../lib/early-push.mjs',import.meta.url),'utf8');
 const main=readFileSync(new URL('../api/push-dispatch.mjs',import.meta.url),'utf8');
 const topic=readFileSync(new URL('../lib/ntfy-forecast-topic.mjs',import.meta.url),'utf8');
 const ntfy=readFileSync(new URL('../lib/ntfy-alerts.mjs',import.meta.url),'utf8');
 assert.match(early,/scanEarlyMarkets\(undefined,undefined,metrics\)/);
 assert.match(early,/deliverableForecasts=forecasts\.filter\(x=>forecastNotificationAllowed\(x\.symbol\)\)/);
 assert.match(early,/ntfySend\('early',coordinated\.slice\(0,2\)\)/);
 assert.match(ntfy,/sendEnvironmentNtfy\('early',selected,internalRadarEarlyTopic\(\)\)/);
 assert.doesNotMatch(ntfy,/sendEnvironmentNtfy\('early',selected,dedicated\)/);
 assert.match(ntfy,/signals\.filter\(x=>forecastNotificationAllowed\(x\?\.symbol\)\)/);
 assert.match(main,/ntfySend\('confirmed',signals\)/);
 assert.match(topic,/weex-radar-forecast-topic-v1/);
 for(const s of [early,ntfy,topic]){
  assert.doesNotMatch(s,/\/capi\/v3\/order|trade-confirm|trade-prepare|WEEX_API_SECRET/);
 }
});
test('early forecast body does not repeat exchange WEEX, but legacy parse marker remains intact',()=>{
 const out=formatPhoneAlert(candidate('AMDUSDT'),{early:true,deadline:'19:02:00'});
 assert.match(out.title,/^🔮 ПРОГНОЗ · AMDUSDT/);
 assert.match(out.message,/WEEX · 📍 Сейчас:/);
 assert.doesNotMatch(out.message,/ПАДЕНИЕ · WEEX\nWEEX/u);
 assert.equal(out.message.split('WEEX').length-1,1);
});

test('production relay isolates real early receipts and sends only confirmed Radar entries to primary',async()=>{
 const original=process.env.VERCEL_ENV;process.env.VERCEL_ENV='production';
 try{
  const primary='wr-'+('d'.repeat(32));
  await captured(primary,async({posts})=>{
   const r=await ntfySend('early',[candidate('BTCUSDT')]);
   assert.equal(r.delivered,1);assert.equal(posts.length,1);
   assert.equal(posts[0].topic,internalRadarEarlyTopic(process.env));
   assert.notEqual(posts[0].topic,primary);
   assert.match(posts[0].title,/ОЖИДАНИЕ · BTCUSDT 🔴 SHORT/);
   await assert.rejects(publishNtfy(primary,{title:'🧠 MEGA BRAIN · НЕ ВХОДИТЬ · BTCUSDT 🔴 SHORT',message:'test'}),/PRIMARY_ENTRY_ONLY/);
   assert.equal(posts.length,1);
   const c=await ntfySend('confirmed',[{
    symbol:'BTCUSDT',exchange:'WEEX',direction:'LONG',level:'STRONG',
    livePrice:100,stop:97,take:105,status:'ok',entryQuality:{ok:true},
    advisor:{status:'REVIEW'},costReview:{mode:'SHADOW_COSTS',status:'PASS_ESTIMATE',netRR:1.8},
    indicators:{volumeRatio:1.5},closedFiveMinuteMoveBps:10,
    shadowIndicators:{available:true,adx14:30,plusDI14:32,minusDI14:10,priceVsVwapPct:0.2},
    candleCloseTime:now()-12000,expiresAt:now()+60000
   }]);
   assert.equal(c.delivered,1);assert.equal(posts.length,2);
   assert.equal(posts[1].topic,primary);assert.match(posts[1].title,/ВХОДИ · BTCUSDT 🟢 LONG/);
  });
 }finally{
  if(original===undefined)delete process.env.VERCEL_ENV;
  else process.env.VERCEL_ENV=original;
 }
});

