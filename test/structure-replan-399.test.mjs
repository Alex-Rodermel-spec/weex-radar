import test from 'node:test';
import assert from 'node:assert/strict';
import {entryRoom,replanStructure399,EXECUTION399,stepExecutionChallenge396,executionChallengeView396,executionOwnerPolicy397} from '../lib/decision-desk-350.mjs';
const M=60000,t=1800000000000;
const seed=(d=1)=>({id:'rejected',symbol:'BTCUSDT',key:'CRYPTO/'+(d===1?'LONG':'SHORT'),source:'SMART_LINKED',d,first:t+2*M,checkFrom:t,observedAt:t+1000,level:100,stop:100-d*2,take1:100+d*.7,target:100+d*1.2,cost:30,plan:{netRR:.4}});
const row=(d=1)=>({symbol:'BTCUSDT',at:t+1000,closedBars:Array.from({length:180},(_,i)=>({t:t+(i-180)*M,o:100-d*.8,h:100-d*.8+.5,l:100-d*.8-.5,c:100-d*.8}))});
test('399 extracts only confirmed closed 5m observations and preserves legacy room shape',()=>{
 const p=seed(),r=row(),base=entryRoom(p,r,t),full=entryRoom(p,r,t,{structure399:true});
 assert.deepEqual(Object.fromEntries(Object.entries(full).filter(([k])=>k!=='structure399')),base);
 assert.equal(full.structure399.atr,1);
 assert.equal(full.structure399.asOf,t);
 assert.deepEqual(entryRoom(p,{...r,closedBars:[...r.closedBars,{t,o:1,h:999,l:1,c:999}]},t,{structure399:true}),full);
 assert.equal(entryRoom(p,{...r,closedBars:r.closedBars.slice(1)},t,{structure399:true}).state,'UNKNOWN');
});
test('399 LONG and SHORT plans cap TP at confirmed barrier or six ATR; never widen stop',()=>{
 for(const d of [1,-1]){
  const p=seed(d),r={barrier:100+d*4,structure399:{atr:1,oppositePivot:100-d*1.3,asOf:t}};
  const a=replanStructure399(p,r),b=replanStructure399(p,r,{tighten:true});
  assert.equal(a.target,100+d*4);assert.equal(a.stop,p.stop);
  assert.ok(d*(b.stop-p.stop)>0);assert.equal(b.take1,p.take1);
  assert.equal(b.cost,p.cost);assert.equal(b.first,p.first);
  assert.equal(replanStructure399(p,{...r,barrier:100+d*.5}),null);
  const c=replanStructure399(p,{...r,barrier:null,structure399:{...r.structure399,oppositePivot:100-d*4}},{tighten:true});
  assert.equal(c.stop,p.stop);assert.equal(c.target,100+d*6);
  assert.equal(replanStructure399(p,{...r,structure399:{...r.structure399,asOf:t+M}}),null);
 }
});
test('399 original RR rejection is modeled by alternatives, no actual owner activation',()=>{
 const p={...seed(),structureRoom399:{barrier:null,structure399:{atr:1,oppositePivot:98.5,asOf:t}}};
 let state=stepExecutionChallenge396(null,[p],[],t,t+1000,true,EXECUTION399);
 const bars=[];
 for(let i=1;i<=4;i++){
  const o=i<=3?100.1:101;bars.push({t:t+(i-1)*M,o,h:i===4?107:100.2,l:100,c:i===4?106:100.1});
  state=stepExecutionChallenge396(state,[],[{symbol:'BTCUSDT',at:t+i*M,closedBars:bars}],t+i*M,t+i*M+1000,true,EXECUTION399);
 }
 assert.equal(state.arms.BASE_30.ledger.reasons.LOW_FILL_NET_RR,1);
 assert.equal(state.arms.HOLD_BRACKET_120.ledger.reasons.LOW_FILL_NET_RR,1);
 assert.equal(state.arms.STRUCTURE_TP_120.replanned.originalRejected,1);
 assert.equal(state.arms.STRUCTURE_TPSL_120.replanned.originalRejected,1);
 assert.ok(state.arms.STRUCTURE_TP_120.replanned.net>0);
 const view=executionChallengeView396(state);
 assert.equal(view.ownerGateArmed,false);assert.equal(view.ordersSent,0);
 assert.equal(executionOwnerPolicy397({execution399:state},state.slot+M),null);
});
