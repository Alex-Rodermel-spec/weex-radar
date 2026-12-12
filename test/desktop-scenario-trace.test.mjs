import test from 'node:test';
import assert from 'node:assert/strict';
import {scenarioTrace,scenarioMarkers} from '../desktop-scenario-trace.mjs';
const M=60000,now=1797045600000,entry=now-32*M,exit=entry+30*M;
const last={direction:'LONG',paperEntry:724.43,entryAt:entry,exit:722.22,exitAt:exit,netBps:-56.5067,reason:'TIME'};
const plan={policy:'dynamic-lifecycle-v1',notTrade:true,tradeReady:false,observedAt:now,state:'CANCELLED',scenario:{direction:'SHORT',entry:700,reason:'STOP_BEFORE_ENTRY'},lastOutcome:last};
test('cancelled unfilled plan never masquerades as execution; use last recorded outcome',()=>{
 const t=scenarioTrace(plan,now);assert.equal(t.current,null);assert.equal(t.shown.entryAction,'BUY');assert.equal(t.shown.exitAction,'SELL');assert.equal(t.shown.entryPrice,724.43);assert.equal(t.shown.netBps,-56.5067);
 assert.equal(scenarioTrace({...plan,lastOutcome:null},now).shown,null);
});
test('short entry sells and closes with buy; active never invents exit',()=>{
 const t=scenarioTrace({...plan,scenario:{...last,direction:'SHORT',state:'ACTIVE',exit:null,exitAt:null,markNetBps:12}},now);
 assert.equal(t.shown.entryAction,'SELL');assert.equal(t.shown.exitAction,'BUY');assert.equal(t.shown.closed,false);assert.equal(t.shown.exitAt,null);
});
test('markers align recorded entry to opening candle, exit to candle closing at timestamp',()=>{
 const t=scenarioTrace(plan,now),rows=Array.from({length:32},(_,i)=>({time:entry+i*M}));
 const m=scenarioMarkers(t,rows,M);assert.deepEqual(m.map(x=>[x.kind,x.index]),[['ENTRY',0],['EXIT',29]]);
 assert.equal(scenarioMarkers(t,rows.slice(30),M).length,0);
 assert.equal(scenarioMarkers(t,[{time:entry,forming:true}],M).length,0);
});
test('stale, invalid or real-trade data excluded; no conditional level used',()=>{
 assert.equal(scenarioTrace(plan,now+180001),null);assert.equal(scenarioTrace({...plan,notTrade:false},now),null);
 assert.equal(scenarioTrace({...plan,lastOutcome:{...last,paperEntry:0}},now).shown,null);
});
