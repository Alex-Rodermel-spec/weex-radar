import test from 'node:test';
import assert from 'node:assert/strict';
import {primaryRadarNotice,canonicalRadarTitle,isConfirmedRadarTitle} from '../lib/mega-radar-format.mjs';
import {parseConfirmedNotification} from '../lib/signal-quality.mjs';
import {parseEarlyNotification} from '../lib/early-study.mjs';
import {forecastTopic} from '../lib/ntfy-forecast-topic.mjs';
import {followerTopic} from '../lib/v110-follower-notify.mjs';
import {timerLink} from '../lib/scenario-timer.mjs';
const now=Date.UTC(2026,11,4,11,1),env={NTFY_TOPIC:'private-test-topic-example',VERCEL_ENV:'production'};
const row=n=>({event:'message',time:now/1000,sequence_id:'a'.repeat(32),...n});
test('both directions keep original exact price, levels and journal semantics',()=>{
 for(const direction of ['LONG','SHORT']){
  const s={symbol:'BTCUSDT',direction,level:'STRONG'};
  const notice={decision:'ENTER',message:(direction==='LONG'?'📈 РОСТ':'📉 ПАДЕНИЕ')+' · WEEX\n📍 Вход: 100 USDT\nSL '+(direction==='LONG'?99:101)+' · TP '+(direction==='LONG'?102:98)};
  const n=primaryRadarNotice(s,notice,{early:false,now});
  assert.match(n.title,direction==='LONG'?/🟢 LONG/:/🔴 SHORT/);
  assert.ok(isConfirmedRadarTitle(n.title));
  const parsed=parseConfirmedNotification(row(n));
  assert.equal(parsed.direction,direction);assert.equal(parsed.entry,100);assert.equal(parsed.level,'STRONG');
  assert.equal(primaryRadarNotice(s,{...notice,decision:'DO_NOT_ENTER'},{early:false,now}),null);
 }
});
test('signed RADAR watch is compact and parseable; no watch without actual timer',()=>{
 const s={symbol:'BTCUSDT',direction:'SHORT',exchange:'WEEX',livePrice:100,watchType:'PRE_BREAK',
 forecast:{mode:'PRE_BREAK_SCENARIO',direction:'SHORT',triggerPrice:99.9,invalidationPrice:100.1}};
 const timer=timerLink(s,'a'.repeat(32),now,env);assert.ok(timer);
 const notice={decision:'DO_NOT_ENTER',message:'WEEX · 📍 Сейчас: 100 USDT\n🔑 Подтверждение: ниже 99.9\n❌ Отмена сценария: выше 100.1\nЛишняя строка'};
 assert.equal(primaryRadarNotice(s,notice,{early:true,now,timer:null}),null);
 const n=primaryRadarNotice(s,notice,{early:true,now,timer});
 assert.match(n.title,/ОЖИДАНИЕ · BTCUSDT 🔴 SHORT/);
 assert.match(n.message,/Следующая проверка: 12:05/);
 assert.doesNotMatch(n.message,/Лишняя строка/);
 const parsed=parseEarlyNotification(row(n));
 assert.equal(parsed.watchType,'PRE_BREAK');assert.equal(parsed.direction,'SHORT');assert.equal(parsed.invalidationPrice,100.1);
 assert.equal(parseConfirmedNotification(row(n)),null);
});
test('source migration changes only internal topics; old topics remain derivable for historical reading',()=>{
 const f=forecastTopic(env),l=followerTopic(env);
 assert.notEqual(f,forecastTopic(env,{legacy:true}));assert.notEqual(l,followerTopic(env,{legacy:true}));
 assert.notEqual(f,l);assert.notEqual(f,env.NTFY_TOPIC);assert.notEqual(l,env.NTFY_TOPIC);
 assert.equal(forecastTopic({...env,VERCEL_ENV:'preview'}),forecastTopic(env,{legacy:true}));
 assert.equal(followerTopic({...env,VERCEL_ENV:'preview'}),followerTopic(env,{legacy:true}));
 assert.equal(forecastTopic({}),null);
});
