import test from 'node:test';
import assert from 'node:assert/strict';
import {fibDecision,netRoom,earlyCandidates,stepEarlyComparison,earlyComparisonView} from '../lib/early-fib-room.mjs';
const M=60000,slot=1800000000000;
test('higher Fibonacci must be fresh and observed strictly before trigger',()=>{
 const z={slot,d:1,state:'TOUCHED',touchAt:slot-M};
 assert.equal(fibDecision(z,1,slot),true);
 assert.equal(fibDecision(z,-1,slot),false);
 assert.equal(fibDecision({...z,touchAt:slot},1,slot),false);
 assert.equal(fibDecision({...z,touchAt:slot-16*M},1,slot),false);
 assert.equal(fibDecision({...z,slot:slot-M},1,slot),null);
 assert.equal(fibDecision({state:'UNAVAILABLE'},1,slot),null);
 assert.equal(fibDecision({...z,state:'WAIT_PULLBACK'},1,slot),false);
});
test('economic filter uses net reward versus net risk, with unknown structural levels separate',()=>{
 assert.equal(netRoom({d:1,stop:99.5,target:100.8,cost:26},100),false);
 assert.equal(netRoom({d:1,stop:99.5,target:101.1,cost:26},100),true);
 assert.equal(netRoom({d:-1,stop:100.5,target:98.9,cost:26},100),true);
 assert.equal(netRoom({d:1,stop:null,target:101.1,cost:26},100),null);
 assert.equal(netRoom({d:1,stop:99.5,target:101.1,cost:26},101.2),false);
});
test('stale or out of session data cannot generate candidates',()=>{
 assert.deepEqual(earlyCandidates({sessionPreference:'IN_MODEL_SESSION',at:slot,live:{time:slot},book:{spreadBps:0},closedBars:[]},slot,slot+31000),[]);
 assert.deepEqual(earlyCandidates({sessionPreference:'OUTSIDE_MODEL_SESSION',at:slot,live:{time:slot},book:{spreadBps:0},closedBars:[]},slot,slot+1000),[]);
});
test('matched settlement keeps skips and unknowns distinct and does not change portfolios',()=>{
 const s=stepEarlyComparison(null,[],slot,slot+1000),first=slot+2*M;
 s.pending.push({id:'ETHUSDT/1/1/'+slot,symbol:'ETHUSDT',key:'CRYPTO/1M/LONG',d:1,slot,first,cost:26,stop:99.5,target:101.1,arms:{R2:false,R1:true,R1_FIB30:true,R1_FIB60:false,R1_FIB240:null},fibStates:{},pivotKnownAt1:slot-M,pivotKnownAt2:null});
 const bars=Array.from({length:15},(_,i)=>({t:first+i*M,o:100,h:102,l:99,c:101,v:1,b:.5}));
 const t=first+15*M,result=stepEarlyComparison(s,[{symbol:'ETHUSDT',closedBars:bars}],t,t+1000);
 const v=earlyComparisonView(result),a=Object.fromEntries(v.cohorts[0].arms.map(x=>[x.arm,x]));
 assert.equal(v.pending,0);assert.equal(v.ordersSent,0);assert.equal(v.automaticPromotion,false);
 assert.equal(a.R2.skipped,1);assert.equal(a.R1.entered,1);
 assert.ok(Math.abs(a.R1.meanNetBps-74)<1e-8);
 assert.equal(a.R1_FIB60.skipped,1);assert.equal(a.R1_FIB240.unknown,1);
 assert.equal(a.R1_NET_ROOM.entered,1);assert.equal(a.R1_NET_ROOM.paired,1);
 assert.equal(stepEarlyComparison(result,[],t,t+2000),result);
});
