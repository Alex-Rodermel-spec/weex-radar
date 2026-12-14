import test from 'node:test';import assert from 'node:assert/strict';
import {advanceArm,stepRecoveryStudy,recoveryStudyView,VARIANTS} from '../lib/entry-exit-recovery-359.mjs';
const M=60000,t=1800000000000,now=t+2000;
const p={id:'a',symbol:'BTCUSDT',d:1,first:t+2*M,checkFrom:t,observedAt:now,level:100,stop:98,take1:103,target:106,cost:30,plan:{rewardBps:570}};
const bar=(n,o=100,c=100,h=Math.max(o,c)+.05,l=Math.min(o,c)-.05)=>({t:t+n*M,o,c,h,l});
const arm=()=>({state:'WAIT',scheduled:p.first});
test('chase cap blocks worse fill, mirrored short, RR rejects poor actual fill',()=>{
 let a=arm();advanceArm(p,a,VARIANTS.CHASE_8,bar(2,100.1));assert.equal(a.reason,'CHASE_LIMIT');
 a=arm();advanceArm({...p,d:-1,stop:102,take1:97,target:94},a,VARIANTS.CHASE_8,bar(2,99.9));assert.equal(a.reason,'CHASE_LIMIT');
 a=arm();advanceArm({...p,stop:95,take1:101,target:102},a,VARIANTS.RR_1,bar(2));assert.equal(a.reason,'LOW_FILL_NET_RR');
 a=arm();advanceArm(p,a,VARIANTS.BASE_30,bar(2,100.1));assert.equal(a.state,'OPEN');
});
test('retest uses closed reclaim and future open, accepts modest favorable fill without room; stop invalidates',()=>{
 const a={state:'WAIT',scheduled:null};
 advanceArm(p,a,VARIANTS.RETEST_8,bar(1,100,99.8));assert.equal(a.state,'WAIT');
 advanceArm(p,a,VARIANTS.RETEST_8,bar(2,99.8,100.1));assert.equal(a.scheduled,t+4*M);
 advanceArm(p,a,VARIANTS.RETEST_8,bar(3,100.1,100));assert.equal(a.state,'WAIT');
 advanceArm(p,a,VARIANTS.RETEST_8,bar(4,99.9,100));assert.equal(a.entryAt,t+4*M);
 const b={state:'WAIT',scheduled:null};advanceArm(p,b,VARIANTS.RETEST_8,bar(1,100,98));assert.equal(b.reason,'PRE_STOP');
});
test('TP1 half position, protection next bar, modeled cost and ambiguous stop first',()=>{
 const a=arm();advanceArm(p,a,VARIANTS.TP1_30,bar(2,100,103.1));assert.equal(a.partial,true);assert.ok(Math.abs(a.stop-100.4)<1e-8);
 advanceArm(p,a,VARIANTS.TP1_30,bar(3,103.1,100.1));assert.equal(a.reason,'PROTECTED_STOP');assert.ok(Math.abs(a.net-140)<1e-8);
 const b=arm();advanceArm(p,b,VARIANTS.TP1_30,bar(2,100,102,107,97));assert.equal(b.reason,'STOP');assert.equal(b.partial,undefined);
});
test('separate forward cohort resolves and never changes portfolio',()=>{
 let s=stepRecoveryStudy(null,{slot:t,pending:[p]},[],t,now);
 for(let i=1;i<=62;i++){const slot=t+i*M;s=stepRecoveryStudy(s,{slot,pending:[]},[{symbol:p.symbol,closedBars:Array.from({length:i},(_,j)=>bar(j))}],slot,slot+1000);}
 assert.equal(s.resolved,1);assert.equal(s.cohorts.TRAIN.BASE_30.net,-30);assert.equal(s.pending.length,0);
 const v=recoveryStudyView(s,s.slot+1000);assert.equal(v.changesPortfolio,false);assert.equal(v.automaticPromotion,false);assert.equal(v.validated,false);
});
test('incomplete checkpoint never silently restarts',()=>{
 const s={policy:'entry-exit-recovery-359-v1',state:'INCOMPLETE',slot:t,reason:'BATCH_SIZE_LIMIT'};
 assert.equal(stepRecoveryStudy(s,{slot:t+M,pending:[]},[],t+M,now+M),s);assert.equal(recoveryStudyView(s,now).state,'INCOMPLETE');
});
