import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
import {createHmac} from 'node:crypto';
import {timerLink,verifyTimerToken,timerReceiptState,linkedForecastMarker,handleScenarioTimer,observeScenarioMarket,forecastTimerLink} from '../lib/scenario-timer.mjs';
const T=Date.UTC(2026,11,2,9,10,30),MIN=60000,ID='a'.repeat(32);
const env={NTFY_TOPIC:'wr-'+('b'.repeat(32))};
const signal={exchange:'WEEX',symbol:'HYPEUSDT',direction:'SHORT',watchType:'PRE_BREAK',livePrice:66.709,
 forecast:{mode:'PRE_BREAK_SCENARIO',direction:'SHORT',triggerPrice:66.6872386508,invalidationPrice:66.9102840475}};
const link=timerLink(signal,ID,T,env),token=link.split('#')[1];
const d=verifyTimerToken(token,T,env);
const early={event:'message',topic:env.NTFY_TOPIC,sequence_id:ID,time:T/1000,title:'🔮 ПРОГНОЗ · HYPEUSDT 🟥 ⬇️ SHORT · 🔵 ОБЫЧНЫЙ',
 message:'WEEX · 📍 Сейчас: 66,709 USDT\n❌ Отмена сценария: выше 66.9102840475'};
const confirmed={event:'message',topic:env.NTFY_TOPIC,sequence_id:'c'.repeat(32),time:Date.UTC(2026,11,2,9,20,20)/1000,
 title:'🟢 ВХОДИ · HYPEUSDT 🟥 ⬇️ SHORT · 🟣 СИЛЬНЫЙ',
 message:'📉 ПАДЕНИЕ · WEEX\n📍 Вход: 66,60 USDT\nSL 67 · TP 65\n🕒 Свеча 10:20:00 · отправка 10:20:20 · задержка 20с'+linkedForecastMarker({level:'STRONG',twoStage:{stage:'CONFIRMED_AFTER_EARLY',observedEarlyAlert:true,earlySentAt:T}})};
test('signed link is per-scenario and limited in time; never contains topic',()=>{
 assert.ok(d);assert.equal(d.deadline,Date.UTC(2026,11,2,9,25));
 assert.equal(d.trigger,signal.forecast.triggerPrice);assert.ok(!link.includes(env.NTFY_TOPIC));
 assert.equal(verifyTimerToken(token,T+61*MIN,env),null);
 assert.equal(verifyTimerToken(token,T-6000,env),null);
 assert.equal(verifyTimerToken(token.slice(0,-1)+(token.at(-1)==='a'?'b':'a'),T,env),null);
 assert.equal(verifyTimerToken(token,T,{NTFY_TOPIC:'wr-'+('d'.repeat(32))}),null);
 assert.equal(timerLink({...signal,exchange:'Bybit'},ID,T,env),null);
 assert.equal(timerLink({...signal,watchType:'BREAKOUT'},ID,T,env),null);
});
test('timer cannot invent confirmation from elapsed time or independent notice',()=>{
 assert.equal(timerReceiptState(d,[],T+5*MIN).state,'RECEIPT_UNKNOWN');
 assert.equal(timerReceiptState(d,[early],T+5*MIN).state,'OBSERVING');
 assert.equal(timerReceiptState(d,[early],d.deadline).state,'FINAL_CHECK_PENDING');
 assert.equal(timerReceiptState(d,[early],d.deadline+90001).state,'WINDOW_ENDED');
 assert.equal(timerReceiptState(d,[early,{...confirmed,message:confirmed.message.split('\nСвязь')[0]}],T+12*MIN).state,'OBSERVING');
 assert.equal(timerReceiptState(d,[early,confirmed],T+12*MIN).state,'LINKED_NOTICE');
 assert.equal(timerReceiptState(d,[early,{...confirmed,title:confirmed.title.replace('🟣 СИЛЬНЫЙ','🔔 ОБЫЧНЫЙ')}],T+12*MIN).state,'OBSERVING');
 assert.equal(timerReceiptState(d,[early,{...confirmed,message:confirmed.message.replace('66,60','66,80')}],T+12*MIN).state,'OBSERVING');
 assert.equal(linkedForecastMarker({level:'NORMAL',twoStage:{stage:'CONFIRMED_AFTER_EARLY',observedEarlyAlert:true,earlySentAt:T}}),'');
});
test('unauthorized calls never fetch private history; failure remains unknown; response scoped',async()=>{
 const response=()=>({code:null,body:null,setHeader(){},status(c){this.code=c;return this},json(b){this.body=b;return this}});
 const a=response();await handleScenarioTimer({headers:{}},a,{env,now:T,fetchImpl:async()=>{assert.fail('unexpected fetch')}});
 assert.equal(a.code,401);
 const b=response();await handleScenarioTimer({headers:{authorization:'Bearer '+token}},b,{env,now:T+12*MIN,fetchImpl:async()=>({ok:true,text:async()=>[early,confirmed].map(x=>JSON.stringify(x)).join('\n')})});
 assert.equal(b.body.state,'LINKED_NOTICE');assert.ok(!JSON.stringify(b.body).includes(env.NTFY_TOPIC));
 const c=response();await handleScenarioTimer({headers:{authorization:'Bearer '+token}},c,{env,now:T+12*MIN,fetchImpl:async()=>{throw Error('offline')}});
 assert.equal(c.body.state,'HISTORY_UNKNOWN');
});
test('browser code is valid and receives no topic or order permission',()=>{
 const html=readFileSync(new URL('../scenario-timer.html',import.meta.url),'utf8');
 assert.doesNotThrow(()=>new Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]));
 assert.match(html,/Authorization:'Bearer '\+token/);
 assert.doesNotMatch(html,/innerHTML|ntfy\.sh\/|trade-confirm|localStorage/);
});


