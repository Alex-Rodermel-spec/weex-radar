import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {recoverLegacy410,selectPredecessor410,legacyArchived410} from '../lib/legacy-recovery-410.mjs';
const M=60000,D=1440*M,T=1797487200000,S=T+4*D;
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
function fixture(){
 const common={startAt:T,endAt:T+3*D,slot:T+3*D,state:'FINISHED'};
 const accounts=[2,5,10,20,50].map(leverage=>({leverage,balance:49,history:[{netEur:-1}]}));
 const h=[{id:'one',net:-2}],source={slot:S,unifiedPilot:{balance:248,history:h},
 autoTrial:{...common,policy:'weex-auto-trader-72h-v1',accounts},
 megaPaper:{...common,policy:'weex-mega-paper-341-v1',history:[{netBeforeFunding:-3}],balance:247,equity:247},
 allSignals:{...common,policy:'weex-all-signals-v1',accounts:accounts.map(a=>({...a,carryBalance:49,carryTrades:1,closed:0,active:{},unresolved:{},recent:[]})),research:{},stats:{},groups:{}}};
 const prior={slot:S+M,unifiedPilot:{history:[...h,{id:'two',net:1}],balance:249},pilotRecovery409:{state:'RECOVERED',sourceSlot:S,sourceHistory:1,sourceBalance:248,sourceHistorySha256:hash(h)}};
 return {source,prior};
}
test('legacy archive uses verified pilot anchor, leaves main wallet unchanged, exact original controls',async()=>{
 const {source,prior}=fixture(),before=structuredClone(prior);
 const r=await recoverLegacy410(prior,S+2*M,{read:async t=>{assert.equal(t,S);return source;}});
 assert.deepEqual(prior,before);
 assert.equal(r.report.state,'ARCHIVE_RESTORED');
 for(const k of ['autoTrial','megaPaper','allSignals']){assert.deepEqual(r.states[k],source[k]);assert.notEqual(r.states[k],source[k]);assert.equal(legacyArchived410(r.report,k),true);}
 assert.equal(r.report.sections.autoTrial.balance,245);assert.equal(r.report.sections.megaPaper.currency,'USD');assert.equal(r.report.sections.allSignals.trades,5);assert.equal(r.report.ordersSent,0);assert.equal(r.report.restarted,false);
 const again=await recoverLegacy410({...prior,legacyRecovery410:r.report},S+3*M,{read:async()=>assert.fail('never re-read immutable archive')});assert.deepEqual(again.states,{});
});
test('archive refuses tampered anchor and does not fabricate missing control',async()=>{
 const {source,prior}=fixture();
 const bad=await recoverLegacy410(prior,S+2*M,{read:async()=>({...source,unifiedPilot:{...source.unifiedPilot,history:[{id:'different'}]}})});
 assert.equal(bad.report.state,'SOURCE_REJECTED');assert.deepEqual(bad.states,{});
 delete source.allSignals;source.megaPaper.balance=250;
 const partial=await recoverLegacy410(prior,S+2*M,{read:async()=>source});
 assert.equal(partial.report.state,'PARTIAL_ARCHIVE');assert.equal(partial.report.sections.allSignals.state,'ABSENT_IN_VERIFIED_SOURCE');assert.equal(partial.report.sections.megaPaper.state,'INVALID_HISTORICAL_STATE');assert.deepEqual(Object.keys(partial.states),['autoTrial']);
});
test('already intact legacy control is retained and transient read retry is bounded',async()=>{
 const {source,prior}=fixture();prior.autoTrial=structuredClone(source.autoTrial);
 const good=await recoverLegacy410(prior,S+2*M,{read:async()=>source});
 assert.equal(good.report.sections.autoTrial.state,'EXISTING_CONTROL_RETAINED');assert.equal(good.states.autoTrial,undefined);
 const failed=await recoverLegacy410(prior,S+2*M,{read:async()=>null});assert.equal(failed.report.state,'SOURCE_UNAVAILABLE');
 const retry=await recoverLegacy410({...prior,legacyRecovery410:failed.report},S+3*M,{read:async()=>assert.fail('budgeted retry')});assert.deepEqual(retry.states,{});
});
test('predecessor takes exactly one verified read on normal path',async()=>{
 let calls=[];const x=await selectPredecessor410(S,{probe:async t=>{calls.push(t);return {state:'VALID',batch:{slot:t}};}});
 assert.deepEqual(calls,[S-M]);assert.equal(x.batch.slot,S-M);
});
test('predecessor scans after confirmed absence only, handles an 18-minute gap',async()=>{
 const x=await selectPredecessor410(S,{probe:async t=>t===S-19*M?{state:'VALID',batch:{slot:t}}:{state:'ABSENT'}});
 assert.equal(x.batch.slot,S-19*M);assert.equal(x.reason,'VERIFIED_EARLIER_AFTER_ABSENCE');
 const bad=await selectPredecessor410(S,{probe:async t=>({state:t===S-2*M?'UNAVAILABLE':t===S-3*M?'VALID':'ABSENT',batch:{slot:t}})});
 assert.equal(bad.batch,null);assert.equal(bad.reason,'READ_UNVERIFIED');
});

test('transient exact predecessor failure allows only a verified positive immutable cached read',async()=>{
 let live=0,cache=0;
 const r=await selectPredecessor410(S,{probe:async()=>{live++;return {state:'UNAVAILABLE'};},cachedProbe:async t=>{cache++;return {state:'VALID',batch:{slot:t}};}});
 assert.equal(r.batch.slot,S-M);assert.equal(r.reason,'EXACT_PREVIOUS_IMMUTABLE_CACHE');assert.equal(live,1);assert.equal(cache,1);
});
test('cached absence never authorizes a fallback; one authoritative retry restores exact predecessor',async()=>{
 let calls=0;
 const r=await selectPredecessor410(S,{probe:async t=>{calls++;return calls===1?{state:'UNAVAILABLE'}:{state:'VALID',batch:{slot:t}};},cachedProbe:async()=>({state:'ABSENT'})});
 assert.equal(r.batch.slot,S-M);assert.equal(r.reason,'EXACT_PREVIOUS_ORIGIN_RETRY');assert.equal(calls,2);
 const blocked=await selectPredecessor410(S,{probe:async()=>({state:'UNAVAILABLE'}),cachedProbe:async()=>({state:'ABSENT'})});
 assert.equal(blocked.batch,null);assert.equal(blocked.reason,'READ_UNVERIFIED');
});
test('invalid authoritative predecessor cannot be superseded by cached copy',async()=>{
 const r=await selectPredecessor410(S,{probe:async()=>({state:'INVALID'}),cachedProbe:async()=>assert.fail('never trust cached over invalid origin')});
 assert.equal(r.batch,null);
});
