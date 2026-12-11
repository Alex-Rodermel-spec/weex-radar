import test from 'node:test';
import assert from 'node:assert/strict';
import {cycle,cycleDecision,cycleJournal,cycleStatus,cycleLatest,immutable} from '../lib/bingx-cycle-preview.mjs';
const at=Date.parse('2026-12-08T18:50:00Z'),now=at+30000,token='t'.repeat(40);
const env={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'research/bingx-market-adapter-20261208',BINGX_PHONE_TEST_TOKEN:token};
const row=(gate='NOT_DIRECTIONAL',stamp=now)=>({symbol:'BTCUSDT',status:'OK',observedAt:stamp,evidence:{five:{closeTime:at,close:47549}},confirmation:{gate,direction:gate==='PHONE_LONG_SHORT'?'LONG':null},observationDirection:'SHORT'});
function memory(){
 const m=new Map();let sends=0;
 const write=async(p,v)=>{if(m.has(p))throw Error('conflict');m.set(p,v);};
 const read=async p=>m.has(p)?{stream:new Response(m.get(p)).body}:null;
 const fetchImpl=async()=>{sends++;throw Error('Unexpected send');};
 return {write,read,fetchImpl,get sends(){return sends;}};
}
test('Minute observation never consumes a later confirmed candle ID',async()=>{
 const m=memory(),a=await cycleJournal({row:row(),symbol:'BTCUSDT',...m});
 const b=await cycleJournal({row:row('PHONE_LONG_SHORT',at+70000),symbol:'BTCUSDT',...m});
 assert.notEqual(a.value.id,b.value.id);assert.equal(a.value.status,'OBSERVATION');assert.equal(b.value.status,'CONFIRMED');
 const c=await cycleJournal({row:row('PHONE_LONG_SHORT',at+80000),symbol:'BTCUSDT',...m});
 assert.equal(c.reused,true);assert.equal(c.value.id,b.value.id);
 const d=await cycleStatus('BTCUSDT',at,{read:m.read,now:at+90000});
 assert.equal(d.id,b.value.id);assert.equal(d.journalVerified,true);
 assert.equal(await cycleStatus('BTCUSDT',at,{read:m.read,now:at+181000}),null);
});
test('Unauthenticated cycle is blocked and authorized shadow cycle cannot publish',async()=>{
 const m=memory();let scans=0;const calculate=async()=>{scans++;return [row('PHONE_LONG_SHORT')];};
 const args={calculate,env,clock:()=>now,...m};
 const x=await cycle(args);assert.equal(x.state,'BLOCKED_AUTH_OR_ENV');assert.equal(scans,0);
 const y=await cycle({...args,authorization:'Bearer '+token});
 assert.equal(y.state,'JOURNALED_SHADOW');assert.equal(y.results[0].journalVerified,true);
 assert.equal(y.results[0].delivery,'NOT_ENABLED');assert.equal(m.sends,0);assert.equal(y.deliveryEnabled,false);
});
test('Reject open/future candle identity',()=>{
 assert.throws(()=>cycleDecision({...row(),observedAt:at-1},'BTCUSDT'),/CLOSED_CONTEXT/);
});

