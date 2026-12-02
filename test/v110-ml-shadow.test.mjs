import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {evaluateV110MLShadow as evaluate,V110_ML_POLICY,evaluateV110StrongTargetML,evaluateV110StrongTimingML,freezeV110StrongTrial,evaluateV110StrongForward} from '../lib/v110-ml-shadow.mjs';

const DAY=86_400_000,MIN=60_000,START=Date.UTC(2026,10,1);
const NOW=Date.UTC(2026,10,10);
const observed=b=>({status:'OBSERVED',moveBps:b});
function rows({days=7,reverseHoldout=false,allMissingPre=false}={}){
 const result=[];
 for(let d=0;d<days;d++)for(let i=0;i<48;i++){
  const favorable=i%2===0;
  const good=reverseHoldout&&d>=4?!favorable:favorable;
  result.push({
   id:result.length.toString(16).padStart(32,'0'),
   symbol:['BTCUSDT','ETHUSDT','XRPUSDT'][i%3],
   sentAt:START+d*DAY+i*20*MIN,
   direction:i%4===0?'LONG':'SHORT',
   strength:favorable?'STANDARD':'CAUTION',
   v2Timing:favorable?'CLEAR':null,
   preMove1mBps:allMissingPre?null:favorable?1:22,
   preMove3mBps:allMissingPre?null:favorable?2:34,
   preMove5mBps:allMissingPre?null:favorable?3:54,
   preMove15mBps:allMissingPre?null:favorable?4:96,
   windows:{15:observed(good?24:-24),30:observed(good?19:-19)}
  });
 }
 return result;
}

test('insufficient actual published days do not invent a trained model or advantage',()=>{
 const a=evaluate(rows({days:4}),NOW);
 assert.equal(a.status,'COLLECTING_INDEPENDENT_DAYS');
 assert.equal(a.modelTrained,false);
 assert.equal(a.requiredDays,5);
 assert.equal(a.ordersSent,0);
 assert.equal(a.recommendation,'KEEP_108');
 assert.equal(evaluate([],NOW).status,'COLLECTING_INDEPENDENT_DAYS');
});

test('a real trained regression evaluates later separated UTC days only',()=>{
 const a=evaluate(rows(),NOW);
 const same=evaluate(rows(),NOW);
 assert.equal(a.modelTrained,true);
 assert.equal(a.algorithm,'REGULARIZED_LOGISTIC_REGRESSION');
 assert.equal(a.trainDays,4);
 assert.equal(a.holdoutDays,3);
 assert.equal(a.trainN,192);
 assert.equal(a.holdoutN,142); // Embargo excludes first 30 min on the first holdout day.
 assert.ok(a.holdoutSelected.n>=25);
 assert.equal(a.holdoutSelected.favorablePct,100);
 assert.ok(a.holdoutBrier.learnedModel<a.holdoutBrier.constantTrainingRate);
 assert.equal(a.status,'HISTORICAL_HOLDOUT_PROMISING_ONLY');
 assert.equal(a.validationPassedHistoricalScreen,true);
 assert.equal(a.recommendation,'KEEP_108');
 assert.equal(a.futurePredictionApproved,false);
 assert.equal(a.ordersSent,0);
 assert.equal(a.liveChanges,0);
 assert.equal(a.paidApiCalls,0);
 assert.deepEqual(a,same);
 assert.match(a.trainEndExclusive,/T23:30:00\.000Z$/);
 assert.match(a.holdoutStartInclusive,/T00:30:00\.000Z$/);
});

test('regime reversal on unseen later days rejects overfitted regression',()=>{
 const a=evaluate(rows({reverseHoldout:true}),NOW);
 assert.equal(a.modelTrained,true);
 assert.equal(a.validationPassedHistoricalScreen,false);
 assert.equal(a.status,'HISTORICAL_HOLDOUT_NO_PROVEN_ADVANTAGE');
 assert.equal(a.recommendation,'KEEP_108');
 assert.ok(a.holdoutBrier.learnedModel>a.holdoutBrier.constantTrainingRate);
});

test('duplicates, missing pre-alert inputs and unresolved future outcomes do not leak',()=>{
 const r=rows({allMissingPre:true});
 const dup={...r[0],id:r[0].id,windows:{15:observed(9999),30:observed(9999)}};
 const missing={...r[1],id:'f'.repeat(32),windows:{
  15:{status:'PENDING',moveBps:null},30:observed(9)}};
 const future={...r[2],id:'e'.repeat(32),sentAt:NOW+DAY};
 const out=evaluate([...r,dup,missing,future],NOW);
 assert.equal(out.eligible,r.length);
 assert.equal(out.modelTrained,true);
 assert.equal(out.modelFeatures,13);
 assert.equal(out.ordersSent,0);
 assert.equal(out.futurePredictionApproved,false);
 assert.equal(JSON.stringify(out).includes('BTCUSDT'),false);
 assert.equal(JSON.stringify(out).includes('9999'),false);
});

