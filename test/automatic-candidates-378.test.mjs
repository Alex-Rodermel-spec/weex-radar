import test from 'node:test';
import assert from 'node:assert/strict';
import {candidatePlan378,validateCandidatePlan378,offlineOptunaPlan378} from '../lib/dynamic-candidates-378.mjs';
import {stepDynamicDesk,dynamicPaperPolicy,dynamicDeskView} from '../lib/decision-desk-350.mjs';
import {createUnifiedPilot,applyOwnerPaperMode,applyDynamicCapacity,applyEntryQuality,stepAdaptivePilot} from '../lib/unified-paper-pilot-347.mjs';
const M=60000,DAY=1440*M,SPAN=7*DAY,T=1800000000000;
const plan=(slot,ids=['DYN_DELAY10'])=>candidatePlan378(ids,{source:'ASTRA',sourceSlot:slot-2*M,generatedAt:slot-M+1000});
const step=(s,slot,p=null)=>stepDynamicDesk(s,{slot,pending:[]},{slot,observedAt:slot+1000,records:{}},[],slot,slot+1000,p);
test('378 fixed candidate vocabulary rejects made-up, duplicate, Maker and stale/future plans',()=>{
 for(const ids of [['LIVE_ORDER'],['ATR_MAKER_120'],['DYN_DELAY10','DYN_DELAY10'],['DYN_DELAY10','DYN_DELAY15','DYN_RETEST_ROOM'],[],['__proto__']])assert.equal(plan(T,ids),null);
 assert.deepEqual(validateCandidatePlan378({...plan(T),leverage:50},T),plan(T));
 assert.equal(validateCandidatePlan378(plan(T),T+3*DAY),null);
 assert.equal(validateCandidatePlan378(plan(T+M),T),null);
 assert.equal(validateCandidatePlan378({...plan(T),ordersSent:1},T),null);
});
test('378 new proposals queue without modifying an existing epoch; future TRAIN freezes their IDs',()=>{
 let s=step(null,T);
 assert.equal(Object.keys(s.arms).length,5);
 s=step(s,T+M,plan(T+M));
 assert.equal(s.candidatePlan,null);assert.deepEqual(s.queuedCandidatePlan.ids,['DYN_DELAY10']);
 assert.equal(Object.keys(s.arms).length,5);
 const end=s.phaseEnd;
 s={...s,phase:'HOLDOUT',slot:end-M,nomination:null};
 s=step(s,end,plan(end,['DYN_RETEST_ROOM','DYN_CHASE8_ROOM']));
 assert.equal(s.phase,'TRAIN');assert.deepEqual(s.candidatePlan.ids,['DYN_RETEST_ROOM','DYN_CHASE8_ROOM']);
 assert.equal(Object.keys(s.arms).length,8);
 assert.equal(s.arms.DYN_CAP3.ledger.maxConcurrent,3);
 assert.equal(s.arms.DYN_RR1.ledger.maxConcurrent,30);
 assert.equal(s.arms.DYN_RETEST_ROOM.ledger.arms['CRYPTO/LONG/COMMON'],'RETEST_5');
 assert.equal(s.arms.DYN_CHASE8_ROOM.ledger.research.maxChaseBps,8);
 assert.equal(s.arms.DYN_CHASE8_ROOM.ledger.research.minNetRR,1);
 assert.equal(s.arms.DYN_CHASE8_ROOM.ledger.leverage,20);
 const next=step(s,end+M,plan(end+M,['DYN_DELAY15']));
 assert.deepEqual(next.candidatePlan.ids,s.candidatePlan.ids);
 assert.deepEqual(next.queuedCandidatePlan.ids,['DYN_DELAY15']);
 assert.equal(next.arms.DYN_DELAY15,undefined);
});
function complete(s,n,win=true){
 const end=s.phaseEnd; s.slot=end-M;s.phaseCycles=10080;s.phaseMissing=0;
 for(const [id,a] of Object.entries(s.arms)){
  const winner=id==='DYN_DELAY10'&&win;
  a.ledger.slot=end-M;a.ledger.cycles=10080;a.ledger.missingCycles=0;a.ledger.maxDrawdown=1;
  Object.assign(a.stats,{trades:n,net:winner?5:1,stress:winner?4:.1,gains:winner?6:2,losses:1,days:[1,2,3],wins:Math.floor(n/2)});
 }
 return step(s,end);
}
test('378 prospective candidate passes independent windows, reaches actual paper schedule, and rolls back',()=>{
 let s=step(null,T,plan(T));
 assert.equal(dynamicPaperPolicy(s,T+M).name,'OWNER_DYNAMIC_X20');
 s=complete(s,100);
 assert.equal(s.phase,'HOLDOUT');assert.equal(s.nomination,'DYN_DELAY10');
 assert.equal(dynamicPaperPolicy(s,s.slot+M).name,'OWNER_DYNAMIC_X20');
 s=complete(s,60);
 assert.equal(s.phase,'MONITOR');assert.equal(s.active,'DYN_DELAY10');
 const slot=s.slot+M,now=slot+1000,want=dynamicPaperPolicy(s,slot);
 assert.equal(want.name,'DYN_DELAY10');assert.equal(want.arms['CRYPTO/LONG/SMART_LINKED'],'DELAY_10');
 assert.equal(dynamicPaperPolicy({...s,candidateEvidence:null},slot),null);
 assert.equal(dynamicPaperPolicy(s,slot+M),null);
 const view=dynamicDeskView(s);
 assert.equal(view.candidatePlan.source,'ASTRA');assert.equal(view.ordersSent,0);assert.equal(view.automaticPromotion,false);
 let p=applyEntryQuality(applyDynamicCapacity(applyOwnerPaperMode(createUnifiedPilot(T),T),T),T);
 p={...p,state:'FINISHED',slot:slot-M,balance:245,equity:245};
 const seed={id:'candidate-proof',symbol:'BTCUSDT',key:'CRYPTO/LONG',source:'SMART_LINKED',d:1,first:slot+2*M,checkFrom:slot,observedAt:now,level:100,stop:98,take1:102,target:104,cost:30};
 const life={slot,observedAt:now,records:{[seed.id]:{id:seed.id,symbol:seed.symbol,direction:'LONG',entryAt:seed.first,firstSeenAt:now,state:'WAIT_ENTRY_CHECK',commonState:'NO_COMMON_RECEIPT'}}};
 p=stepAdaptivePilot(p,{slot,pending:[seed]},life,[],slot,now,null,s);
 assert.equal(p.adaptive.active,'DYN_DELAY10');
 assert.equal(p.pending[0].arm,'DELAY_10');assert.equal(p.pending[0].scheduledAt,seed.first+10*M);
 assert.equal(p.balance,245);assert.equal(p.history.length,0);assert.equal(p.ordersSent,0);
 p={...p,equity:242};
 const next=slot+M;s={...s,slot};
 p=stepAdaptivePilot(p,{slot:next,pending:[]},{slot:next,observedAt:next+1000,records:{}},[],next,next+1000,null,s);
 assert.equal(p.adaptive.active,'OWNER_DYNAMIC_X20');assert.equal(p.pending.length,0);assert.equal(p.balance,245);assert.equal(p.ordersSent,0);
});
test('378 rejected HOLDOUT never enters paper selection',()=>{
 let s=step(null,T,plan(T));s=complete(s,100);s=complete(s,60,false);
 assert.equal(s.phase,'TRAIN');assert.equal(s.active,'DYN_RR1');
 assert.equal(dynamicPaperPolicy(s,s.slot+M).name,'OWNER_DYNAMIC_X20');
});
test('378 Optuna offline connector accepts only complete TRAIN concept mappings; never Maker or long exits as proof',()=>{
 const groups=Object.fromEntries(['CRYPTO','METALS','FX','EQUITY'].flatMap(g=>['LONG','SHORT'].map(d=>[g+'/'+d,{state:'NO_TRAIN_WINNER',nomination:null}])));
 groups['CRYPTO/LONG']={state:'REQUIRES_HOLDOUT_FORWARD_PORTFOLIO',nomination:'ATR_RETEST_120',stressPerOpportunityBps:3};
 groups['METALS/SHORT']={state:'REQUIRES_HOLDOUT_FORWARD_PORTFOLIO',nomination:'ATR_MAKER_120',stressPerOpportunityBps:9};
 const r={policy:'entry-exit-optuna-370-v1',phase:'TRAIN',complete:true,state:'RESEARCH_ONLY',holdoutExposed:false,ordersSent:0,automaticPromotion:false,sourceSha256:'a'.repeat(64),sourceStart:T-SPAN+M,sourceEnd:T,groups};
 const p=offlineOptunaPlan378(r,T+1000);assert.deepEqual(p.ids,['DYN_RETEST_ROOM']);assert.equal(p.source,'OPTUNA_OFFLINE');assert.equal(p.sourceSlot,T);
 assert.equal(offlineOptunaPlan378({...r,holdoutExposed:true},T+1000),null);
 assert.equal(offlineOptunaPlan378({...r,complete:false},T+1000),null);
 assert.equal(offlineOptunaPlan378({...r,sourceStart:T},T+1000),null);
});
