import test from 'node:test';
import assert from 'node:assert/strict';
import {ASTRA417,ASTRA417_CURRENT,continuousReview417,readContinuous417,publicContinuous417,astraEvidence417,astraMaterial417} from '../lib/astra-continuous-417.mjs';
const M=60000,H=60*M,D=24*H,T=Date.UTC(2026,11,21),at=h=>T+h*H+55*M;
const daily=t=>'legacy/daily/'+Math.floor(t/D),incident=t=>'legacy/incident/'+Math.floor(t/D);
function batch(now,n=10,bad=false){return {slot:now-M,unifiedPilot:{history:Array(n).fill(null),bad},entryExit370:{phase:'TRAIN',since:T,resolved:n*10},dynamicDesk:{execution397:{phase:'TRAIN',phaseStart:T,arms:{BASE_30:{stats:{trades:n}}}}}};}
function fixture({outcome='REVIEW_RECEIVED',failCurrent=false}={}){
 const files=new Map(),paid=[];
 const read=async p=>files.has(p)?{stream:new Response(files.get(p)).body}:null;
 const write=async(p,v,opts)=>{if(p===ASTRA417_CURRENT&&failCurrent)throw Error('POINTER_DOWN');if(!opts.allowOverwrite&&files.has(p))throw Error('EXISTS');files.set(p,v);};
 const briefFor=b=>({phase:'TRAIN',sourceSlot:b.slot,rows:[{n:b.unifiedPilot.history.length}]});
 const incidentFor=p=>({incident:p.bad,hour:{losses:3,net:-.7},notes:'model only'});
 const runModel=async x=>{paid.push(x);return {...x.stub,state:outcome,at:x.now,sourceSlot:x.batch.slot,model:'openai/gpt-6.3-astra',requests:1,usage:{total:100},...(outcome==='REVIEW_RECEIVED'?{review:{finding:'test',limitation:'model',nextTest:'compare'}}:{})};};
 const run=(b,now,overrides={})=>continuousReview417(b,now,{token:'test-not-a-real-token',enabled:true,read,write,briefFor,incidentFor,runModel,legacyDailyPath:daily,legacyIncidentPath:incident,...overrides});
 return {files,paid,read,write,run,briefFor};
}
test('checks every hour, caps normal reviews to three UTC windows and reserves one incident',async()=>{
 const f=fixture();
 assert.equal((await f.run(batch(at(0)),at(0))).state,'REVIEW_RECEIVED');
 assert.equal((await f.run(batch(at(1),15),at(1))).state,'REGULAR_WINDOW_USED');
 assert.equal((await f.run(batch(at(8),16),at(8))).state,'REVIEW_RECEIVED');
 assert.equal((await f.run(batch(at(9),17,true),at(9))).state,'REVIEW_RECEIVED');
 assert.equal(f.paid.at(-1).cadence,'incident');
 assert.equal((await f.run(batch(at(10),30,true),at(10))).state,'INCIDENT_QUOTA_USED');
 assert.equal((await f.run(batch(at(16),30),at(16))).state,'REVIEW_RECEIVED');
 assert.equal(f.paid.length,4);
 assert.equal((await f.run(batch(at(17),45),at(17))).requests,0);
 const c=await readContinuous417(f.read),v=publicContinuous417(c,at(17)+M);
 assert.equal(v.normalAttemptsUsed,3);assert.equal(v.incidentAttemptsUsed,1);assert.equal(v.ordersSent,0);assert.equal(v.automaticPromotion,false);
 assert.equal(v.nextCheckAt,at(18));assert.equal(v.projectBudgetUSD,5);
});
test('unchanged evidence is not paid again merely because the source timestamp changed',async()=>{
 const f=fixture();await f.run(batch(at(0),10),at(0));
 assert.equal((await f.run(batch(at(8),10),at(8))).state,'NO_MATERIAL_CHANGE');
 assert.equal(f.paid.length,1);
 assert.equal((await f.run(batch(at(9),15),at(9))).state,'REVIEW_RECEIVED');
 assert.equal(f.paid.length,2);
});
test('concurrent invocation and lost mutable pointer cannot double bill a reserved window',async()=>{
 const f=fixture();const x=await Promise.all([f.run(batch(at(0)),at(0)),f.run(batch(at(0)),at(0))]);assert.equal(f.paid.length,1);assert.equal(x.reduce((n,r)=>n+r.requests,0),1);
 const g=fixture({failCurrent:true});assert.equal((await g.run(batch(at(0)),at(0))).state,'CONTROL_WRITE_FAILED');
 const skipped=await g.run(batch(at(1),20),at(1));assert.equal(skipped.state,'CONTROL_WRITE_FAILED');assert.equal(skipped.previousState,'QUOTA_USED_OR_LOCK_UNAVAILABLE');assert.equal(skipped.requests,0);assert.equal(g.paid.length,1);
});
test('old daily and emergency reservations count toward the cutover day quota',async()=>{
 const f=fixture();f.files.set(daily(at(0)),JSON.stringify({at:at(0)}));f.files.set(incident(at(0)),JSON.stringify({at:at(3)}));
 assert.equal((await f.run(batch(at(1)),at(1))).state,'REGULAR_WINDOW_USED');
 assert.equal((await f.run(batch(at(8),15),at(8))).state,'REVIEW_RECEIVED');
 assert.equal((await f.run(batch(at(9),20,true),at(9))).state,'INCIDENT_QUOTA_USED');
 assert.equal((await f.run(batch(at(16),30),at(16))).state,'REVIEW_RECEIVED');
 assert.equal(f.paid.length,2);const v=publicContinuous417(await readContinuous417(f.read),at(16));assert.equal(v.normalAttemptsUsed,3);assert.equal(v.incidentAttemptsUsed,1);
});
test('gateway budget rejection latches for the rest of the month, daily quota resets only on fresh day',async()=>{
 const f=fixture({outcome:'BUDGET_OR_CREDITS_BLOCKED'});assert.equal((await f.run(batch(at(0)),at(0))).state,'BUDGET_OR_CREDITS_BLOCKED');
 assert.equal((await f.run(batch(at(8),20,true),at(8))).requests,0);assert.equal((await f.run(batch(at(0)+D,30),at(0)+D)).requests,0);assert.equal(f.paid.length,1);
 const c=await readContinuous417(f.read);assert.equal(publicContinuous417(c,at(0)+D).budgetBlocked,true);
 const next=Date.UTC(2027,0,1)+55*M;await f.run(batch(next,50),next);assert.equal(f.paid.length,2);
});
test('stale or disabled input, missing OIDC and atomic lock failure make no paid call',async()=>{
 const f=fixture();assert.equal((await f.run(batch(at(0)),at(0),{enabled:false})).state,'DISABLED');
 const stale={...batch(at(0)),slot:at(0)-7*M};assert.equal((await f.run(stale,at(0))).state,'STALE_TRAINING_DATA');
 assert.equal((await f.run(batch(at(1)),at(1),{token:null})).state,'OIDC_UNAVAILABLE');
 assert.equal((await f.run(batch(at(2)),at(2),{write:async()=>{throw Error('DENIED')}})).state,'ALREADY_CHECKED_OR_LOCK_UNAVAILABLE');
 assert.equal(f.paid.length,0);
});

