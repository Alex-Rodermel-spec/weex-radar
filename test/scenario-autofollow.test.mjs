import test from 'node:test';
import assert from 'node:assert/strict';
import {timerLink,forecastTimerLink,followerTimerLink} from '../lib/scenario-timer.mjs';
import {runScenarioAutofollow,scenarioFollowupDecision,scenarioFromReceipt,observationOutcome,runObservationAutofollow,isObservationOutcomeReceipt} from '../lib/scenario-autofollow.mjs';
const MIN=60000,base=Date.UTC(2026,11,4,4),sent=base+12000,id='a'.repeat(32);
const env={NTFY_TOPIC:'private-test-topic-example'};
const signal={symbol:'XAGUSDT',exchange:'WEEX',watchType:'PRE_BREAK',direction:'SHORT',livePrice:44.64,
 forecast:{mode:'PRE_BREAK_SCENARIO',direction:'SHORT',triggerPrice:44.6176,invalidationPrice:44.7171}};
const link=timerLink(signal,id,sent,env);
const row={event:'message',topic:env.NTFY_TOPIC,sequence_id:id,time:sent/1000,click:link,
 title:'🔮 ПРОГНОЗ · XAGUSDT 🟥 ⬇️ SHORT · 🔵 ОБЫЧНЫЙ',
 message:'WEEX · 📍 Сейчас: 44,64 USDT\n🔑 Подтверждение: ниже 44.6176\n❌ Отмена сценария: выше 44.7171'};
const d=scenarioFromReceipt(row,env,base+2*MIN).d;
const receipt={receiptAt:sent,linkedAt:null};
test('level crossing is observation only, expiry and cancellation are terminal',()=>{
 const market={status:'WATCHING',lastPrice:44.60,observedAt:base+2*MIN};
 const p=scenarioFollowupDecision(d,receipt,market,base+2*MIN+2000);
 assert.equal(p.code,'LEVEL_CROSSED');assert.match(p.detail,/Вход не подтверждён/);
 assert.equal(scenarioFollowupDecision(d,receipt,{status:'INVALIDATED'},base+2*MIN).code,'INVALIDATED');
 assert.equal(scenarioFollowupDecision(d,{...receipt,linkedAt:base+MIN},{status:'INVALIDATED'},base+2*MIN),null);
 assert.equal(scenarioFollowupDecision(d,receipt,{...market,observedAt:d.deadline},d.deadline+91000).code,'EXPIRED');
 assert.equal(scenarioFollowupDecision(d,receipt,{status:'MARKET_UNKNOWN'},d.deadline+91000),null);
 assert.equal(scenarioFollowupDecision(d,receipt,{status:'MARKET_UNKNOWN'},d.deadline+3*MIN).code,'NO_DATA');
});
test('unsigned, mismatched and external links fail closed',()=>{
 assert.equal(scenarioFromReceipt({...row,sequence_id:'b'.repeat(32)},env,base+2*MIN),null);
 assert.equal(scenarioFromReceipt({...row,click:link.replace('weex-radar.vercel.app','example.com')},env,base+2*MIN),null);
 assert.equal(scenarioFromReceipt({...row,click:link+'0'},env,base+2*MIN),null);
});
test('real signed receipt, closed cancellation, one delivery and dedup',async()=>{
 const now=base+2*MIN+2000,rows=[row],sentMessages=[];
 const barsBySymbol=new Map([['XAGUSDT',[{time:base+MIN,open:44.64,high:44.73,low:44.62,close:44.70,volume:100}]]]);
 const fetchImpl=async()=>({ok:true,text:async()=>rows.map(x=>JSON.stringify(x)).join('\n')});
 const publish=async(topic,m)=>{sentMessages.push(m);rows.push({event:'message',topic,sequence_id:m.sequenceId,time:now/1000,title:m.title,message:m.message,click:m.click})};
 const args={env,now,barsBySymbol,fetchImpl,publish};
 assert.equal((await runScenarioAutofollow(args)).sent,1);
 assert.match(sentMessages[0].title,/НЕ ВХОДИТЬ/);
 assert.equal((await runScenarioAutofollow(args)).sent,0);
 assert.equal(sentMessages.length,1);
});

test('observation outcomes use strictly subsequent closed candles and never grant entry',()=>{
 const start=base+MIN,now=start+15*MIN+2000;
 const bars=Array.from({length:15},(_,i)=>({time:start+i*MIN,closeTime:start+(i+1)*MIN,open:100,high:101,low:98,close:99,volume:100}));
 const receipt={sentAt:sent},signed={side:'SHORT',reference:100};
 assert.equal(observationOutcome(signed,receipt,bars,start+5*MIN),null);
 assert.deepEqual(observationOutcome(signed,receipt,bars,now),{5:1,10:1,15:1});
 assert.deepEqual(observationOutcome({...signed,side:'LONG'},receipt,bars,now),{5:-1,10:-1,15:-1});
 const missing=bars.filter((_,i)=>i!==6);
 assert.equal(observationOutcome(signed,receipt,missing,now),null);
 assert.deepEqual(observationOutcome(signed,receipt,missing,start+18*MIN),{5:1,10:null,15:null});
});

