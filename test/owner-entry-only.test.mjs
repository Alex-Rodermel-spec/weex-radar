import test from 'node:test';
import assert from 'node:assert/strict';
import {internalRadarEarlyTopic,primaryTradeObservation} from '../lib/owner-entry-only.mjs';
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