test('market observation detects LONG and SHORT intrabar boundary even when close recovers',()=>{
 const first=Math.ceil((T+1)/MIN)*MIN,now=first+2*MIN+1000;
 const mk=(time,price,hi,lo)=>[time,price,hi,lo,price,100];
 const short=[mk(first,66.70,66.80,66.60),mk(first+MIN,66.70,67,66.60)];
 const a=observeScenarioMarket(d,T,short,now);
 assert.equal(a.status,'INVALIDATED');assert.equal(a.invalidatedAt,first+2*MIN);
 const long={...d,side:'LONG',reference:100,trigger:101,invalidation:99};
 assert.equal(observeScenarioMarket(long,T,[mk(first,100,101,98.9),mk(first+MIN,100,101,99.5)],now).status,'INVALIDATED');
 assert.equal(observeScenarioMarket(long,T,[mk(first+MIN,100,101,98.9)],now).status,'MARKET_UNKNOWN');
 assert.equal(observeScenarioMarket(long,T,[mk(first-MIN,100,101,98),mk(first,100,101,99.5),mk(first+MIN,100,101,99.5)],now).status,'WATCHING');
 assert.equal(observeScenarioMarket(long,T,[mk(first,100,101,99.5),mk(first+MIN,100,101,98)],first+MIN+1000).status,'WATCHING');
});
test('recovery is shadow evidence, never confirmation; later invalidation wins',()=>{
 const first=Math.ceil((T+1)/MIN)*MIN,long={...d,side:'LONG',reference:100,trigger:101,invalidation:99};
 const rows=[100,99.8,99.75,99.8,99.9,100,100].map((p,i)=>[first+i*MIN,p,p+.01,p-.01,p,100]);
 const a=observeScenarioMarket(long,T,rows,first+5*MIN+1000);
 assert.equal(a.status,'RECOVERY_OBSERVED');assert.ok(a.recoveryAt);
 rows[6][3]=98.9;
 assert.equal(observeScenarioMarket(long,T,rows,first+7*MIN+1000).status,'INVALIDATED');
});
test('timer API returns real market invalidation for a published scenario, never an entry',async()=>{
 const first=Math.ceil((T+1)/MIN)*MIN,now=first+2*MIN+1000;
 const response={code:null,body:null,setHeader(){},status(c){this.code=c;return this},json(b){this.body=b;return this}};
 const calls=[];
 await handleScenarioTimer({headers:{authorization:'Bearer '+token}},response,{env,now,fetchImpl:async(url)=>{
  calls.push(url);
  return {ok:true,text:async()=>url.startsWith('https://ntfy.sh/')?JSON.stringify(early):JSON.stringify([[first,66.70,67,66.60,66.70,100],[first+MIN,66.70,66.8,66.60,66.70,100]])};
 }});
 assert.equal(response.body.state,'MARKET_INVALIDATED');assert.equal(response.body.ordersSent,0);assert.equal(calls.length,2);
 assert.ok(!JSON.stringify(response.body).includes(env.NTFY_TOPIC));
});

