import test from 'node:test';
import assert from 'node:assert/strict';
import {cycle,cycleDecision,cycleJournal,cycleStatus} from '../lib/bingx-cycle-preview.mjs';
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