import {lossReview397} from '../lib/execution-review-397.mjs';
function current420(now,{losses=3,stale=false,corrupt=false}={}){
 const slot=now-M-(stale?M:0),start=slot-2*H;
 const history=Array.from({length:losses},(_,i)=>({id:'private420-'+i,symbol:'BTCUSDT',direction:i%2?'SHORT':'LONG',
  entryAt:slot-(20-i)*M,exitAt:slot-(10-i)*M,notional:50,costBps:26,netBeforeFunding:-.25,reason:'STOP',margin:50}));
 return {policy:'weex-paper-epoch-420-v1',state:'MODEL_RUNNING',notTrade:true,ordersSent:0,currency:'EUR',margin:50,slot,
  active:{state:'MODEL_RUNNING',initial:1000,startAt:start,slot,history,balance:1000-.25*losses+(corrupt?1:0)}};
}
test('current EUR #420 incidents use reconciled journal instead of frozen #347, no raw IDs and no TRAIN promotion',async()=>{
 const f=fixture(),now=at(0),b=batch(now);
 b.paper420=current420(now);b.unifiedPilot={slot:now-5*D,history:[]};
 const out=await f.run(b,now,{incidentFor:lossReview397});
 assert.equal(out.state,'REVIEW_RECEIVED');assert.equal(f.paid.length,1);assert.equal(f.paid[0].cadence,'incident');
 const p=f.paid[0].brief;
 assert.equal(p.source,'paper420');assert.equal(p.currency,'EUR');assert.equal(p.hour.losses,3);assert.equal(p.hour.net,-.75);
 assert.ok(!JSON.stringify(p).includes('private420-'));assert.equal(out.normalAttemptsUsed,0);assert.equal(out.incidentAttemptsUsed,1);
 const v=publicContinuous417(await readContinuous417(f.read),now);
 assert.deepEqual(v.lastCheck.incident,{source:'paper420',currency:'EUR',state:'OBSERVED',triggered:true});
 assert.equal(v.incident397.source,'paper420');assert.equal(v.incident397.currency,'EUR');assert.equal(v.lastTrainingReview,null);
 const next=at(1),nextB=batch(next);nextB.paper420=current420(next);
 await f.run(nextB,next,{incidentFor:lossReview397});
 assert.equal(f.paid.filter(x=>x.cadence==='incident').length,1);
});
test('stale or corrupt current EUR ledger never falls back to legacy losses or claims zero incident risk',async()=>{
 for(const bad of [{stale:true},{corrupt:true},null]){
  const f=fixture(),now=at(0),b=batch(now);
  b.paper420=bad===null?null:current420(now,bad);
  // A deliberately losing fresh legacy source must not trigger the wrong wallet.
  b.unifiedPilot={slot:b.slot,history:current420(now).active.history};
  const out=await f.run(b,now,{incidentFor:lossReview397});
  assert.equal(out.incidentAttemptsUsed,0);assert.ok(f.paid.every(x=>x.cadence==='daily'));
  const v=publicContinuous417(await readContinuous417(f.read),now);
  assert.deepEqual(v.lastCheck.incident,{source:'paper420',currency:'EUR',state:'UNAVAILABLE',triggered:false});
 }
});
test('pre-#420 legacy USD incidents still work when new account is absent, source labeled',async()=>{
 const f=fixture(),now=at(0),b=batch(now);
 b.unifiedPilot={slot:b.slot,history:current420(now).active.history};
 await f.run(b,now,{incidentFor:lossReview397});
 assert.equal(f.paid[0].cadence,'incident');assert.equal(f.paid[0].brief.source,'unifiedPilot');assert.equal(f.paid[0].brief.currency,'USD');
});
