import test from 'node:test';import assert from 'node:assert/strict';
import {createUnifiedPilot,stepUnifiedPilot,runUnifiedPilot,unifiedPilotView,PILOT} from '../lib/unified-paper-pilot-347.mjs';
import {unifiedPilotMobileView} from '../mobile-brain-view.mjs';
const M=60000,t=1800000000000,now=t+2000;
const p={id:'a',symbol:'BTCUSDT',key:'CRYPTO/LONG',source:'SMART_LINKED',d:1,first:t+2*M,checkFrom:t,observedAt:now,level:100,stop:98,take1:102,target:104,cost:30};
const life={slot:t,observedAt:now,records:{a:{id:'a',symbol:'BTCUSDT',direction:'LONG',entryAt:p.first,firstSeenAt:now,state:'WAIT_ENTRY_CHECK',commonState:'NO_COMMON_RECEIPT',sources:['SMART_SCENARIO']}}};
const timing={slot:t,pending:[p]};
const bars=Array.from({length:32},(_,i)=>({t:t+i*M,o:100.1,h:101,l:99.9,c:100.5}));
const rows=slot=>[{symbol:'BTCUSDT',at:slot+500,sessionPreference:'IN_MODEL_SESSION',book:{spreadBps:4},closedBars:bars.filter(b=>b.t<slot)}];
const step=(s,slot)=>stepUnifiedPilot(s,{slot,pending:[]},{slot,observedAt:slot+1000,records:{}},rows(slot),slot,slot+1000);
test('owner pilot links new SMART candidate to one paper wallet and books modeled outcome',()=>{
 let s=stepUnifiedPilot(createUnifiedPilot(t),timing,life,rows(t),t,now);
 assert.equal(s.balance,250);assert.equal(s.pending.length,1);assert.equal(s.admitted,1);
 s=step(s,t+M);s=step(s,t+2*M);s=step(s,t+3*M);
 assert.equal(s.positions.length,1);assert.equal(s.positions[0].id,'a');assert.ok(s.positions[0].plannedRisk<=1.25+1e-8);
 s=step(s,t+32*M);assert.equal(s.history.length,1);assert.equal(s.history[0].id,'a');assert.equal(s.balance,250+s.history[0].netBeforeFunding);assert.equal(s.ordersSent,0);
 const v=unifiedPilotView(s);assert.equal(unifiedPilotMobileView({unifiedPilot:v}).balance,s.balance);assert.equal(unifiedPilotMobileView({megaPaper:{initial:250}}),null);
});
test('pilot refuses conflicting plans, old candidates and targets below costs',()=>{
 const s=stepUnifiedPilot(createUnifiedPilot(t),{slot:t,pending:[p,{...p,id:'old',observedAt:now-M}]},{...life,records:{a:{...life.records.a,commonState:'NOT_READY'}}},rows(t),t,now);
 assert.equal(s.pending.length,0);assert.equal(s.reasons.CANONICAL_LINK_INVALID,1);assert.equal(s.audit[0].id,'a');assert.equal(s.offered,1);
 const q=stepUnifiedPilot(createUnifiedPilot(t),{slot:t,pending:[{...p,target:100.1,take1:100.05}]},life,rows(t),t,now);
 assert.equal(q.reasons.TARGET_BELOW_COST,1);
});
test('pilot starts only once and missing checkpoint fails closed without reset',async()=>{
 let saved=false,writes=0;const io={read:async()=>saved?{stream:true}:null,write:async()=>{writes++;saved=true;}};
 const s=await runUnifiedPilot(null,timing,life,rows(t),t,now,io);assert.equal(s.pilot,PILOT);assert.equal(writes,1);
 const again=await runUnifiedPilot(null,timing,life,rows(t),t,now,io);assert.equal(again.state,'CHECKPOINT_LOST');assert.equal(again.balance,undefined);assert.equal(writes,1);
 assert.equal((await runUnifiedPilot(again,timing,life,rows(t),t,now,io)).state,'CHECKPOINT_LOST');
});
test('pilot does not open on missing fresh data and finishes without restarting',()=>{
 let s=stepUnifiedPilot(createUnifiedPilot(t),timing,life,rows(t),t,now);
 const at=t+3*M;s=stepUnifiedPilot(s,{slot:at,pending:[]},{slot:at,observedAt:at+1000,records:{}},[],at,at+1000);
 assert.equal(s.positions.length,0);assert.equal(s.reasons.ENTRY_MARKET_UNAVAILABLE,1);
 s=step(s,s.endAt);assert.equal(s.state,'FINISHED');assert.equal(s.balance,250);assert.equal(step(s,s.endAt+M),s);
});

test('pilot does not use later spread to choose an earlier modeled fill',()=>{let s=stepUnifiedPilot(createUnifiedPilot(t),timing,life,rows(t),t,now);const at=t+3*M;s=stepUnifiedPilot(s,{slot:at,pending:[]},{slot:at,observedAt:at+1000,records:{}},rows(at).map(r=>({...r,book:{spreadBps:99}})),at,at+1000);assert.equal(s.positions.length,1);assert.equal(s.positions[0].cost,30);});
