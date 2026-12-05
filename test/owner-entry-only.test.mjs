import test from 'node:test';
import assert from 'node:assert/strict';
import {internalRadarEarlyTopic,primaryTradeObservation,legacyObservationDestination} from '../lib/owner-entry-only.mjs';
import {expectedPrebreakIds,classifyTwoStageConfirmation,linkConfirmedForecasts} from '../lib/two-stage-confirmation.mjs';
const env={NTFY_TOPIC:'private-test-topic-example',VERCEL_ENV:'production'};
test('no pending, rejected, or old watch title can reach the primary trading channel',()=>{
 for(const title of ['🧠 MEGA BRAIN · ОЖИДАНИЕ · DOGEUSDT 🔴 SHORT','🧠 MEGA BRAIN · НЕ ВХОДИТЬ · XRPUSDT 🔴 SHORT','🧠 MEGA BRAIN · ПРОВЕРКА · XRPUSDT 🔴 SHORT','🔮 ПРОГНОЗ · BTCUSDT SHORT','⚪ НЕ ВХОДИТЬ · BTCUSDT LONG'])assert.equal(primaryTradeObservation(title),true);
 for(const title of ['🧠 MEGA BRAIN · ВХОДИ · BTCUSDT 🟢 LONG · 🟣 СИЛЬНЫЙ','🧠 MEGA BRAIN · ВХОДИ · BTCUSDT 🔴 SHORT · 🔔 ОБЫЧНЫЙ','WEEX RADAR · STATUS'])assert.equal(primaryTradeObservation(title),false);
 assert.notEqual(internalRadarEarlyTopic(env),env.NTFY_TOPIC);
 assert.match(internalRadarEarlyTopic(env),/^wr-[a-f0-9]{32}$/);
 assert.equal(internalRadarEarlyTopic({...env,VERCEL_ENV:'preview'}),env.NTFY_TOPIC);
 assert.equal(internalRadarEarlyTopic({}),null);
});
test('new-format internal Radar early receipt still supports a fresh strong entry without changing gate',async()=>{
 const at=Date.UTC(2026,11,4,18,30),now=at+10000;
 const signal={symbol:'BTCUSDT',exchange:'WEEX',status:'ok',direction:'LONG',level:'STRONG',
 candleCloseTime:at,price:100.1,livePrice:100.2,entryQuality:{ok:true},advisor:{status:'REVIEW'},
 costReview:{status:'PASS_ESTIMATE'},indicators:{volumeRatio:1.3},closedFiveMinuteMoveBps:10};
 const ids=expectedPrebreakIds(signal);
 const topic=internalRadarEarlyTopic(env),row={event:'message',topic,sequence_id:ids.at(-1),time:(at-60000)/1000,
 title:'🧠 MEGA BRAIN · ОЖИДАНИЕ · BTCUSDT 🟢 LONG · RADAR',message:'🔑 Подтверждение: выше 100'};
 assert.equal(classifyTwoStageConfirmation(signal,[row],now).level,'STRONG');
 const r=await linkConfirmedForecasts([signal],{env,now,fetchImpl:async url=>{
  assert.ok(url.includes('/'+topic+'/'));return {ok:true,text:async()=>JSON.stringify(row)};
 }});
 assert.equal(r.linked,1);assert.equal(r.signals[0].level,'STRONG');
 assert.equal(classifyTwoStageConfirmation({...signal,livePrice:99},[row],now).level,'NORMAL');
});

test('restore only existing owner forecast/follower observation channels, not trade channel',async()=>{
 const {forecastTopic}=await import('../lib/ntfy-forecast-topic.mjs');
 const {followerTopic}=await import('../lib/v110-follower-notify.mjs');
 const f=forecastTopic(env),l=followerTopic(env);
 const ft='🔮 ПРОГНОЗ · BTCUSDT 🟩 ⬆️ LONG',lt='👣 №110 · ВОЗМОЖНАЯ ДОГОНЯЮЩАЯ · XRPUSDT 🟥 SHORT?',out='📊 ИТОГ 15М · BTCUSDT LONG';
 assert.deepEqual(legacyObservationDestination(f,ft,env),{source:'FORECAST',topic:forecastTopic(env,{legacy:true})});
 assert.deepEqual(legacyObservationDestination(l,lt,env),{source:'FOLLOWER',topic:followerTopic(env,{legacy:true})});
 assert.equal(legacyObservationDestination(f,out,env).source,'FORECAST');
 assert.equal(legacyObservationDestination(l,out,env).source,'FOLLOWER');
 for(const [topic,title] of [[env.NTFY_TOPIC,ft],[l,ft],[f,lt],[f,'🟢 ВХОДИ · BTCUSDT LONG'],[forecastTopic(env,{legacy:true}),ft],[internalRadarEarlyTopic(env),ft]])assert.equal(legacyObservationDestination(topic,title,env),null);
 assert.equal(legacyObservationDestination(f,ft,{...env,VERCEL_ENV:'preview'}),null);
});
test('canonical observation is posted first; phone mirror preserves timer and sequence; failed mirror does not invalidate journal',async()=>{
 const {forecastTopic}=await import('../lib/ntfy-forecast-topic.mjs');
 const {publishNtfy}=await import('../lib/ntfy-alerts.mjs');
 const before={NTFY_TOPIC:process.env.NTFY_TOPIC,VERCEL_ENV:process.env.VERCEL_ENV},originalFetch=globalThis.fetch;
 Object.assign(process.env,env);
 const posts=[];let fail=false;
 globalThis.fetch=async(url,init)=>{const body=JSON.parse(init.body);posts.push(body);return {ok:!fail||body.topic===forecastTopic(env),status:503}};
 const notice={title:'🔮 ПРОГНОЗ · BTCUSDT 🟩 ⬆️ LONG',message:'Горизонт: 5М · вход не подтверждён',sequenceId:'a'.repeat(32),actions:[{action:'view',label:'Открыть таймер',url:'https://weex-radar.vercel.app/scenario-timer.html#test'}]};
 try{
  assert.equal(await publishNtfy(forecastTopic(env),notice),true);
  assert.equal(posts.length,2);
  assert.equal(posts[0].topic,forecastTopic(env));
  assert.equal(posts[1].topic,forecastTopic(env,{legacy:true}));
  assert.deepEqual({...posts[1],topic:posts[0].topic},posts[0]);
  fail=true;
  assert.equal(await publishNtfy(forecastTopic(env),notice),true);
  assert.equal(posts.length,4);
  await assert.rejects(()=>publishNtfy(env.NTFY_TOPIC,notice),/PRIMARY_ENTRY_ONLY/);
  assert.equal(posts.length,4);
 }finally{
  globalThis.fetch=originalFetch;
  for(const [key,value] of Object.entries(before))if(value===undefined)delete process.env[key];else process.env[key]=value;
 }
});
