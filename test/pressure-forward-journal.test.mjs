import test from 'node:test';
import assert from 'node:assert/strict';
import {collectPressureMarkets,PRESSURE_POLICY,freezePressureRows,mergePressureJournal,summarizePressureJournal} from '../lib/pressure-forward-journal.mjs';
import {pressureTopic,publishPressureObservations,pressureObservation} from '../lib/pressure-phone.mjs';
import {encryptJournal,decryptJournalArchive} from '../lib/journal-core.mjs';
const m=60000,at=Date.UTC(2026,11,5,21),now=at+3000,symbol='ETHUSDT';
const snap={at,price:100,buy5:70,deltaPp:20,priceMove5Bps:5,sign:1,state:'WEAK_PRICE_RESPONSE',accelerating:true};
const make=(t,oi,prev=[])=>freezePressureRows(new Map([[symbol,{...snap,at:t}]]),new Map([[symbol,{contracts:oi,at:t+1000}]]),prev,t+3000);
test('freeze real OI changes only between actual captured samples; no future data',()=>{
 const a=make(at,1000),b=make(at+20*m,1100,a);
 assert.equal(a.length,1);assert.equal(a[0].oiChangePct,null);
 assert.equal(b[0].oiChangePct,10);assert.equal(b[0].oiElapsedMinutes,20);
 assert.equal(make(at+5*m,1100,a)[0].oiChangePct,null);
 assert.equal(freezePressureRows(new Map([[symbol,{...snap,at:at+m}]]),new Map(),[],now).length,0);
});
test('outcomes require full post-receipt minutes, unchanged when replayed; costs charged',()=>{
 const a=make(at,1000);
 const start=at+m,bars=Array.from({length:15},(_,i)=>({time:start+i*m,closeTime:start+(i+1)*m,open:100,close:101}));
 const t=at+17*m,scored=mergePressureJournal(a,a,new Map([[symbol,bars]]),t);
 assert.equal(scored.added,0);assert.equal(scored.updated,4);assert.deepEqual(scored.rows[0].moves,[100,100,100,100]);
 assert.equal(summarizePressureJournal(scored.rows,t).all.flow[15].meanNetProxyBps,74);
 assert.equal(mergePressureJournal(a,[],new Map([[symbol,bars.slice(1)]]),t).updated,0);
 assert.equal(mergePressureJournal(scored.rows,[],new Map(),t).updated,0);
});
test('archive is backward compatible and pressure receipts are encrypted',()=>{
 const env={PUSH_CRON_KEY:'test-key-at-least-twenty-chars',NTFY_TOPIC:'test-topic-at-least-sixteen'};
 const a=make(at,1000);
 const e=encryptJournal([],env,[],[],[],[],[],[],null,null,a,true);
 const d=decryptJournalArchive(e,env);assert.deepEqual(d.pressureRows,a);assert.equal(d.pressurePhoneSetup,true);
 assert.equal(decryptJournalArchive(encryptJournal([],env),env).pressureRows,undefined);
});
test('separate observation only, never primary entry and dedup by receipt',async()=>{
 const env={VERCEL_ENV:'production',NTFY_TOPIC:'test-topic-at-least-sixteen'},rows=make(at,1000),calls=[];
 const fetchImpl=async()=>({ok:true,text:async()=>''});
 const publish=async(topic,msg)=>{calls.push({topic,msg})};
 const r=await publishPressureObservations({rows,env,now,fetchImpl,publish});
 assert.equal(r.setup,true);assert.equal(r.sent,1);assert.equal(calls.length,2);
 assert.equal(calls[0].topic,env.NTFY_TOPIC);assert.equal(calls[1].topic,pressureTopic(env));assert.notEqual(calls[1].topic,env.NTFY_TOPIC);
 assert.match(calls[1].msg.message,/НЕ ВХОДИТЬ/);
 assert.equal(pressureObservation(rows,now+180000),null);
 const dup=await publishPressureObservations({rows,env,setup:true,now,publish,fetchImpl:async()=>({ok:true,text:async()=>JSON.stringify({event:'message',topic:pressureTopic(env),sequence_id:calls[1].msg.sequenceId})})});
 assert.equal(dup.sent,0);
});

test('all 31 active markets get OI; only 15 additional candle feeds; no CAD',async()=>{
 const calls=[];let active=0,peak=0;
 const t=at+3000;
 const raw=Array.from({length:20},(_,i)=>[at-(20-i)*m,'100','101','99','100','10',at-(19-i)*m-1,'1000',10,'7']);
 const data=await collectPressureMarkets({now:t,clock:()=>t,fetchImpl:async url=>{
  active++;peak=Math.max(peak,active);const u=new URL(url),symbol=u.searchParams.get('symbol');calls.push(u);
  await Promise.resolve();active--;
  const payload=u.pathname.endsWith('openInterest')?{symbol,time:t-1000,openInterest:'1000'}:raw;
  return {ok:true,text:async()=>JSON.stringify(payload)};
 }});
 assert.equal(PRESSURE_POLICY.expectedMarkets,31);assert.equal(calls.length,46);assert.equal(data.oi.size,31);
 assert.equal(data.candles.size,15);assert.equal(data.snapshots.size,15);assert.ok(peak<=8);
 assert.equal(calls.some(u=>u.searchParams.get('symbol')==='CADUSDT'),false);
 const all=new Map(PRESSURE_POLICY.oiMarkets.map(symbol=>[symbol,snap]));
 const rows=freezePressureRows(all,data.oi,[],t);
 assert.equal(rows.length,31);assert.equal(mergePressureJournal([],rows,new Map(),t).rows.length,31);
 const coverage=summarizePressureJournal(rows,t).marketCoverage;
 assert.equal(coverage.length,31);assert.equal(coverage.every(x=>x.oiSnapshots===1),true);
 assert.equal(coverage.find(x=>x.symbol==='CSCOUSDT').observations,1);
});
test('failed extra market or OI remains missing and does not erase healthy observations',async()=>{
 const t=at+3000;
 const d=await collectPressureMarkets({now:t,clock:()=>t,fetchImpl:async url=>{
  const u=new URL(url),symbol=u.searchParams.get('symbol');
  if(symbol==='CSCOUSDT'||!u.pathname.endsWith('openInterest'))return {ok:false};
  return {ok:true,text:async()=>JSON.stringify({symbol,time:t-1000,openInterest:'100'})};
 }});
 assert.equal(d.oi.size,30);assert.equal(d.oi.has('CSCOUSDT'),false);assert.equal(d.snapshots.size,0);
});