test('forecast and follower outcomes are routed separately, authenticated, and deduplicated',async()=>{
 const {forecastTopic}=await import('../lib/ntfy-forecast-topic.mjs');
 const {followerTopic}=await import('../lib/v110-follower-notify.mjs');
 const forecastId='c'.repeat(32),followerId='d'.repeat(32),symbol='BTCUSDT';
 const message='Горизонт: 5М · вход не подтверждён\nЦена 1М: 100 USDT\n🧪 Сила: STANDARD';
 const forecastLink=forecastTimerLink({symbol,exchange:'WEEX',combinedDirection:'LONG_BIAS',notTrade:true,signalPermission:false,ordersSent:0},{message},forecastId,sent,env);
 const followerMessage='🧪 ГИПОТЕЗА · НЕ СИГНАЛ ВХОДА.\nЦена 1М: 100 USDT';
 const followerLink=followerTimerLink({symbol,kind:'POSSIBLE_LAGGING_CRYPTO_NOT_VERIFIED',publicationStatus:'RESEARCH_NOT_SENT',ordersSent:0,direction:'SHORT',referencePrice:100},{message:followerMessage,sequenceId:followerId},followerId,sent,env);
 const start=base+MIN,now=start+15*MIN+2000;
 const ft=forecastTopic(env),lt=followerTopic(env);
 const rows=[
  {event:'message',topic:ft,sequence_id:forecastId,time:sent/1000,title:'🔮 ПРОГНОЗ · BTCUSDT 🟩 ⬆️ LONG',message,actions:[{url:forecastLink}]},
  {event:'message',topic:lt,sequence_id:followerId,time:sent/1000,title:'👣 №110 · ВОЗМОЖНАЯ ДОГОНЯЮЩАЯ · BTCUSDT 🟥 SHORT?',message:followerMessage,actions:[{url:followerLink}]}
 ];
 const barsBySymbol=new Map([[symbol,Array.from({length:15},(_,i)=>({time:start+i*MIN,closeTime:start+(i+1)*MIN,open:100,high:101,low:98,close:99,volume:100}))]]);
 const delivered=[];
 const fetchImpl=async url=>({ok:true,text:async()=>rows.filter(r=>url.includes('/'+r.topic+'/')).map(x=>JSON.stringify(x)).join('\n')});
 const publish=async(topic,m)=>{const r={event:'message',topic,sequence_id:m.sequenceId,time:now/1000,title:m.title,message:m.message,click:m.click};rows.push(r);delivered.push(r)};
 const args={env,now,barsBySymbol,fetchImpl,publish};
 const r=await runObservationAutofollow(args);
 assert.equal(r.sent,2);
 const forecast=delivered.find(x=>x.topic===ft),follower=delivered.find(x=>x.topic===lt);
 assert.match(forecast.message,/15М: -1.00%/);assert.match(follower.message,/15М: \+1.00%/);
 assert.equal(isObservationOutcomeReceipt(forecast,env,now,2),true);
 assert.equal(isObservationOutcomeReceipt(follower,env,now,3),true);
 assert.equal(isObservationOutcomeReceipt({...follower,sequence_id:'0'.repeat(32)},env,now,3),false);
 assert.equal((await runObservationAutofollow(args)).sent,0);
});

test('minute dispatch evaluates real signed follower receipt without publishing an entry',async()=>{
 const {followerTopic}=await import('../lib/v110-follower-notify.mjs');
 const followerId='e'.repeat(32),symbol='BTCUSDT',topic=followerTopic(env);
 const message='🧪 ГИПОТЕЗА · НЕ СИГНАЛ ВХОДА.\nЦена 1М: 100 USDT\n👥 6 криптовалют двигались вверх на последней закрытой свече 5М.';
 const link=followerTimerLink({symbol,kind:'POSSIBLE_LAGGING_CRYPTO_NOT_VERIFIED',publicationStatus:'RESEARCH_NOT_SENT',ordersSent:0,direction:'LONG',referencePrice:100},{message,sequenceId:followerId},followerId,sent,env);
 assert.ok(link);
 const start=base+MIN,now=start+5*MIN+2000;
 const row={event:'message',topic,sequence_id:followerId,time:sent/1000,title:'👣 №110 · ВОЗМОЖНАЯ ДОГОНЯЮЩАЯ · BTCUSDT 🟩 LONG?',message,actions:[{url:link}]};
 const rows=[row,{...row,sequence_id:'f'.repeat(32)}];
 const barsBySymbol=new Map([[symbol,Array.from({length:5},(_,i)=>({time:start+i*MIN,closeTime:start+(i+1)*MIN,open:100,high:100.08,low:100,close:100.08,volume:100}))]]);
 const calls=[];
 const fetchImpl=async url=>{calls.push(url);return {ok:true,text:async()=>rows.filter(r=>url.includes('/'+r.topic+'/')).map(x=>JSON.stringify(x)).join('\n')}};
 let published=0;
 const r=await runObservationAutofollow({env,now,barsBySymbol,fetchImpl,publish:async()=>published++,masterContext:{radarHistoryComplete:true,radarProposals:[]}});
 assert.equal(calls.length,2);
 assert.equal(published,0);assert.equal(r.sent,0);
 assert.equal(r.master.completeHistory,true);
 assert.equal(r.master.freshCandidates.length,1);
 assert.equal(r.master.freshCandidates[0].source,'FOLLOWER');
 assert.equal(r.master.freshCandidates[0].delay,5);
 assert.equal(r.master.readyForPromotion,false);
});

test('production Radar cancellation stays internal even for old signed phone watch',async()=>{
 const now=base+2*MIN+2000;
 const barsBySymbol=new Map([['XAGUSDT',[{time:base+MIN,open:44.64,high:44.73,low:44.62,close:44.70,volume:100}]]]);
 const r=await runScenarioAutofollow({env:{...env,VERCEL_ENV:'production'},now,barsBySymbol,
  fetchImpl:async()=>({ok:true,text:async()=>JSON.stringify(row)}),
  publish:async()=>assert.fail('never send old cancellation')});
 assert.equal(r.checked,1);assert.equal(r.sent,0);assert.equal(r.quietSuppressed,1);assert.equal(r.failed,0);
});
