import test from 'node:test';
import assert from 'node:assert/strict';
import {stepDynamicDesk,dynamicPaperPolicy,stepExecutionChallenge396,executionChallengeView396} from '../lib/decision-desk-350.mjs';
import {createUnifiedPaper,stepUnifiedPaper} from '../lib/mega-unified-paper.mjs';
const M=60000,t=1800000000000,now=t+2000;
const seed={id:'a',symbol:'BTCUSDT',key:'CRYPTO/LONG',source:'SMART_LINKED',d:1,first:t+2*M,checkFrom:t,observedAt:now,level:100,stop:98,take1:102,target:104,cost:30,plan:{netRR:1.6}};
const bars=()=>Array.from({length:135},(_,i)=>({t:t+i*M,o:100.1,h:101,l:99.9,c:100.5}));
const rows=(a,slot)=>[{symbol:'BTCUSDT',at:slot+500,closedBars:a.filter(b=>b.t<slot)}];
const life={slot:t,observedAt:now,records:{a:{id:'a',symbol:seed.symbol,direction:'LONG',entryAt:seed.first,firstSeenAt:now,state:'WAIT_ENTRY_CHECK',commonState:'NO_COMMON_RECEIPT'}}};
test('396 starts immediately in the existing desk, does not alter original epoch or pilot policy',()=>{
 const old=stepDynamicDesk(null,{slot:t,pending:[seed]},life,[],t,now);
 const next=stepDynamicDesk(null,{slot:t,pending:[seed]},life,[],t,now,null,null,{enable396:true});
 const {execution396,...unchanged}=next;assert.deepEqual(unchanged,old);
 assert.equal(execution396.since,t);assert.equal(execution396.opportunities,1);
 assert.equal(Object.keys(execution396.arms).length,4);
 assert.deepEqual(dynamicPaperPolicy(next,t+M),dynamicPaperPolicy(old,t+M));
 assert.equal(executionChallengeView396(execution396).changesPortfolio,false);
});
test('396 same seeds: H30 closes, H120 holds, retest accepts bounded better confirmed fill',()=>{
 const a=bars();a[4]={...a[4],o:99.95};a[45]={...a[45],h:104.2,c:103.9};
 let s=stepExecutionChallenge396(null,[seed],rows(a,t),t,now,true);
 for(let i=1;i<=32;i++)s=stepExecutionChallenge396(s,[],rows(a,t+i*M),t+i*M,t+i*M+1000,true);
 assert.equal(s.arms.BASE_30.stats.last[0].reason,'TIME');
 assert.equal(s.arms.HOLD_120.ledger.positions.length,1);
 assert.equal(s.arms.RETEST_30.ledger.positions[0].entryPrice,99.95);
 assert.equal(s.arms.RETEST_PROTECT_120.ledger.positions[0].entryAt,t+4*M);
 for(let i=33;i<=46;i++)s=stepExecutionChallenge396(s,[],rows(a,t+i*M),t+i*M,t+i*M+1000,true);
 assert.equal(s.arms.HOLD_120.stats.last[0].reason,'TARGET');
 assert.equal(s.arms.RETEST_PROTECT_120.stats.last[0].reason,'TARGET');
 assert.equal(s.arms.RETEST_30.stats.last[0].exitAt,t+34*M);
 assert.equal(s.arms.BASE_30.ledger.ordersSent,0);
});
test('396 retest rejects chase, large better-looking adverse gap and lost reclaim',()=>{
 for(const [entry,priorClose,reason] of [[100.1,100.5,'CHASE_LIMIT'],[99.7,100.5,'RETEST_RECLAIM_GAP'],[99.95,99.95,'RETEST_RECLAIM_LOST']]){
  const a=bars();a[4]={...a[4],o:entry,l:Math.min(entry,99.9)};a[3]={...a[3],c:priorClose};
  let s=stepExecutionChallenge396(null,[seed],rows(a,t),t,now,true);
  for(let i=1;i<=5;i++)s=stepExecutionChallenge396(s,[],rows(a,t+i*M),t+i*M,t+i*M+1000,true);
  for(const k of ['RETEST_30','RETEST_PROTECT_120']){assert.equal(s.arms[k].ledger.positions.length,0);assert.equal(s.arms[k].ledger.reasons[reason],1);}
 }
});
test('396 owner ledger cannot activate research-only extended horizon',()=>{
 const a=bars(),arm={'CRYPTO/LONG/SMART_LINKED':'DELAY_0'};
 let s={...createUnifiedPaper(t,arm),pilot:'weex-unified-paper-347-v1',research:{policy396:'EXECUTION_CHALLENGE',horizon396:120}};
 s=stepUnifiedPaper(s,[seed],rows(a,t),t,now);
 for(let i=1;i<=32;i++)s=stepUnifiedPaper(s,[],rows(a,t+i*M),t+i*M,t+i*M+1000);
 assert.equal(s.history[0].reason,'TIME');assert.equal(s.history[0].exitAt,t+32*M);
});
function metrics(s,n,winner='HOLD_120'){
 for(const [k,a] of Object.entries(s.arms)){
  const good=k===winner;
  a.stats={trades:n,net:good?3:-1,stress:good?2:-2,wins:15,days:[1,2,3],last:[],gains:good?5:1,losses:2};
  a.ledger.maxDrawdown=1;
 }
 return s;
}
test('396 sample-driven gates drain, freeze train winner, compare independent holdout, roll back shadow without portfolio promotion',()=>{
 let s=stepExecutionChallenge396(null,[],[],t,now,true);s=metrics(s,30);
 s=stepExecutionChallenge396(s,[],[],t+M,t+M+1000,true);
 assert.equal(s.phase,'HOLDOUT');assert.equal(s.nomination,'HOLD_120');assert.equal(s.active,'BASE_30');
 assert.equal(s.arms.HOLD_120.stats.trades,0);assert.equal(s.completed[0].phase,'TRAIN');assert.equal(s.phaseStart,t+2*M);
 s=metrics(s,20);s=stepExecutionChallenge396(s,[],[],t+2*M,t+2*M+1000,true);
 assert.equal(s.phase,'MONITOR');assert.equal(s.active,'HOLD_120');assert.equal(s.completed[1].phase,'HOLDOUT');
 s.arms.HOLD_120.stats.net=-3;
 s=stepExecutionChallenge396(s,[],[],t+3*M,t+3*M+1000,true);
 assert.equal(s.active,'BASE_30');assert.ok(s.events.some(e=>e.status==='ROLLED_BACK'));
 assert.equal(executionChallengeView396(s).automaticPromotion,false);
});
test('396 train winner cannot be silently replaced by a different holdout winner',()=>{
 let s=metrics(stepExecutionChallenge396(null,[],[],t,now,true),30);
 s=stepExecutionChallenge396(s,[],[],t+M,t+M+1000,true);
 s=metrics(s,20,'RETEST_30');s=stepExecutionChallenge396(s,[],[],t+2*M,t+2*M+1000,true);
 assert.equal(s.phase,'TRAIN');assert.equal(s.active,'BASE_30');assert.ok(s.events.some(e=>e.status==='HOLDOUT_REJECTED'));
});

test('396 SHORT retest is symmetric, and old desk remains usable when optional execution work is skipped',()=>{
 const a=bars();a[4]={...a[4],o:99.95};
 const mirror=a.map(b=>({...b,o:200-b.o,h:200-b.l,l:200-b.h,c:200-b.c}));
 const p={...seed,d:-1,key:'CRYPTO/SHORT',stop:102,take1:98,target:96};
 let s=stepExecutionChallenge396(null,[p],rows(mirror,t),t,now,true);
 for(let i=1;i<=5;i++)s=stepExecutionChallenge396(s,[],rows(mirror,t+i*M),t+i*M,t+i*M+1000,true);
 assert.equal(s.arms.RETEST_30.ledger.positions[0].entryPrice,100.05);
 const old=stepDynamicDesk(null,{slot:t,pending:[seed]},life,[],t,now);
 const next=stepDynamicDesk(null,{slot:t,pending:[seed]},life,[],t,now,null,null,{enable396:true,canRun396:()=>false});
 assert.deepEqual(next,old);
});
