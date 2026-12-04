import test from 'node:test';
import assert from 'node:assert/strict';
import {timerLink} from '../lib/scenario-timer.mjs';
import {runScenarioAutofollow,scenarioFollowupDecision,scenarioFromReceipt,observationOutcome} from '../lib/scenario-autofollow.mjs';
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
