import test from 'node:test';
import assert from 'node:assert/strict';
import {beginDirectional416,directionalSeeds416,directionalTrades416,finishDirectional416,monitorDirectional416,directionalView416,directionalTrain416} from '../lib/directional-review-416.mjs';
import {MEMORY_SYMBOLS} from '../memory-universe.mjs';
const M=60000,DAY=1440*M,T=1797724800000,A=MEMORY_SYMBOLS[0],B=MEMORY_SYMBOLS[1],C='HOLD_BRACKET_120',P='PARTIAL_120';
const ledger=()=>({state:'MODEL_RUNNING',halt:null,positions:[],pending:[],maxDrawdown:0,cycles:3000,missingCycles:0});
function state(start=T,phase='TRAIN',old=null){return {policy:'execution-management-397-v1',phase,phaseStart:start,slot:start,phaseCycles:3000,phaseMissing:0,arms:Object.fromEntries(['BASE_30',C,P].map(id=>[id,{ledger:ledger()}])),...(old?{direction416:old}:{})};}
function sample(s,{n=30,positive=true,side='LONG',split=true}={}){
 const q=beginDirectional416(s,s.phaseStart),d=side==='LONG'?1:-1;
 for(let i=0;i<n;i++){
  const symbol=split&&i%2?B:A,at=s.phaseStart+Math.floor(i/10)*DAY+M;
  directionalSeeds416(q,[{symbol,d}]);
  for(const id of ['BASE_30',C,P]){
   const value=id===P&&positive?(i%4===0?-.03:.18):-.07;
   directionalTrades416(q,id,[{symbol,direction:side,observedAt:at,entryAt:at+M,exitAt:at+2*M,netBeforeFunding:value,stressBeforeFunding:value-.01}]);
  }
 }
 return q;
}
test('frozen side nominee is independently checked in the following window; sparse instruments never inherit it',()=>{
 let s=state(),q=sample(s);let to=T+3*DAY- M;finishDirectional416(s,to);
 assert.equal(q.reviews.LONG.state,'HOLDOUT_PENDING');assert.equal(q.reviews.LONG.id,P);
 assert.equal(q.reviews.SHORT.state,'NO_QUALIFIED_TRAIN');
 assert.equal(q.reviews[A+'/LONG'].state,'NO_QUALIFIED_TRAIN');
 assert.equal(q.reviews[B+'/LONG'].state,'NO_QUALIFIED_TRAIN');
 s=state(to+M,'TRAIN',q);q=sample(s,{n:30});assert.equal(q.reviews.LONG.state,'HOLDOUT_PENDING');
 assert.equal(directionalTrain416(s,s.slot).some(x=>x[0]==='LONG'),false);
 to=s.phaseStart+3*DAY-M;finishDirectional416(s,to);
 assert.equal(q.reviews.LONG.state,'REQUIRES_ISOLATED_PORTFOLIO');assert.equal(q.reviews.LONG.id,P);
 const v=directionalView416(s);assert.equal(v.automaticPromotion,false);assert.equal(v.isolatedSidePortfolio,false);assert.equal(v.changesPortfolio,false);assert.equal(v.ordersSent,0);
 s=state(to+M,'TRAIN',q);q=sample(s,{positive:false});s.arms[P].ledger.halt='TOTAL_DRAWDOWN';monitorDirectional416(s,s.slot);
 assert.equal(q.reviews.LONG.state,'ROLLED_BACK_EARLY');
});
test('migration window excludes old fills and cannot nominate; positive net without stress is not eligible',()=>{
 const s=state(),q=beginDirectional416(s,T+M);
 directionalTrades416(q,P,[{symbol:A,direction:'LONG',observedAt:T,entryAt:T,exitAt:T+2*M,netBeforeFunding:10,stressBeforeFunding:9}]);
 assert.deepEqual(q.metrics[P],{});assert.equal(q.partialStart,true);
 sample(s);finishDirectional416(s,T+3*DAY-M);assert.equal(q.reviews.LONG.state,'PARTIAL_WINDOW_OBSERVATION');
 const t=state(),a=sample(t);a.metrics[P].LONG.stress=-.01;finishDirectional416(t,T+3*DAY-M);assert.equal(a.reviews.LONG.state,'NO_QUALIFIED_TRAIN');
});
test('holdout cannot substitute a different arm, and incomplete coverage blocks nomination',()=>{
 let s=state(),q=sample(s);let to=T+3*DAY-M;finishDirectional416(s,to);
 s=state(to+M,'TRAIN',q);q=sample(s,{positive:false});
 q.metrics[C].LONG={...q.metrics[P].LONG,net:6,stress:5,gains:7,losses:1};
 finishDirectional416(s,s.phaseStart+3*DAY-M);assert.equal(q.reviews.LONG.id,P);assert.equal(q.reviews.LONG.state,'HOLDOUT_REJECTED');
 let z=state();const a=sample(z);z.phaseMissing=301;finishDirectional416(z,T+3*DAY-M);assert.equal(a.reviews.LONG.state,'NOT_TRAIN_OR_INCOMPLETE');
});
test('current ASTRA training rows do not include prior directional holdout cells even through pooled side',()=>{
 const s=state(),q=sample(s);
 q.reviews[A+'/LONG']={state:'HOLDOUT_PENDING',id:P,to:T-M};
 assert.equal(directionalTrain416(s,T).some(x=>x[0]==='LONG'),false);
 assert.deepEqual(directionalTrain416({...s,phase:'HOLDOUT'},T),[]);
});
