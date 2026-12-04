import test from 'node:test';
import assert from 'node:assert/strict';
import {planMasterPhone,publishMasterPhone} from '../lib/master-phone.mjs';
import {advanceAutoCalibration} from '../lib/mega-auto-calibration.mjs';
import {observationDelay} from '../lib/mega-observation-policy.mjs';
import {forecastTimerLink,followerTimerLink,verifyTimerToken} from '../lib/scenario-timer.mjs';
const MIN=60000,base=Date.UTC(2026,11,4,11),sent=base+12000;
const env={NTFY_TOPIC:'private-test-topic-example',VERCEL_ENV:'production'};
function obs(source='FORECAST',direction='LONG',id='a'.repeat(32),symbol='BTCUSDT'){
 const receipt={id,symbol,direction,reference:100,sentAt:sent};
 const message='Цена 1М: 100 USDT';
 const link=source==='FORECAST'?forecastTimerLink({symbol,exchange:'WEEX',combinedDirection:direction+'_BIAS',notTrade:true,signalPermission:false,ordersSent:0},{message},id,sent,env):
  followerTimerLink({symbol,kind:'POSSIBLE_LAGGING_CRYPTO_NOT_VERIFIED',publicationStatus:'RESEARCH_NOT_SENT',ordersSent:0,direction,referencePrice:100},{message,sequenceId:id},id,sent,env);
 assert.ok(link);
 return {source,receipt,link,state:'WATCH'};
}
const master={completeHistory:true,freshCandidates:[]};
const initial=x=>({observations:[x],master,primaryRows:[],env,now:sent+5000});
const row=(n,at)=>({event:'message',topic:env.NTFY_TOPIC,sequence_id:n.sequenceId,time:Math.floor(at/1000),title:n.title,message:n.message,click:n.click});
test('independent watch remains planned internally and never reaches owner phone',async()=>{
 const x=obs(),input=initial(x),calls=[];
 const r=await publishMasterPhone({...input,publish:async(topic,n)=>calls.push({topic,n})});
 assert.equal(r.sent,0);assert.equal(r.eligible,0);assert.equal(r.suppressed,1);assert.equal(r.reason,'ENTRY_ONLY_OBSERVATIONS_INTERNAL');assert.equal(calls.length,0);
 const planned=planMasterPhone(input).notices[0];
 assert.match(planned.title,/MEGA BRAIN · ОЖИДАНИЕ · BTCUSDT 🟢 LONG/);
 assert.match(planned.message,/Вход не подтверждён/);
 assert.match(planned.message,/Цена прогноза: 100 USDT/);
 assert.match(planned.message,/Следующая проверка: 12:06/);
 assert.equal(planned.actions[0].label,'Открыть таймер');
 assert.equal(planned.actions[0].url,x.link);
 assert.equal(planMasterPhone({...input,primaryRows:[row(planned,input.now)]}).notices.length,0);
 assert.equal(planMasterPhone({...input,master:{completeHistory:false}}).notices.length,0);
 assert.equal(planMasterPhone({...input,observations:[{...x,link:x.link+'0'}]}).notices.length,0);
 assert.equal(planMasterPhone({...input,observations:[{...x,receipt:{...x.receipt,reference:101}}]}).notices.length,0);
 assert.equal((await publishMasterPhone({...input,env:{...env,VERCEL_ENV:'preview'},publish:async()=>assert.fail()})).sent,0);
});
test('opposite same-market observations blocked; same direction emits one',()=>{
 const x=obs(),opposite=obs('FOLLOWER','SHORT','b'.repeat(32));
 assert.equal(planMasterPhone({...initial(x),observations:[x,opposite]}).notices.length,0);
 const same=obs('FOLLOWER','LONG','c'.repeat(32));
 assert.equal(planMasterPhone({...initial(x),observations:[x,same]}).notices.length,1);
});
test('intermediate candidate stays internal and watch always gets a terminal result without confirmed entry',()=>{
 const x=obs(),input=initial(x),watch=planMasterPhone(input).notices[0];
 const at=base+11*MIN,proposal={symbol:'BTCUSDT',source:'FORECAST',direction:'LONG',at,delay:10};
 const a={...input,now:at+1000,primaryRows:[row(watch,input.now)],observations:[{...x,state:'CANDIDATE',fresh:true,proposal}]};
 assert.equal(planMasterPhone(a).notices.length,0);
 const b={...a,master:{...master,freshCandidates:[proposal]}};
 assert.equal(planMasterPhone(b).notices.length,0);
 const timeout={...b,now:base+20*MIN};
 const terminal=planMasterPhone(timeout).notices[0];
 assert.match(terminal.title,/НЕ ВХОДИТЬ · BTCUSDT 🟢 LONG/);
 assert.equal(planMasterPhone({...timeout,primaryRows:[...b.primaryRows,row(terminal,timeout.now)]}).notices.length,0);
 const closed=planMasterPhone({...a,observations:[{...x,state:'EXPIRED'}]}).notices[0];
 assert.match(closed.title,/НЕ ВХОДИТЬ/);
 assert.equal(planMasterPhone({...a,primaryRows:[],observations:[{...x,state:'EXPIRED'}]}).notices.length,0);
});
test('watch expires with missing data, old observations are not sent',()=>{
 const x=obs(),input=initial(x),watch=planMasterPhone(input).notices[0];
 assert.equal(planMasterPhone({...input,now:sent+2*MIN}).notices.length,0);
 const a={...input,now:base+20*MIN,primaryRows:[row(watch,input.now)],observations:[{...x,state:'MISSING'}]};
 assert.match(planMasterPhone(a).notices[0].title,/НЕ ВХОДИТЬ/);
});

