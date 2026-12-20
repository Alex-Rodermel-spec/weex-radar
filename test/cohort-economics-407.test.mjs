import test from 'node:test';
import assert from 'node:assert/strict';
import {cohortEconomics407} from '../lib/execution-review-397.mjs';
import {stepDynamicDesk,dynamicPaperPolicy} from '../lib/decision-desk-350.mjs';
import {candidatePlan378} from '../lib/dynamic-candidates-378.mjs';
const M=60000,DAY=1440*M,T=1800000000000;
const h=(id,entry,exit,net,stress,direction='LONG',symbol='ZECUSDT')=>({id,symbol,direction,entryAt:entry,exitAt:exit,netBeforeFunding:net,stressBeforeFunding:stress,notional:100,costBps:20});
const rows=(offset,side='LONG')=>Array.from({length:12},(_,i)=>{const a=T+offset+Math.floor(i/4)*DAY+i*M;return h(`${offset}/${side}/${i}`,a,a+M,i%4===0?-1:1,i%4===0?-1.1:.9,side);});
const pilot=(history,slot=T+7*DAY)=>({pilot:'weex-unified-paper-347-v1',initial:250,balance:250+history.reduce((s,x)=>s+x.netBeforeFunding,0),startAt:T,slot,state:'MODEL_RUNNING',notTrade:true,ordersSent:0,history});
test('407 fixed retrospective first 72h nominations; crossing trades excluded, 60 separate sides, no promotion',()=>{
 const hist=[...rows(0),...rows(3*DAY),...rows(3*DAY,'SHORT'),h('cross',T+3*DAY-M,T+3*DAY,100,99)];
 const p=pilot(hist),before=structuredClone(p),v=cohortEconomics407(p,p.slot);
 assert.equal(v.state,'FORWARD_RESEARCH_ONLY');assert.equal(v.crossing,1);assert.equal(v.train.trades,12);assert.equal(v.holdout.trades,24);assert.equal(v.selectedHoldout.trades,12);assert.equal(Object.keys(v.cohorts).length,60);
 assert.deepEqual(v.nominees,['ZECUSDT/LONG']);assert.deepEqual(v.research,['ZECUSDT/LONG']);assert.equal(v.independentValidation,false);assert.equal(v.automaticPromotion,false);assert.deepEqual(v.noTradeBenchmark,{trades:0,net:0,stress:0});assert.deepEqual(p,before);
});
test('407 weak economics, fewer than ten, missing funding stress or corrupt accounting never pass',()=>{
 const a=rows(0).map(x=>({...x,stressBeforeFunding:-1})),b=rows(3*DAY),p=pilot([...a,...b]);
 assert.equal(cohortEconomics407(p,p.slot).state,'NO_TRAIN_NOMINEE');
 const q=pilot([...rows(0),...b.slice(0,4)]);assert.equal(cohortEconomics407(q,q.slot).cohorts['ZECUSDT/LONG'].status,'INSUFFICIENT_HOLDOUT');
 const open=pilot([...rows(0),...b.slice(0,4)],T+5*DAY);assert.equal(cohortEconomics407(open,open.slot).state,'HOLDOUT_OPEN');
 q.history[0].stressBeforeFunding=null;assert.equal(cohortEconomics407(q,q.slot).state,'SOURCE_UNAVAILABLE');
 p.balance++;assert.equal(cohortEconomics407(p,p.slot).state,'SOURCE_UNAVAILABLE');
});
const tick=(s,slot,plan=null)=>stepDynamicDesk(s,{slot,pending:[]},{slot,observedAt:slot+1000,records:{}},[],slot,slot+1000,plan);
function endTrain({winner=null,baseline=100,incomplete=false}={}){
 const s=tick(null,T),end=T+7*DAY;s.slot=end-M;s.phaseCycles=incomplete?1:7*1440;
 for(const [k,a] of Object.entries(s.arms)){
  const win=k===winner,n=k==='DYN_RR1'?baseline:100;a.ledger.slot=end-M;a.ledger.cycles=7*1440;a.ledger.maxDrawdown=1;
  Object.assign(a.stats,{trades:n,gains:win?5:1,losses:win?2:3,net:win?3:-2,stress:win?2:-3,wins:win?70:20,days:[1,2,3]});
 }
 return {s,end};
}
test('407 no TRAIN winner skips empty HOLDOUT, retains results, takes a frozen fresh queued ASTRA plan',()=>{
 const {s,end}=endTrain(),p=candidatePlan378(['DYN_DELAY10','DYN_DELAY15'],{source:'ASTRA',sourceSlot:end-M,generatedAt:end-M+1000});const out=tick(s,end,p);
 assert.equal(out.phase,'TRAIN');assert.equal(out.phaseStart,end);assert.equal(out.review,'NO_TRAIN_WINNER');assert.equal(out.train.DYN_RR1.trades,100);assert.equal(out.active,'DYN_RR1');assert.equal(out.nomination,null);assert.equal(out.arms.DYN_DELAY10.ledger.startAt,end);assert.equal(out.arms.DYN_DELAY15.ledger.startAt,end);assert.equal(dynamicPaperPolicy(out,end+M).name,'OWNER_DYNAMIC_X20');assert.equal(s.phaseStart,T);
});
test('407 valid candidate still requires independent HOLDOUT; inadequate comparator or incomplete TRAIN never nominates',()=>{
 let {s,end}=endTrain({winner:'DYN_CHASE8'});let out=tick(s,end);assert.equal(out.phase,'HOLDOUT');assert.equal(out.nomination,'DYN_CHASE8');assert.equal(out.active,'DYN_RR1');assert.equal(dynamicPaperPolicy(out,end+M).name,'OWNER_DYNAMIC_X20');
 ({s,end}=endTrain({winner:'DYN_CHASE8',baseline:99}));out=tick(s,end);assert.equal(out.phase,'TRAIN');assert.equal(out.review,'NO_TRAIN_WINNER');assert.equal(out.nomination,null);
 ({s,end}=endTrain({winner:'DYN_CHASE8',incomplete:true}));out=tick(s,end);assert.equal(out.phase,'TRAIN');assert.equal(out.review,'TRAIN_INCOMPLETE');assert.equal(out.nomination,null);
});
