import test from 'node:test';
import assert from 'node:assert/strict';
import {breakoutAnchor,collectScenarioMinute,windowChecks,summarizeWindow,reconcileWindow,scenarioJournal} from '../lib/bingx-scenario-lineage.mjs';
const M=60000,F=5*M,target=1796809500000,symbol='BTCUSDT';
const bars=Array.from({length:13},(_,i)=>{const time=target-(13-i)*F;return {time,closeTime:time+F,open:100,high:101+i,low:98,close:100,volume:10}});
const early={state:'SETUP',direction:'LONG',method:'EMA_PULLBACK_RECLAIM',structural:98,reference:100};
const fake=()=>{const m=new Map();return {m,write:async(p,v)=>{if(m.has(p))throw Error('exists');m.set(p,v)},read:async p=>m.has(p)?{stream:new Response(m.get(p)).body}:null}};
test('stable exact 12-bar scenario ID; range/time change cannot link',()=>{
 const a=breakoutAnchor(symbol,'LONG',target,bars);assert.equal(a.level,112);assert.equal(a.id,breakoutAnchor(symbol,'LONG',target,bars).id);
 assert.notEqual(a.id,breakoutAnchor(symbol,'SHORT',target,bars).id);
 const changed=bars.map((b,i)=>i===0?{...b,volume:11}:b);assert.notEqual(a.id,breakoutAnchor(symbol,'LONG',target,changed).id);
});
test('prospective minute records survive collector restart, retries do not duplicate; exact confirmation/cancellation',async()=>{
 const store=fake(),call=async t=>collectScenarioMinute({symbol,shard:0,clock:()=>t+2000,calculate:async()=>({closedAt:t,five:bars.slice(0,-1),early}),...store});
 const a=await call(target-3*M),b=await call(target-2*M),retry=await call(target-2*M);assert.equal(a.check.early.id,b.check.early.id);assert.deepEqual(b.check,retry.check);
 const checks=await windowChecks(symbol,target,store.read),w=summarizeWindow(symbol,target,checks,null);assert.equal(w.scenarios.length,1);assert.equal(w.scenarios[0].checks,2);assert.equal(w.coverage.checked,2);assert.equal(w.coverage.missing,3);
 const decision={symbol,exchange:'BingX',source:'SERVER_CRON',scheduledAt:target,candleCloseTime:target,status:'CONFIRMED',direction:'LONG',observedAt:target+5000,id:'radar-id',gate:'PHONE_LONG_SHORT',candle:bars.at(-1)};
 const r=reconcileWindow({symbol,target,checks,decision,five:bars,now:target+M});assert.equal(r.outcomes[0].id,a.check.early.id);assert.equal(r.outcomes[0].status,'CONFIRMED');assert.equal(r.outcomes[0].leadSeconds,183);assert.equal(r.marketPush,false);
 const cancel=reconcileWindow({symbol,target,checks,decision:{...decision,status:'OBSERVATION',gate:'NOT_DIRECTIONAL'},five:bars,now:target+M});assert.equal(cancel.outcomes[0].status,'CANCELLED');assert.equal(cancel.outcomes[0].reason,'NOT_DIRECTIONAL');
 assert.throws(()=>reconcileWindow({symbol,target,checks,decision,five:bars.map((x,i)=>i===0?{...x,volume:11}:x),now:target+M}),/ANCHOR_CHANGED/);
 const missing=reconcileWindow({symbol,target,checks:checks.map(x=>({...x,early:null})),decision,five:bars,now:target+M});assert.equal(missing.radarWithoutEarly,false);assert.equal(missing.radarCoverageUnknown,true);
 const full=checks.map(x=>({...x,status:'CHECKED',early:null}));assert.equal(reconcileWindow({symbol,target,checks:full,decision,five:bars,now:target+M}).radarWithoutEarly,true);
 const view=await scenarioJournal({symbol,target,clock:()=>target+M,read:store.read});assert.equal(view.windows[0].scenarios[0].id,a.check.early.id);assert.equal(view.ordersSent,0);
});
test('late EARLY never counts as foresight; no setup and API error separate',async()=>{
 const store=fake(),t=target-M;
 const a=await collectScenarioMinute({symbol,shard:0,clock:()=>t+2000,calculate:async()=>{throw Error('BINGX_100410')},...store});assert.equal(a.check.status,'UNAVAILABLE');
 const checks=await windowChecks(symbol,target,store.read);assert.equal(summarizeWindow(symbol,target,checks,null).coverage.unavailable,1);
 const anchor=breakoutAnchor(symbol,'LONG',target,bars),decision={symbol,exchange:'BingX',source:'SERVER_CRON',scheduledAt:target,candleCloseTime:target,status:'CONFIRMED',direction:'LONG',observedAt:target+5000,id:'radar-id',gate:'PHONE_LONG_SHORT',candle:bars.at(-1)};
 const late=checks.map((x,i)=>i===0?{minute:target-F,status:'CHECKED',early:anchor,detectedAt:target-F+2000,verifiedAt:target+6000}:x);
 const r=reconcileWindow({symbol,target,checks:late,decision,five:bars,now:target+M});assert.equal(r.outcomes[0].status,'LATE_UNVERIFIED');assert.equal(r.outcomes[0].leadSeconds,null);
});

test('terminal reconciliation writes one durable same-ID outcome from original RADAR manifest and decision; restart reads it',async()=>{
 const store=fake(),call=async(t,five,e)=>collectScenarioMinute({symbol,shard:0,clock:()=>t+2000,calculate:async()=>({closedAt:t,five,early:e}),...store});
 const first=await call(target-3*M,bars.slice(0,-1),early);
 const decision={symbol,exchange:'BingX',source:'SERVER_CRON',scheduledAt:target,candleCloseTime:target,status:'CONFIRMED',direction:'LONG',observedAt:target+5000,id:'radar-fixture-1',gate:'PHONE_LONG_SHORT',candle:bars.at(-1)};
 const base='bingx/research/cycle/v1/';
 store.m.set(base+'scheduled/'+target+'/0.json',JSON.stringify({source:'SERVER_CRON',scheduledAt:target,shard:0,results:[{...decision,journalVerified:true}]}));
 store.m.set(base+decision.id+'/decision.json',JSON.stringify(decision));
 const r=await call(target+M,bars,{state:'NO_SETUP',reason:'NO_LOCAL_TRIGGER'});
 assert.equal(r.reconciliation[0].status,'RECORDED');assert.equal(r.reconciliation[0].outcomes[0].id,first.check.early.id);
 const restored=await scenarioJournal({symbol,target,clock:()=>target+2*M,read:store.read});
 const w=restored.windows[0];assert.equal(w.scenarios[0].status,'CONFIRMED');assert.equal(w.scenarios[0].radarDecisionId,decision.id);assert.equal(w.counts.lead60,1);
 await call(target+2*M,bars,{state:'NO_SETUP',reason:'NO_LOCAL_TRIGGER'});
 assert.equal([...store.m.keys()].filter(k=>k.includes('/radar/'+target+'.json')).length,1);
 const future=await scenarioJournal({symbol,target:target+F,clock:()=>target+2*M+2000,read:store.read});
 assert.equal(future.windows[0].coverage.pending,2);assert.equal(future.windows[0].coverage.checked,2);assert.equal(future.windows[0].coverage.missing,1);
});
