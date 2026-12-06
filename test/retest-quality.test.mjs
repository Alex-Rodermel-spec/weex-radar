import test from 'node:test';
import assert from 'node:assert/strict';
import {absorptionProxy,advanceRetest,decisionQuality,stepDecisionQuality} from '../lib/retest-quality.mjs';
const M=60000,t=1800000000000;
const bar=(time,o=100,h=101,l=99,c=100,v=100,b=50)=>({t:time,o,h,l,c,v,b});
test('absorption is a proxy for opposing executed flow and price rejection; missing data is unknown',()=>{
 const a=Array.from({length:20},(_,i)=>bar(t-(21-i)*M));a.push(bar(t-M,100,101,96,100.8,200,40));
 assert.equal(absorptionProxy(a,t).state,'BUY_ABSORPTION_PROXY');assert.equal(absorptionProxy(a.slice(1),t).state,'UNAVAILABLE');
});
test('retest freezes level, requires later close, and rejects false break or gaps',()=>{
 const p={state:'WAIT_RETEST',level:100,d:1,anchor:t,lastSlot:t};
 const a=advanceRetest(p,bar(t,100.3,100.5,99.95,100.2),t+M+1000,{d:1});
 assert.equal(a.state,'TOUCHED');assert.equal(a.retestEntry,undefined);
 const b=advanceRetest(a,bar(t+M,100.2,101,100.2,100.9),t+2*M+1000,{d:1,state:'BUY_ABSORPTION_PROXY'});
 assert.equal(b.state,'RETEST_CONFIRMED');assert.equal(b.retestEntry,t+4*M);
 assert.equal(advanceRetest(p,bar(t,100.2,100.3,99,99.5),t+M+1000,{}).state,'FALSE_BREAK_PROXY');
 assert.equal(advanceRetest(p,bar(t+M),t+2*M,{}).state,'MISSING_OBSERVATION');
});
test('equal calendar horizon and cost; skipped retest is not an executed trade',()=>{
 const p={d:1,first:t,state:'EXPIRED'},a=Array.from({length:30},(_,i)=>bar(t+i*M));
 const q=decisionQuality(p,a);assert.equal(q.arms.DELAY_0.netBps,-26);assert.equal(q.arms.RETEST.entered,false);assert.equal(q.arms.RETEST.netBps,0);assert.equal(decisionQuality(p,a.slice(1)),null);
});
test('fresh event only, same model cannot overlap, no trade permission',()=>{
 const row={symbol:'BTCUSDT',at:t+1000,live:{time:t},closedBars:[bar(t-M)],wedge:{frames:{3:{break:{id:'a',d:1,confirmedAt:t,at:t-3*M,upper:100,upperSlope:0}}}}};
 const q=stepDecisionQuality(null,row,t+2000);assert.equal(q.pending.length,1);assert.equal(q.pending[0].first,t+2*M);assert.equal(q.readyForPromotion,false);assert.equal(q.ordersSent,0);
});