test('independent FORECAST timer is bound to the forecast receipt and journal horizons, not an entry',async()=>{
 const {forecastTopic}=await import('../lib/ntfy-forecast-topic.mjs');
 const f={symbol:'ETHUSDT',exchange:'WEEX',combinedDirection:'SHORT_BIAS',
  notTrade:true,signalPermission:false,ordersSent:0};
 const notice={title:'🔮 ПРОГНОЗ · ETHUSDT 🟥 ⬇️ SHORT',
  message:'Горизонт: 5М · вход не подтверждён\nЦена 1М: 1664.09 USDT · свеча 10:10\n🧪 Сила: STANDARD'};
 const link=forecastTimerLink(f,notice,ID,T,env);
 assert.ok(link);
 assert.ok(!link.includes(env.NTFY_TOPIC));
 const token=link.split('#')[1],d=verifyTimerToken(token,T,env);
 assert.equal(d.v,2);assert.equal(d.reference,1664.09);
 assert.equal(verifyTimerToken(token,T+61*MIN,env),null);
 assert.equal(forecastTimerLink({...f,signalPermission:true},notice,ID,T,env),null);
 const topic=forecastTopic(env);
 const receipt={...notice,event:'message',topic,sequence_id:ID,time:T/1000};
 const start=Math.ceil((T+1)/MIN)*MIN;
 const bars=Array.from({length:30},(_,i)=>[start+i*MIN,1660,1661,1659,1660,100]);
 const response=()=>({code:null,body:null,setHeader(){},status(c){this.code=c;return this},json(b){this.body=b;return this}});
 const calls=[],run=async(record,now,raw=bars)=>{
  const res=response();
  await handleScenarioTimer({headers:{authorization:'Bearer '+token}},res,{env,now,fetchImpl:async url=>{
   calls.push(url);return {ok:true,text:async()=>url.startsWith('https://ntfy.sh/')?JSON.stringify(record):JSON.stringify(raw)};
  }});
  return res;
 };
 const partial=await run(receipt,start+15*MIN+1000);
 assert.equal(partial.body.state,'OBSERVING');assert.equal(partial.body.checkpoints[15].status,'OBSERVED');assert.equal(partial.body.checkpoints[30].status,'PENDING');
 const complete=await run(receipt,start+30*MIN+1000);
 assert.equal(complete.code,200);assert.equal(complete.body.state,'FORECAST_COMPLETE');
 assert.equal(complete.body.entryConfirmed,false);assert.equal(complete.body.ordersSent,0);
 assert.equal(complete.body.checkpoints[5].moveBps,24.58);
 assert.equal(complete.body.checkpoints[15].status,'OBSERVED');assert.equal(complete.body.checkpoints[30].status,'OBSERVED');
 assert.ok(calls[0].includes(encodeURIComponent(topic)));
 assert.ok(!JSON.stringify(complete.body).includes(topic));
 assert.equal((await run(receipt,start+5*MIN+1000)).body.checkpoints[10].status,'PENDING');
 assert.equal((await run({...receipt,topic:env.NTFY_TOPIC},start+15*MIN+1000)).body.state,'RECEIPT_UNKNOWN');
 assert.equal((await run(receipt,start+30*MIN+1000,bars.slice(1))).body.state,'FORECAST_INCOMPLETE');
});

