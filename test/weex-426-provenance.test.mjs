import test from 'node:test';
import assert from 'node:assert/strict';
import {canonicalDecisions,stepCanonicalLifecycle} from '../lib/canonical-decision.mjs';
import {explainTiming,stepCanonicalTiming} from '../lib/canonical-timing.mjs';
import {create420,step420} from '../lib/paper-epoch-420.mjs';
import {cloudFiles385} from '../lib/optuna-cloud-files-385.mjs';
const M=60000,T=1797895200000,NOW=T+500,S='BTCUSDT',FIRST=T+2*M;
const candle=(t,o=100,h=100.1,l=99.9,c=100)=>({t,o,h,l,c});
export function fixture({direction='LONG',scenarioDirection=direction}={}){
 const row={symbol:S,at:NOW,sessionPreference:'IN_MODEL_SESSION',book:{spreadBps:0},lifecycle:{available:true,observedAt:NOW,scenario:{direction:scenarioDirection,state:'WAIT_ENTRY',first:FIRST,triggerObservedAt:NOW,entry:100,stop:scenarioDirection==='LONG'?99.8:100.2,take1:scenarioDirection==='LONG'?102:98,take2:scenarioDirection==='LONG'?104:96}}};
 const input={policy:'mega-confluence-v1',slot:T,observedAt:NOW,rows:[{source:'FORECAST',id:'synthetic-forecast',symbol:S,direction,at:NOW,decisionAt:NOW,entryAt:FIRST}]};
 const decision=canonicalDecisions([input],[row],[],T,NOW),life=stepCanonicalLifecycle(null,decision,[row],T,NOW),p=Object.values(life.records).find(x=>x.direction===direction);
 return {row,input,decision,life,p};
}
test('all local Python smoke dependencies actually exist in uploaded worker package',async()=>{
 const files=await cloudFiles385(),by=new Map(files.map(f=>[f.path,f.content]));
 const smoke=by.get('scripts/weex-optuna-smoke-384.py').toString();
 for(const [,name] of smoke.matchAll(/with_name\("([^"]+)"\)/g))assert.ok(by.has('scripts/'+name),name);
});
test('FORECAST canonical ID and lineage survive managed entry and close',()=>{
 const {row,life,p}=fixture();
 assert.ok(p.sources.includes('FORECAST'));assert.equal(p.lineage.length,1);
 const q=explainTiming(p,row,T,NOW).seed;
 assert.equal(q.originId,p.id);assert.deepEqual(q.sources,p.sources);assert.deepEqual(q.lineage,p.lineage);
 const timing=stepCanonicalTiming(null,life,[row],T,NOW);
 let state=step420(create420(T,{sha256:'synthetic'}),timing,life,[],T,NOW,true);
 assert.equal(state.active.pending[0].originId,p.id);
 const bars=[candle(T),candle(T+M),candle(T+2*M),candle(T+3*M,100,100.1,99,99.5)];
 for(let i=1;i<=4;i++){
  const slot=T+i*M;
  state=step420(state,null,null,[{symbol:S,at:slot,sessionPreference:'IN_MODEL_SESSION',closedBars:bars.slice(0,i)}],slot,slot+500,true);
  if(i===3)assert.deepEqual(state.active.positions[0].lineage,p.lineage);
 }
 const closed=state.active.history[0];assert.equal(closed.id,p.id);assert.equal(closed.originId,p.id);assert.deepEqual(closed.sources,p.sources);assert.deepEqual(closed.lineage,p.lineage);
 assert.equal(closed.reason,'STOP');assert.equal(state.ordersSent,0);
});
test('FORECAST plan refusal retains origin and lineage',()=>{
 const {row,life,p}=fixture();
 const mismatch={...row,lifecycle:{...row.lifecycle,scenario:{...row.lifecycle.scenario,direction:'SHORT'}}};
 const refusal=explainTiming(p,mismatch,T,NOW);
 assert.equal(refusal.reason,'PLAN_DIRECTION_MISMATCH');assert.equal(refusal.originId,p.id);assert.deepEqual(refusal.lineage,p.lineage);
 const t=stepCanonicalTiming(null,life,[mismatch],T,NOW);assert.equal(t.planRejections[0].originId,p.id);assert.deepEqual(t.planRejections[0].lineage,p.lineage);
});
test('FORECAST paper rejection retains provenance',()=>{
 const {row,life,p}=fixture(),timing=stepCanonicalTiming(null,life,[row],T,NOW);
 let s=step420(create420(T,{sha256:'synthetic'}),timing,life,[],T,NOW,true);
 s=step420(s,null,null,[],T+3*M,T+3*M+500,true);
 const r=s.active.rejected422[0];assert.equal(r.reason,'ENTRY_MARKET_UNAVAILABLE');assert.equal(r.originId,p.id);assert.deepEqual(r.sources,p.sources);assert.deepEqual(r.lineage,p.lineage);
});
