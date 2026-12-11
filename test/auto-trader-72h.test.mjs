import test from 'node:test';
import assert from 'node:assert/strict';
import {createAutoTrial,stepAutoTrial,runAutoTrial,riskPlan,autoTrialSummary} from '../lib/auto-trader-72h.mjs';
const M=60000,T=Date.parse('2026-12-11T18:00:00Z');
const bar=(t,o=100,h=101,l=99,c=100)=>({t,o,h,l,c});
const proposal=(opts={})=>({id:'r1',symbol:'BTCUSDT',source:'WEDGE',direction:'LONG',at:T,decisionAt:T+1000,entryAt:T+2*M,sessionPreference:'IN_MODEL_SESSION',choch:true,pressure:true,book:true,fib:{30:'UNKNOWN'},receipts:{FORECAST:'ALIGNED',FOLLOWER:'NO_RECENT_RECEIPT'},...opts});
const input={slot:T,observedAt:T+1000,rows:[proposal()]};
const row=(bars=[],at=T+1000)=>({symbol:'BTCUSDT',sessionPreference:'IN_MODEL_SESSION',at,book:{spreadBps:2},closedBars:bars});
test('five equal balances; X50 uses smaller margin with unchanged 0.50 EUR risk',()=>{
 const s=autoTrialSummary(createAutoTrial(T));assert.equal(s.accounts.length,5);assert.ok(s.accounts.every(a=>a.balance===50));assert.equal(s.endAt-s.startAt,72*60*M);
 const p=riskPlan(50,0);assert.equal(p.margin,1.8);assert.equal(p.notional,90);assert.ok(Math.abs(p.notional*(p.stop+p.cost)-.5)<1e-10);assert.ok(riskPlan(50,20));assert.equal(riskPlan(50,21),null);assert.ok(riskPlan(20,0));assert.equal(s.accounts.at(-1).blocked,null);assert.equal(s.realOrders,false);
});
test('freeze one signal, use future open, stop first and do not duplicate',()=>{
 const a=stepAutoTrial(createAutoTrial(T),[input],[row()],T,T+2000);
 assert.equal(a.opportunities,1);assert.equal(a.accounts.filter(x=>x.pending).length,5);assert.equal(a.accounts[0].history.length,0);
 const b=stepAutoTrial(a,[input],[row([bar(T+2*M,100,110,94,101)])],T+3*M,T+3*M+1000);
 assert.equal(b.accounts[0].history.length,1);assert.equal(b.accounts[0].history[0].reason,'STOP');assert.equal(b.accounts[0].history[0].entryPrice,100);assert.ok(Math.abs(b.accounts[0].balance-49.5)<.00001);
 assert.equal(b.accounts[3].history[0].reason,'LIQUIDATION_PROXY');assert.equal(b.accounts[3].halt,'TOTAL_LOSS_LIMIT');
 assert.equal(b.accounts[4].history.length,1);assert.equal(b.accounts[4].history[0].reason,'LIQUIDATION_PROXY');assert.equal(b.accounts[4].history[0].netEur,-1.8);assert.equal(b.accounts[4].history[0].marginEur,1.8);assert.equal(b.accounts[4].balance,48.2);assert.equal(stepAutoTrial(b,[],[],b.slot,b.slot),b);
});
test('no look-ahead: past entry rejected; missing exit path stays unresolved',()=>{
 const a=stepAutoTrial(createAutoTrial(T),[input],[row()],T,T+2000);
 const b=stepAutoTrial(a,[],[row([bar(T+2*M,100,100.01,99.99,100)])],T+3*M,T+3*M);
 assert.ok(b.accounts[0].position);const c=stepAutoTrial(b,[],[row([])],T+6*M,T+6*M);
 assert.equal(c.accounts[0].unresolved,1);assert.equal(c.accounts[0].history.length,0);assert.equal(c.accounts[0].halt,'MISSING_EXIT_PATH');
 const d=stepAutoTrial(createAutoTrial(T),[input],[row()],T+2*M,T+2*M+1000);assert.equal(d.opportunities,0);
});
test('immutable seed prevents restart; end is final without automatic replenishment',async()=>{
 const writes=[];const read=async()=>null,write=async(...x)=>writes.push(x);
 const a=await runAutoTrial(null,[],[],T,T,{read,write});assert.equal(writes.length,1);assert.equal(a.state,'RUNNING');
 const b=await runAutoTrial(null,[],[],T+M,T+M,{read:async()=>({stream:true}),write});assert.equal(b.state,'CHECKPOINT_LOST');assert.equal(writes.length,1);
 const c=stepAutoTrial(a,[],[],a.endAt,a.endAt);assert.equal(c.state,'FINISHED');assert.equal(stepAutoTrial(c,[input],[row()],a.endAt+M,a.endAt+M).state,'FINISHED');
});

test('existing trial keeps its window and balances across X50 sizing migration',()=>{
 const s=createAutoTrial(T);s.slot=T;s.cycles=1;s.accounts[0].balance=49.75;s.accounts[0].days['0']={opened:1,closed:1,net:-.25};
 const a=stepAutoTrial(s,[],[],T+M,T+M);assert.equal(a.startAt,s.startAt);assert.equal(a.endAt,s.endAt);assert.equal(a.cycles,2);assert.equal(a.accounts[0].balance,49.75);assert.equal(a.accounts[0].days['0'].closed,1);assert.equal(a.x50MarginAdjustedAt,T+M);assert.equal(autoTrialSummary(a).accounts[4].marginEur,1.8);
});