test('FOLLOWER timer uses only its own receipt, exact reference and closed 5/10/15m outcomes',async()=>{
 const {followerTimerLink}=await import('../lib/scenario-timer.mjs');
 const {followerNotice,followerTopic}=await import('../lib/v110-follower-notify.mjs');
 const candidate={id:'a'.repeat(24),symbol:'TRXUSDT',direction:'LONG',referencePrice:0.1,
  kind:'POSSIBLE_LAGGING_CRYPTO_NOT_VERIFIED',publicationStatus:'RESEARCH_NOT_SENT',ordersSent:0,
  local5mBodyBps:0,preMove15mBps:0,leaderCount:6,fiveClosedAt:T};
 const notice=followerNotice(candidate),id=notice.sequenceId;
 const link=followerTimerLink(candidate,notice,id,T,env);
 assert.ok(link);assert.ok(!link.includes(env.NTFY_TOPIC));assert.ok(!link.includes(followerTopic(env)));
 const token=link.split('#')[1],d=verifyTimerToken(token,T,env);
 assert.equal(d.v,3);assert.equal(d.reference,0.1);
 assert.equal(verifyTimerToken(token,T+61*MIN,env),null);
 assert.equal(followerTimerLink({...candidate,symbol:'XAUUSDT'},notice,id,T,env),null);
 assert.equal(followerTimerLink({...candidate,ordersSent:1},notice,id,T,env),null);
 const topic=followerTopic(env);
 const receipt={...notice,event:'message',topic,sequence_id:id,time:T/1000};
 const start=Math.ceil((T+1)/MIN)*MIN;
 const bars=Array.from({length:30},(_,i)=>{const p=i<5?0.101:i<10?0.099:0.102;return [start+i*MIN,p,p+0.001,p-0.001,p,100]});
 const run=async(record,now,raw=bars)=>{
  const calls=[];
  const res={code:null,body:null,setHeader(){},status(c){this.code=c;return this},json(b){this.body=b;return this}};
  await handleScenarioTimer({headers:{authorization:'Bearer '+token}},res,{env,now,fetchImpl:async url=>{
   calls.push(url);
   return {ok:true,text:async()=>url.startsWith('https://ntfy.sh/')?JSON.stringify(record):JSON.stringify(raw)};
  }});
  return {res,calls};
 };
 const partial=await run(receipt,start+15*MIN+1000);
 assert.equal(partial.res.body.state,'OBSERVING');assert.equal(partial.res.body.checkpoints[30].status,'PENDING');
 const {res,calls}=await run(receipt,start+30*MIN+1000);
 assert.equal(res.body.kind,'FOLLOWER');assert.equal(res.body.state,'FORECAST_COMPLETE');
 assert.equal(res.body.entryConfirmed,false);assert.equal(res.body.ordersSent,0);
 assert.equal(res.body.checkpoints[5].moveBps,100);
 assert.equal(res.body.checkpoints[10].moveBps,-100);
 assert.equal(res.body.checkpoints[15].moveBps,200);assert.equal(res.body.checkpoints[30].moveBps,200);
 assert.equal(calls.length,2);assert.ok(calls[0].includes(encodeURIComponent(topic)));
 assert.ok(!JSON.stringify(res.body).includes(topic));
 assert.equal((await run(receipt,start+5*MIN+1000)).res.body.checkpoints[10].status,'PENDING');
 for(const bad of [{...receipt,topic:env.NTFY_TOPIC},{...receipt,message:receipt.message.replace('0.1 USDT','0.2 USDT')},{...receipt,title:receipt.title.replace('LONG?','SHORT?')}]) {
  const x=await run(bad,start+15*MIN+1000);
  assert.equal(x.res.body.state,'RECEIPT_UNKNOWN');assert.equal(x.calls.length,1);
 }
 assert.equal((await run(receipt,start+30*MIN+1000,bars.slice(1))).res.body.state,'FORECAST_INCOMPLETE');
});

test('legacy signed 15m forecast capability stays valid; unsupported deadline is rejected',()=>{
 const f={symbol:'ETHUSDT',exchange:'WEEX',combinedDirection:'LONG_BIAS',notTrade:true,signalPermission:false,ordersSent:0};
 const notice={message:'Цена 1М: 100 USDT'};
 const current=verifyTimerToken(forecastTimerLink(f,notice,ID,T,env).split('#')[1],T,env);
 assert.equal(current.deadline,Math.ceil((T+1)/MIN)*MIN+30*MIN);
 const sign=h=>{const p=Buffer.from(JSON.stringify({...current,deadline:Math.ceil((T+1)/MIN)*MIN+h*MIN})).toString('base64url');return p+'.'+createHmac('sha256',env.NTFY_TOPIC).update('weex-scenario-timer-v1:'+p).digest('hex')};
 assert.ok(verifyTimerToken(sign(15),T,env));assert.equal(verifyTimerToken(sign(60),T,env),null);
});
