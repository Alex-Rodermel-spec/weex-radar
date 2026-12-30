import test from 'node:test';
import assert from 'node:assert/strict';
import {recorder426,writeOpportunity426,validJournal426,recording426,recordingWindow426,recordingStatus426,opportunityWriteDeadline426,opportunityPath426} from '../lib/opportunity-ledger-426.mjs';
import {matureHour426,matureOpportunity426,runOutcomeHour426} from '../lib/opportunity-outcomes-426.mjs';
import {create420,step420} from '../lib/paper-epoch-420.mjs';
import {stepCanonicalTiming} from '../lib/canonical-timing.mjs';
const M=60000,T=1797895200000,NOW=T+500,S='BTCUSDT',FIRST=T+M;
const bar=(t,o=100,h=100.1,l=99.9,c=100)=>({t,o,h,l,c});
const plan={id:'a',originId:'a',sources:['FORECAST','FOLLOWER'],lineage:['a','b'],symbol:S,d:1,key:'CRYPTO/LONG',first:FIRST,checkFrom:T,observedAt:NOW,level:100,stop:99.8,take1:102,target:104,cost:26,spreadBps:0};
const life={slot:T,observedAt:NOW,records:{a:{id:'a',symbol:S,direction:'LONG',firstSeenAt:NOW,state:'WAIT_ENTRY_CHECK',commonState:'READY',entryAt:FIRST}}};
const timing={slot:T,pending:[plan]};
const empty=()=>create420(T,{sha256:'synthetic'});
const rec=(t=T)=>recorder426(t,'615a14b');
const writeStore=()=>{const map=new Map();return {map,write:async(k,v,o)=>{assert.equal(o.access,'private');assert.equal(o.allowOverwrite,false);if(map.has(k))throw Error('already exists');map.set(k,v);},read:async k=>map.has(k)?{stream:new Response(map.get(k)).body}:null};};
test('journal disabled by default, flags do not affect decisions or balances',()=>{
 assert.equal(recording426({VERCEL_ENV:'production'}),false);assert.equal(recording426({VERCEL_ENV:'preview',WEEX_LEARN_426_RECORD:'true'}),false);
 const a=step420(empty(),timing,life,[],T,NOW,true);
 const j=rec(),b=step420(empty(),timing,life,[],T,NOW,true,j.emit);
 assert.deepEqual(a,b);assert.equal(j.finish().events[0].decision,'PENDING');
 const broken=step420(empty(),timing,life,[],T,NOW,true,()=>{throw Error('journal failure');});
 assert.deepEqual(a,broken);
});
test('recording needs exact owner window and stops on first expired minute without writes',()=>{
 const end=T+7*24*60*M,env={VERCEL_ENV:'production',WEEX_LEARN_426_RECORD_WINDOW:`${T}:${end}`};
 assert.deepEqual(recordingWindow426(env),{start:T,end});
 assert.equal(recording426(env,T-M,T-1),false);
 assert.equal(recording426(env,T,T-1),false);
 assert.equal(recording426(env,T,T),true);
 assert.equal(recording426(env,end-M,end-1),true);
 assert.equal(recording426(env,end-M,end),false);
 assert.equal(recording426(env,end,end),false);
 assert.equal(recording426(env,T+1,T+1),false);
 assert.equal(recording426(env,T+M,T),false);
 assert.equal(recording426(env,T,NaN),false);
 assert.equal(recording426({VERCEL_ENV:'production',WEEX_LEARN_426_RECORD:'true'},T,T),false);
 assert.equal(recording426({...env,VERCEL_ENV:'preview'},T,T),false);
 assert.equal(recording426({...env,WEEX_LEARN_426_RECORD:'false'},T,T),false);
 for(const window of [`${T}:${end+M}`,`${T}:${T}`,`${T}:${T+1}`,`${T}:${T-M}`,'true','2099-01-01',`${T}:${end}:extra`]){
  assert.equal(recording426({...env,WEEX_LEARN_426_RECORD_WINDOW:window},T,T),false);
 }
 assert.equal(recordingStatus426(env,T-1).state,'SCHEDULED');
 const status=recordingStatus426(env,T);
 assert.equal(status.state,'ACTIVE');assert.equal(status.maximumSlots,10080);assert.equal(status.maximumBytes,5160960000);assert.equal(status.evaluateEnabled,false);assert.equal(status.ordersSent,0);
 assert.equal(recordingStatus426(env,end).state,'EXPIRED');
 assert.equal(recordingStatus426({...env,WEEX_LEARN_426_RECORD:'false'},T).state,'DISABLED');
});
test('recorded shadow refusal after halt does not reset or bypass ledger',()=>{
 const s=empty();s.active.halt='TOTAL_DRAWDOWN';const j=rec();j.emit('TIMING','PLAN_READY',plan);
 const out=step420(s,timing,life,[],T,NOW,true,j.emit);
 assert.equal(out.active.halt,'TOTAL_DRAWDOWN');assert.equal(out.active.balance,s.active.balance);assert.deepEqual(out.active.history,s.active.history);assert.equal(out.active.pending.length,0);
 assert.equal(j.finish().events.find(e=>e.stage==='PAPER').reason,'RISK_HALT');
});
test('late committed checkpoint keeps original journal slot across minute boundary within invocation budget',async()=>{
 const env={VERCEL_ENV:'production',WEEX_LEARN_426_RECORD_WINDOW:`${T}:${T+7*24*60*M}`};
 const start=T+50000,data=rec().finish();
 for(const now of [T+57528,T+62000]){
  const s=writeStore();
  const deadline=opportunityWriteDeadline426(env,T,start,now);
  assert.equal(deadline,start+34000);
  const result=await writeOpportunity426(data,{...s,deadline,clock:()=>now});
  assert.equal(result.state,'SAVED');
  assert.equal(result.slot,T);
  assert.equal((await writeOpportunity426(data,{...s,deadline,clock:()=>now})).state,'ALREADY_EXISTS');
  assert.deepEqual([...s.map.keys()],[opportunityPath426(T)]);
 }
 const late=writeStore(),now=start+34000;
 assert.equal((await writeOpportunity426(data,{...late,deadline:opportunityWriteDeadline426(env,T,start,now),clock:()=>now})).state,'TIME_BUDGET');
 assert.equal(late.map.size,0);
});
test('late journal never extends the owner window, writes after expiry or aliases another slot',async()=>{
 const end=T+7*24*60*M,slot=end-M,start=end-10000;
 const env={VERCEL_ENV:'production',WEEX_LEARN_426_RECORD_WINDOW:`${T}:${end}`};
 const s=writeStore(),now=end-499,data=rec(slot).finish();
 assert.equal(opportunityWriteDeadline426(env,slot,start,now),end);
 assert.equal((await writeOpportunity426(data,{...s,deadline:end,clock:()=>now})).state,'TIME_BUDGET');
 assert.equal(s.map.size,0);
 for(const [e,t,b,n] of [[env,slot,start,end],[env,slot,start,end+1],[env,end,start,end],[env,slot,start,start-1],[env,slot,slot-M,start],[env,slot,NaN,start],[{...env,VERCEL_ENV:'preview'},slot,start,start],[{...env,WEEX_LEARN_426_RECORD:'false'},slot,start,start]])assert.equal(opportunityWriteDeadline426(e,t,b,n),null);
});
test('early no-plan and conflicting directions are recorded, not traded',()=>{
 const j=rec();j.canonical({inputSlot:T,decisions:[{symbol:S,rawCount:2,validCount:2,state:'NOT_READY',reasons:['DIRECTION_CONFLICT'],lineage:['one','two'],sources:['FORECAST','RADAR']}]});
 const r={...life.records.a,firstSeenAt:NOW,sources:['FORECAST'],lineage:['one']};
 const t=stepCanonicalTiming(null,{records:{a:r}},[],T,NOW,null,{record426:j.emit});
 assert.equal(t.pending.length,0);const e=j.finish().events;
 assert.equal(e.length,2);assert.equal(e[0].reason,'DIRECTION_CONFLICT');assert.equal(e[1].reason,'MARKET_SNAPSHOT_UNAVAILABLE');
 assert.deepEqual(e[1].lineage,['one']);assert.equal(matureOpportunity426(e[1],null).state,'NO_PLAN');
});
test('immutable journal deduplicates same event, isolates storage errors, detects corruption',async()=>{
 const j=rec(),s=writeStore();j.emit('TIMING','PLAN_READY',plan);j.emit('TIMING','PLAN_READY',plan);const data=j.finish({halt:'TOTAL_DRAWDOWN'});
 assert.equal(data.events.length,2);assert.ok(validJournal426(data,T));assert.equal(data.events[1].plannedAt,FIRST);
 const args={...s,deadline:NOW+3000,clock:()=>NOW};
 assert.equal((await writeOpportunity426(data,args)).state,'SAVED');
 assert.equal((await writeOpportunity426(data,args)).state,'ALREADY_EXISTS');assert.equal(s.map.size,1);
 assert.equal((await writeOpportunity426({...data,halt:null},args)).state,'INVALID');
 assert.equal((await writeOpportunity426(data,{...args,deadline:NOW})).state,'TIME_BUDGET');
 assert.equal((await writeOpportunity426(data,{...args,write:async()=>{throw Error('storage error');}})).state,'STORAGE_UNAVAILABLE');
});
test('mature hour preserves coverage gaps, marks paths with missing bars, not zero profit',()=>{
 const j=rec();j.emit('TIMING','PLAN_READY',plan);
 const data=j.finish({decision:{state:'OBSERVED'}});
 const candles=Array.from({length:240},(_,i)=>bar(FIRST+i*M));
 const good=matureHour426(T,[data],[{slot:T+300*M,rows:[{symbol:S,closedBars:candles}]}]);
 assert.equal(good.state,'PARTIAL');assert.equal(good.missingSlots.length,59);assert.equal(good.counts.OK,1);assert.equal(good.outcomes[0].netBeforeFunding,null);
 const missing=matureHour426(T,[data],[{slot:T+300*M,rows:[{symbol:S,closedBars:candles.slice(1)}]}]);
 assert.equal(missing.counts.MISSING,1);assert.equal(missing.outcomes[0].netBeforeFunding,null);
 const conflict=matureHour426(T,[data],[{slot:T+300*M,rows:[{symbol:S,closedBars:candles}]},{slot:T+301*M,rows:[{symbol:S,closedBars:[bar(FIRST,100,101)]}]}]);
 assert.equal(conflict.counts.MISSING,1);
});
test('hourly job cannot run without both flags',async()=>{
 const no=await runOutcomeHour426({env:{VERCEL_ENV:'production'},read:()=>assert.fail('read'),write:()=>assert.fail('write')});assert.equal(no.state,'DISABLED');
 const env={VERCEL_ENV:'production',WEEX_LEARN_426_RECORD_WINDOW:`${T}:${T+7*24*60*M}`};
 const recordOnly=await runOutcomeHour426({now:T+5*M,env,read:()=>assert.fail('read'),write:()=>assert.fail('write')});assert.equal(recordOnly.state,'DISABLED');
 const expired=await runOutcomeHour426({now:T+7*24*60*M,env:{...env,WEEX_LEARN_426_EVALUATE:'true'},read:()=>assert.fail('read'),write:()=>assert.fail('write')});assert.equal(expired.state,'DISABLED');
});
test('a later SHORT conflicts with earlier LONG canonical lifecycle without erasing its identity',async()=>{
 const {stepCanonicalLifecycle}=await import('../lib/canonical-decision.mjs');
 const row={symbol:S,at:T,sessionPreference:'IN_MODEL_SESSION'};
 const old=stepCanonicalLifecycle(null,{decisions:[{symbol:S,id:'external-long',direction:'LONG',entryAt:T+2*M,state:'CANDIDATE_WATCH',sources:['FORECAST'],lineage:['long']} ]},[row],T,NOW);
 const before=Object.values(old.records)[0],next=stepCanonicalLifecycle(old,{decisions:[{symbol:S,id:'external-short',direction:'SHORT',entryAt:T+3*M,state:'CANDIDATE_WATCH',sources:['FORECAST'],lineage:['short'],reasons:[]} ]},[],T+M,T+M+500);
 assert.equal(next.records[before.id].state,'CANCELLED');assert.equal(next.records[before.id].exitReason,'COMMON_SIGNAL_CONFLICT');
 const j=rec(T+M);j.lifecycle(old,next);const e=j.finish().events[0];assert.equal(e.id,before.id);assert.equal(e.reason,'COMMON_SIGNAL_CONFLICT');assert.deepEqual(e.lineage,['long']);
});