test('Scheduled snapshot has the exact closed candle, persisted IDs and is read without a scan',async()=>{
 const m=memory(),x=row();
 x.evidence={closedOnly:true,sameExchangeTimeframeCloseMatched:true,five:{time:at-300000,closeTime:at,open:47500,high:47600,low:47400,close:47549,volume:12}};
 const args={calculate:async()=>[x],env,clock:()=>now,...m,authorization:'Bearer '+token,scheduledAt:at,shard:0};
 const a=await cycle(args);assert.equal(a.manifestVerified,true);assert.equal(a.source,'SERVER_CRON');assert.equal(a.results[0].candle.close,47549);
 const b=await cycle({...args,calculate:async()=>{throw Error('must not rescan')}});
 assert.equal(b.reused,true);assert.equal(b.results[0].id,a.results[0].id);
 const d=await cycleLatest(now,{read:m.read});assert.equal(d.latest.rows[0].id,a.results[0].id);assert.equal(d.latest.shards,1);assert.equal(d.latest.deliveryEnabled,false);
 const e=await cycle({...args,scheduledAt:at-300000});assert.equal(e.state,'INVALID_SCHEDULE_SLOT');
});
test('Only acknowledged phone receipt and real confirmed live decision can trigger market relay, once',async()=>{
 const m=memory(),topic='wr-'+'f'.repeat(32),ack='smoke-id';
 await m.write('bingx/research/e2e/20261208-btc-phone-01/receipt.json',JSON.stringify({relayAccepted:true,configuredPhoneTopicUsed:true,ntfyId:ack}));
 const x=row('PHONE_LONG_SHORT');x.evidence={closedOnly:true,sameExchangeTimeframeCloseMatched:true,five:{time:at-300000,closeTime:at,open:47500,high:47600,low:47400,close:47549,volume:12}};
 let sends=0;
 const fetchImpl=async(url,o)=>{sends++;const b=JSON.parse(o.body);assert.match(b.title,/BTCUSDT LONG/);assert.match(b.message,/MEGA\/FOLLOWER\/NEWS/);return new Response(JSON.stringify({...b,event:'message',id:'market-id',time:Math.floor(now/1000)}));};
 const args={calculate:async()=>[x],verifyBeforePush:async()=>({...x,quoteFresh:true}),env:{...env,BINGX_NTFY_TEST_TOPIC:topic,BINGX_SHADOW_MARKET_ENABLED:'1',BINGX_PHONE_ACK_ID:ack},clock:()=>now,...m,fetchImpl,authorization:'Bearer '+token,scheduledAt:at,shard:0};
 const a=await cycle(args);assert.equal(a.results[0].delivery,'RELAY_ACCEPTED');assert.equal(a.results[0].ntfyId,'market-id');assert.equal(a.results[0].marketAlert,true);assert.equal(a.results[0].phoneVerified,false);
 const b=await cycle(args);assert.equal(b.results[0].id,a.results[0].id);assert.equal(b.results[0].ntfyId,'market-id');assert.equal(sends,1);
});


test('readback transient missing/mismatch retries read only, immutable content never rewritten',async()=>{
 let writes=0,reads=0,waits=0,saved=null;const value={id:'a',price:1};
 const r=await immutable('x',value,async(p,v)=>{writes++;saved=v},async(p,o)=>{assert.equal(o.useCache,false);reads++;return reads===1?null:reads===2?{stream:new Response(JSON.stringify({id:'wrong'})).body}:{stream:new Response(saved).body}},{wait:async()=>{waits++}});
 assert.deepEqual(r.value,value);assert.equal(writes,1);assert.equal(reads,3);assert.equal(waits,2);
 await assert.rejects(immutable('x',value,async()=>{},async()=>({stream:new Response('{"id":"wrong"}').body}),{wait:async()=>{}}),/READBACK_MISMATCH/);
});
test('scheduled retry across minute keeps first decision and diagnostic, never creates a new confirmation',async()=>{
 const m=memory(),x=row();x.evidence={closedOnly:true,sameExchangeTimeframeCloseMatched:true,five:{time:at-300000,closeTime:at,open:47500,high:47600,low:47400,close:47549,volume:12}};x.confirmation={gate:'NOT_REVIEW_APPROVED',direction:'SHORT',advisor:'WAIT',advisorReason:'Недавний ложный пробой'};x.radar={stage:'test'};
 const a=await cycleJournal({row:x,symbol:'BTCUSDT',scheduledAt:at,...m});
 const b=await cycleJournal({row:{...x,observedAt:at+70000,confirmation:{gate:'PHONE_LONG_SHORT',direction:'LONG'}},symbol:'BTCUSDT',scheduledAt:at,...m});
 assert.equal(b.reused,true);assert.equal(b.value.id,a.value.id);assert.equal(b.value.status,'OBSERVATION');assert.equal(b.value.diagnostic.advisorReason,'Недавний ложный пробой');assert.equal(m.sends,0);
});