test('no HTTP, no secrets, no orders, no model API dependency, and journal-only hook',()=>{
 const source=readFileSync(new URL('../lib/v110-ml-shadow.mjs',import.meta.url),'utf8');
 const journal=readFileSync(new URL('../lib/journal-route.mjs',import.meta.url),'utf8');
 const cron=readFileSync(new URL('../api/push-dispatch.mjs',import.meta.url),'utf8');
 const signals=readFileSync(new URL('../api/signals.mjs',import.meta.url),'utf8');
 assert.match(journal,/mlShadow:evaluateV110MLShadow\(forecastRows,now\)/);
 assert.doesNotMatch(cron,/v110-ml-shadow/);
 assert.doesNotMatch(signals,/v110-ml-shadow/);
 assert.equal(V110_ML_POLICY.liveEnabled,false);
 assert.equal(V110_ML_POLICY.extraMarketRequests,0);
 assert.equal(V110_ML_POLICY.paidApiCalls,0);
 for(const word of ['fetch(', 'process.env','placeOrder','trade-prepare',
  'trade-confirm','NTFY_TOPIC','OPENAI_API_KEY','AI_GATEWAY_API_KEY',
  'publishNtfy','@vercel/blob','Function(','eval(']){
  assert.ok(!source.includes(word),'forbidden in shadow model: '+word);
 }
});

test('strong target model learns magnitude rather than small favorable direction',()=>{
 const data=rows().map(r=>({...r,windows:{...r.windows,15:observed(
  r.strength==='STANDARD'? (r.direction==='LONG'?100:65):10)}}));
 const a=evaluateV110StrongTargetML(data,NOW);
 assert.equal(a.modelTrained,true);
 assert.equal(a.targetBps,50);
 assert.equal(a.topTrainFraction,0.1);
 assert.equal(a.holdoutBaseline.strong,71);
 assert.ok(a.holdoutSelected.strong>0);
 assert.ok(a.holdoutSelected.strong===a.holdoutSelected.n);
 assert.equal(a.holdoutBaseline.adverseAtLeast50Bps,0);
 assert.equal(a.readyForPromotion,false);
 assert.equal(a.ordersSent,0);
 assert.deepEqual(a,evaluateV110StrongTargetML(data,NOW));
 assert.equal(evaluateV110StrongTargetML(rows(),NOW).modelTrained,false);
});

test('5/10/15 strong timing compares selected checkpoint with fixed training-only baseline, includes failures and abstains on missing data',()=>{
 const data=rows().map((r,i)=>{
  const kind=i%4;
  return {...r,preMove3mBps:[-50,-10,10,50][kind],
   windows:{...r.windows,5:observed(kind===0?60:0),
    10:observed(kind===1?60:0),15:observed(kind===2?60:0)}};
 });
 const out=evaluateV110StrongTimingML(data,NOW);
 assert.equal(out.modelTrained,true);
 assert.equal(out.holdoutN,142);
 assert.equal(out.holdoutBaseline.anyStrong+out.holdoutBaseline.n-out.holdoutBaseline.anyStrong,142);
 assert.ok(out.holdoutBaseline.anyStrong<out.holdoutN);
 assert.ok(out.holdoutBaseline.exactCheckpoint<=out.holdoutBaseline.anyStrong);
 assert.ok(out.holdoutSelected.n>0);
 assert.equal(Object.values(out.holdoutBaseline.byPredictedHorizon).reduce((a,b)=>a+b.n,0),142);
 assert.equal(out.readyForPromotion,false);
 assert.equal(out.liveChanges,0);
 assert.equal(out.ordersSent,0);
 assert.equal(evaluateV110StrongTimingML(rows(),NOW).modelTrained,false);
 assert.deepEqual(out,evaluateV110StrongTimingML(data,NOW));
});


test('fixed forward trial freezes before the future window and never refits on future outcomes',()=>{
 const train=rows().map(r=>({...r,windows:{...r.windows,15:observed(r.strength==='STANDARD'?65:-20)}}));
 const frozen=freezeV110StrongTrial(train,NOW);
 assert.ok(frozen);
 assert.equal(frozen.frozenAt,NOW);
 assert.equal(freezeV110StrongTrial(rows(),NOW),null);
 const future=train.slice(0,48).map((r,i)=>({...r,id:(10000+i).toString(16).padStart(32,'0'),
  sentAt:NOW+MIN+i*20*MIN}));
 const before=JSON.stringify(frozen);
 const report=evaluateV110StrongForward([...train,...future],frozen,NOW+DAY);
 assert.equal(report.status,'COLLECTING_FROZEN_FORWARD');
 assert.equal(report.baseline.observed,48);
 assert.equal(report.ordersSent,0);
 assert.equal(report.readyForPromotion,false);
 assert.equal(JSON.stringify(frozen),before);
 assert.equal(evaluateV110StrongForward(train,frozen,NOW+DAY).baseline.observed,0);
 const missing=future.map((r,i)=>i===0?{...r,windows:{}}:r);
 assert.equal(evaluateV110StrongForward(missing,frozen,NOW+DAY).baseline.missing,1);
 assert.equal(evaluateV110StrongForward(future,null,NOW+DAY).status,'AWAITING_ENCRYPTED_WRITER_FREEZE');
 assert.equal(evaluateV110StrongForward(future,{...frozen,weights:[]},NOW+DAY).status,'INVALID_TRIAL');
 assert.equal(evaluateV110StrongForward(future,frozen,NOW+8*DAY).status,'INSUFFICIENT_FORWARD_SAMPLE');
 assert.equal(JSON.stringify(report).includes('weights'),true); // limitation mentions weights only
 assert.equal(Object.hasOwn(report,'weights'),false);
});
