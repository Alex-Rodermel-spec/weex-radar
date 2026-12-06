import test from 'node:test';
import assert from 'node:assert/strict';
import {stepScenario,riskPlan,scenarioOutcomes} from '../lib/smart-scenario.mjs';
const M=60000,t=1800000000000;
const ctx={asOf:t,d:1,origin:90,extreme:120,fib:[99,101],retest:[95,97],confirmedAt:t-M,impulseId:'a'};
const row=(at,o=105,l=104,h=106,c=105)=>({symbol:'BTCUSDT',at:at+5000,live:{time:at,close:c},closedBars:[{t:at-M,o,l,h,c,v:100,b:60}]});
test('freeze then touch, never retroactive, carry and cancel on gap or origin break',()=>{
 const first=stepScenario(null,ctx,row(t),t+6000);assert.equal(first.stage,'WAIT_PULLBACK');
 const second=stepScenario(first,ctx,row(t+M,105,100,106,102),t+M+6000);assert.equal(second.stage,'WAIT_STRUCTURE');assert.equal(second.state.zones.fib.touchAt,t+M);
 assert.equal(first.state.zones.fib.touchAt,null);
 const gap=stepScenario(second,ctx,row(t+3*M),t+3*M+6000);assert.equal(gap.reason,'OBSERVATION_GAP');
 const invalid=stepScenario(second,ctx,row(t+2*M,102,89,103,91),t+2*M+6000);assert.equal(invalid.reason,'IMPULSE_ORIGIN_BROKEN');
 const again=stepScenario(invalid,ctx,row(t+3*M),t+3*M+6000);assert.equal(again.reason,'IMPULSE_ALREADY_CONSUMED');
});
test('structure risk is directional, reject chasing past target',()=>{
 const plan=riskPlan(ctx,{first:99,second:100},105);assert.ok(plan.stop<99&&plan.target===120&&plan.netRR>0);
 assert.equal(riskPlan(ctx,{first:99,second:100},121),null);
 assert.ok(riskPlan({...ctx,d:-1,extreme:90},{first:110,second:111},105).stop>111);
});
test('outcomes freeze entry, stop first, no intrabar optimism',()=>{
 const r=row(t);r.scenario={observedAt:t+5000,state:{d:1,impulseId:'a'},hits:[{zone:'fib',minutes:3,plan:{stop:99,target:110,netRR:2},pressure:true}]};
 const a=scenarioOutcomes(null,r,t+6000);assert.equal(a.pending.length,3);assert.equal(a.pending[0].entryAt,t+2*M);
 const later=row(t+7*M);later.closedBars=Array.from({length:5},(_,i)=>({t:t+(2+i)*M,o:105,h:111,l:98,c:106,v:100,b:60}));
 const b=scenarioOutcomes(a,later,t+7*M+6000);assert.equal(b.outcomes[0].reason,'STOP');assert.equal(b.outcomes[0].exit,99);assert.equal(b.pending.length,2);
});