test('short direction is always red, including cancellation',()=>{
 const x=obs('FOLLOWER','SHORT','b'.repeat(32)),input=initial(x),watch=planMasterPhone(input).notices[0];
 assert.match(watch.title,/🔴 SHORT/);
 const closed=planMasterPhone({...input,now:base+10*MIN,primaryRows:[row(watch,input.now)],observations:[{...x,state:'EXPIRED'}]}).notices[0];
 assert.match(closed.title,/НЕ ВХОДИТЬ · BTCUSDT 🔴 SHORT/);
});

test('missing migrated source receipt closes authenticated prior watch once',()=>{
 const x=obs(),input=initial(x),watch=planMasterPhone(input).notices[0];
 const a={...input,now:base+21*MIN,primaryRows:[row(watch,input.now)],observations:[]};
 const n=planMasterPhone(a).notices[0];
 assert.match(n.title,/НЕ ВХОДИТЬ/);
 assert.equal(planMasterPhone({...a,primaryRows:[...a.primaryRows,row(n,a.now)]}).notices.length,0);
});
test('a same-direction confirmed Radar receipt resolves watch without contradictory timeout',()=>{
 const x=obs(),input=initial(x),watch=planMasterPhone(input).notices[0];
 const confirmed={event:'message',sequence_id:'f'.repeat(32),time:(base+10*MIN)/1000,
  title:'🧠 MEGA BRAIN · ВХОДИ · BTCUSDT 🟢 LONG · 🔔 ОБЫЧНЫЙ',
  message:'Источник: RADAR\n📈 РОСТ · WEEX\n📍 Вход: 100 USDT\nSL 99 · TP 102'};
 const a={...input,now:base+20*MIN,primaryRows:[row(watch,input.now),confirmed],observations:[{...x,state:'EXPIRED'}]};
 assert.equal(planMasterPhone(a).notices.length,0);
});

test('validated calibration automatically changes the internal signed checkpoint; rollback restores default',async()=>{
 const x=obs(),input=initial(x),state=advanceAutoCalibration({RADAR:[],FORECAST:[],FOLLOWER:[]},null,input.now).state;
 const slot=state.slots.FORECAST_LONG,start=input.now+35*MIN;
 slot.champion=10;slot.generation=1;slot.last={at:input.now,status:'PROMOTED'};
 slot.trial={kind:'MONITOR',candidate:10,baseline:10,start,end:start+7*86400000};
 assert.equal(observationDelay(state,'FORECAST','LONG',input.now),10);
 assert.equal(observationDelay(state,'FORECAST','SHORT',input.now),5);
 const out=planMasterPhone({...input,calibration:state}).notices;
 assert.equal(out.length,1);assert.match(out[0].message,/Следующая проверка: 12:11/);
 const token=out[0].click.split('#')[1];
 assert.equal(verifyTimerToken(token,input.now,env).preferredCheck,10);
 assert.equal(verifyTimerToken(token,input.now,env).id,x.receipt.id);
 assert.equal(verifyTimerToken(token+'0',input.now,env),null);
 slot.champion=0;slot.last={at:input.now,status:'ROLLED_BACK'};slot.trial=null;
 assert.equal(observationDelay(state,'FORECAST','LONG',input.now),5);
 assert.equal(planMasterPhone({...input,calibration:state}).notices[0].click,x.link);
});

test('production suppresses cancellation too, even for an authenticated old watch',async()=>{
 const x=obs(),input=initial(x),watch=planMasterPhone(input).notices[0];
 const r=await publishMasterPhone({...input,now:base+20*MIN,primaryRows:[row(watch,input.now)],observations:[{...x,state:'EXPIRED'}],publish:async()=>assert.fail('never publish an unconfirmed status')});
 assert.equal(r.sent,0);assert.equal(r.suppressed,1);assert.equal(r.failed,0);
});
