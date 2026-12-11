import test from 'node:test';
import assert from 'node:assert/strict';
import {createAutoTrial} from '../lib/auto-trader-72h.mjs';
import {stepAllSignals,allSignalsView,forkPortfolio,runAllSignals} from '../lib/all-signals.mjs';
const M=60000,T=1797018780000;
const symbols=['BTCUSDT','ETHUSDT','ZECUSDT','XRPUSDT','ALGOUSDT','SOLUSDT'];
const trial=()=>{const t=createAutoTrial(T-M);t.accounts[0].balance=49.5;t.accounts[0].history=[{netEur:-.5}];return t;};
const row=(symbol,slot,bars=[])=>({symbol,at:slot,sessionPreference:'IN_MODEL_SESSION',book:{spreadBps:1},closedBars:bars});
const input=(slot,ss=symbols)=>({slot,observedAt:slot,rows:ss.map(symbol=>({symbol,direction:'SHORT',source:'SMART_SCENARIO',id:symbol+slot,at:slot,decisionAt:slot,entryAt:slot+M,choch:true,pressure:true,book:true,sessionPreference:'IN_MODEL_SESSION'}))});
test('fork uses original 250 reference and carried balance, no mutation or new money',()=>{
 const t=trial(),copy=JSON.stringify(t),s=forkPortfolio(t,T);const v=allSignalsView(s,T);
 assert.equal(v.initialEur,250);assert.equal(v.balance,249.5);assert.equal(v.carryEur,249.5);assert.equal(v.accounts[0].closed,1);assert.equal(JSON.stringify(t),copy);
});
test('all six distinct candidates researched, portfolio risk and margin reserved, no top-three cap',()=>{
 const t=trial(),s=stepAllSignals(null,t,[input(T)],symbols.map(x=>row(x,T)),T,T),v=allSignalsView(s,T);
 assert.equal(v.research.admitted,6);assert.equal(v.research.pending,6);
 assert.ok(v.accounts.some(a=>a.positions.length>3));for(const a of v.accounts){assert.ok(a.reservedRisk<=2+1e-8);assert.ok(a.reservedMargin<=a.balance);assert.ok(a.freeMargin>=0);}
 const n=stepAllSignals(s,t,[input(T+M)],symbols.map(x=>row(x,T+M)),T+M,T+M);
 assert.equal(n.admitted,6);assert.equal(n.duplicates,6);
});
test('every candidate has bracket and protection results; capital closes independently',()=>{
 const t=trial(),s=stepAllSignals(null,t,[input(T)],symbols.map(x=>row(x,T)),T,T);
 const first=T+M,bars=Array.from({length:15},(_,i)=>({t:first+i*M,o:100,h:100,l:99.1,c:99.2}));
 const entered=stepAllSignals(s,t,[],symbols.map(x=>row(x,first+M,bars.slice(0,1))),first+M,first+M);
 const v=allSignalsView(stepAllSignals(entered,t,[],symbols.map(x=>row(x,first+15*M,bars)),first+15*M,first+15*M),first+15*M);
 assert.equal(v.research.finished,6);assert.equal(v.research.stats.find(x=>x.key==='20/BASE').n,6);assert.equal(v.reservedMargin,0);assert.ok(v.balance>249.5);assert.equal(v.accounts.reduce((n,a)=>n+a.newClosed,0),20);
});
test('missing entry not invented, missing exit freezes exposure, equity unknown',()=>{
 const t=trial(),s=stepAllSignals(null,t,[input(T,['ETHUSDT'])],[row('ETHUSDT',T)],T,T);
 const first=T+M,b={t:first,o:100,h:100.1,l:99.9,c:100};
 const a=stepAllSignals(s,t,[],[row('ETHUSDT',first+M,[b])],first+M,first+M);
 const v=allSignalsView(stepAllSignals(a,t,[],[],first+4*M,first+4*M),first+4*M);
 assert.equal(v.equity,null);assert.ok(v.reservedMargin>0);assert.ok(v.accounts.every(a=>a.halt==='MISSING_EXIT_PATH'));
});
test('immutable seed prevents re-fork after state loss',async()=>{
 const v=await runAllSignals(null,trial(),[],[],T,T,{read:async()=>({stream:true}),write:async()=>{throw Error('must not write');}});
 assert.equal(v.state,'CHECKPOINT_LOST');assert.equal(allSignalsView(v,T).balance,undefined);
});
