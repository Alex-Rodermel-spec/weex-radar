import test from 'node:test';
import assert from 'node:assert/strict';
import {stepEntryExitStudy,entryExitView,replayProtection,spikeDirection} from '../lib/entry-exit-study.mjs';
const M=60000,T=1797016680000;
const bar=(t,o=100,c=100,h=Math.max(o,c),l=Math.min(o,c),v=10,b=5)=>({t,o,c,h,l,v,b});
const plan={d:1,entry:100,notional:100,cost:.0026,stopPrice:98,takePrice:102,liqPrice:95,margin:5,first:T};
const bars=Array.from({length:15},(_,i)=>i===0?bar(T,100,100.8,101,99.9):i===1?bar(T+M,100.8,100.1,100.9,100.05):bar(T+i*M,100.1,100.1));
test('protection uses next bar only; preserves original bracket and net cost',()=>{
 assert.equal(replayProtection(plan,bars,'BASE').reason,'TIME');
 const a=replayProtection(plan,bars,'BREAK_EVEN'),b=replayProtection(plan,bars,'TRAIL_HALF');
 assert.equal(a.exitAt,T+2*M);assert.equal(a.reason,'PROTECTED_STOP');assert.ok(Math.abs(a.netEur)<1e-10);
 assert.ok(b.netEur>a.netEur);
 assert.equal(replayProtection(plan,[bars[0]],'BREAK_EVEN'),null);
});
test('short protection adverse gap not filled at imaginary stop',()=>{
 const p={...plan,d:-1,stopPrice:102,takePrice:98,liqPrice:105};
 const a=[bar(T,100,99.1,100.1,99),bar(T+M,100.3,100.4,100.5,100.2)];
 const v=replayProtection(p,a,'BREAK_EVEN');assert.equal(v.reason,'PROTECTED_STOP');assert.ok(v.netEur<0);
});
test('closed pressure spike requires causal complete volume and price response',()=>{
 const a=Array.from({length:11},(_,i)=>bar(T+i*M));a[10]=bar(T+10*M,100,99.8,100,99.8,30,3);
 const m=new Map(a.map(x=>[x.t,x]));assert.equal(spikeDirection(m,T+11*M),-1);m.delete(T+4*M);assert.equal(spikeDirection(m,T+11*M),0);
});
test('missed profit deduplicates five leverage outcomes, no fake bracket for old closes',()=>{
 const h={symbol:'ETHUSDT',direction:'LONG',entryAt:T,exitAt:T+15*M,entryPrice:100,exitPrice:100.1,netEur:-.16,modeledCostEur:.26,notionalEur:100,reason:'TIME'};
 const trial={accounts:[{leverage:2,history:[h]},{leverage:20,history:[h]}]},copy=JSON.stringify(trial);
 const row={symbol:'ETHUSDT',closedBars:bars};const s=stepEntryExitStudy(null,trial,[],[row],T+15*M,T+15*M);const v=entryExitView(s);
 assert.equal(v.missed.n,1);assert.equal(v.missed.positiveToLoss,1);assert.equal(v.protection.cohorts.length,0);assert.equal(JSON.stringify(trial),copy);
 const next=stepEntryExitStudy(s,trial,[],[row],T+16*M,T+16*M);assert.equal(entryExitView(next).missed.n,1);
});
test('scenario pair selected before actual outcome, compare only once',()=>{
 const p={...plan,symbol:'ETHUSDT',first:T},q={direction:'LONG',paperEntry:99,entryAt:T-M,createdAt:T-2*M,state:'OPEN'};
 const trial={accounts:[{leverage:20,position:p,history:[]}]},row={symbol:'ETHUSDT',closedBars:bars,lifecycle:{scenario:q}};
 const s=stepEntryExitStudy(null,trial,[],[row],T+M,T+M);assert.equal(s.pairStats.matched,1);
 const h={symbol:'ETHUSDT',direction:'LONG',entryAt:T,exitAt:T+15*M,entryPrice:100,exitPrice:100.1,netEur:-.16,modeledCostEur:.26,notionalEur:100,reason:'TIME'};
 const v=entryExitView(stepEntryExitStudy(s,{accounts:[{leverage:20,history:[h]}]},[],[{...row,lifecycle:{scenario:{...q,state:'EXIT',exitAt:T+10*M,netBps:30}}}],T+15*M,T+15*M));
 assert.equal(v.scenario.completed,1);assert.equal(v.scenario.meanLeadMinutes,1);assert.equal(v.protection.cohorts.length,2);
});
test('early spike freezes a future entry and reports unmatched rather than choosing a later winner',()=>{
 const a=Array.from({length:11},(_,i)=>bar(T+i*M));a[10]=bar(T+10*M,100,99.8,100,99.8,30,3);
 const slot=T+11*M,row={symbol:'ETHUSDT',group:'CRYPTO',at:slot,sessionPreference:'IN_MODEL_SESSION',book:{spreadBps:1},closedBars:a};
 const s=stepEntryExitStudy(null,null,[],[row],slot,slot);assert.equal(s.early[0].first,slot+2*M);const later=Array.from({length:15},(_,i)=>bar(slot+(2+i)*M,100,99));const end=slot+32*M;
 const v=entryExitView(stepEntryExitStudy(s,null,[],[{symbol:'ETHUSDT',closedBars:later}],end,end));assert.equal(v.early.cohorts[0].unmatched,1);assert.equal(v.early.cohorts[0].strict.n,0);
});
