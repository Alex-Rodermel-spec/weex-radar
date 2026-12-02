// Embedded, free, trainable machine-learning model in the EXISTING V110.
// Pure shadow analysis over already-published encrypted forecast records.
// No model API, markets, orders, ntfy, secrets, filesystem, or live policy.
// Trains deterministically with REGULARIZED logistic regression; evaluates
// only on later, whole UTC days separated by a 30-minute embargo.
export const V110_ML_POLICY=Object.freeze({
 version:'v110-ml-15m-logistic-shadow-v1',
 algorithm:'REGULARIZED_LOGISTIC_REGRESSION',
 horizonMinutes:15,trainDaysMinimum:3,holdoutDaysMinimum:2,
 minTrain:120,minHoldout:60,perSymbolSpacingMinutes:30,
 embargoMinutes:30,topTrainFraction:0.4,
 minSelectedHoldout:25,minCoverage:0.3,
 minHitLiftPct:5,minBrierImprovement:0.005,
 minMeanBpsLift:2,epochs:130,learningRate:0.35,
 ridge:0.06,maxRecords:5000,
 liveEnabled:false,ordersSent:0,extraMarketRequests:0,
 paidApiCalls:0,requiresForwardValidation:true,
 changesSignals:false,changesForecasts:false
});
const MIN=60_000,DAY=86_400_000;
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const round=(v,d=3)=>Number(v.toFixed(d));
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const logistic=z=>1/(1+Math.exp(-clamp(z,-20,20)));
const sigmoidRate=(n,total)=>clamp((n+1)/(total+2),0.05,0.95);

// Only data present at publication is a model feature. NEVER incorporate
// windows, future candles, firstFavorableMinute or post-alert market moves.
function features(r){
 const moves=['preMove1mBps','preMove3mBps','preMove5mBps','preMove15mBps'];
 const scales=[25,40,60,120];
 const nums=moves.map((key,i)=>{
  const v=r[key];
  return finite(v)&&Math.abs(v)<=2500?clamp(v/scales[i],-3,3):0;
 });
 const missing=moves.map(key=>finite(r[key])&&Math.abs(r[key])<=2500?0:1);
 return [
  r.direction==='LONG'?1:-1,
  r.strength==='STRONG'?1:0,
  r.strength==='CAUTION'?1:0,
  r.v2Timing==='CLEAR'?1:0,
  r.v2Timing==='LATE'?1:0,
  ...nums,...missing
 ];
}
function eligible(rows,now){
 const seen=new Map();
 for(const r of rows){
  if(!r||!(/^[a-f0-9]{32}$/).test(r.id||'')||
   !/^[A-Z0-9]{2,24}$/.test(r.symbol||'')||
   !['LONG','SHORT'].includes(r.direction)||
   !['STRONG','STANDARD','CAUTION'].includes(r.strength)||
   !Number.isSafeInteger(r.sentAt)||r.sentAt<=0||
   r.sentAt+35*MIN>=now||r.sentAt>now||
   r.windows?.[15]?.status!=='OBSERVED'||
   r.windows?.[30]?.status!=='OBSERVED'||
   !finite(r.windows[15].moveBps)||!finite(r.windows[30].moveBps)||
   Math.abs(r.windows[15].moveBps)>=10000||
   Math.abs(r.windows[30].moveBps)>=10000)continue;
  const row={
   id:r.id,symbol:r.symbol,sentAt:r.sentAt,
   direction:r.direction,strength:r.strength,v2Timing:r.v2Timing,
   preMove1mBps:r.preMove1mBps,preMove3mBps:r.preMove3mBps,
   preMove5mBps:r.preMove5mBps,preMove15mBps:r.preMove15mBps,
   x:features(r),label:r.windows[15].moveBps>0?1:0,
   move5:r.windows?.[5]?.status==='OBSERVED'&&finite(r.windows[5].moveBps)&&Math.abs(r.windows[5].moveBps)<10000?r.windows[5].moveBps:null,
   move10:r.windows?.[10]?.status==='OBSERVED'&&finite(r.windows[10].moveBps)&&Math.abs(r.windows[10].moveBps)<10000?r.windows[10].moveBps:null,
   move15:r.windows[15].moveBps,
   move30:r.windows[30].moveBps
  };
  const old=seen.get(r.id);
  if(!old||row.sentAt<old.sentAt)seen.set(r.id,row);
 }
 const sampled=[],last=new Map();
 for(const r of [...seen.values()].sort((a,b)=>a.sentAt-b.sentAt||
  a.id.localeCompare(b.id))){
  const old=last.get(r.symbol);
  if(old!==undefined&&r.sentAt-old<V110_ML_POLICY.perSymbolSpacingMinutes*MIN)continue;
  last.set(r.symbol,r.sentAt);sampled.push(r);
 }
 return sampled;
}
function fit(train){
 const dim=train[0].x.length;
 const w=Array(dim).fill(0);
 const p=sigmoidRate(train.reduce((s,r)=>s+r.label,0),train.length);
 let b=Math.log(p/(1-p));
 // Full-batch deterministic gradient descent with fixed hyperparameters.
 // Feature scales and regularization are NOT tuned on the holdout.
 for(let epoch=0;epoch<V110_ML_POLICY.epochs;epoch++){
  const grad=Array(dim).fill(0);let biasGrad=0;
  for(const r of train){
   let z=b;
   for(let j=0;j<dim;j++)z+=w[j]*r.x[j];
   const delta=logistic(z)-r.label;
   biasGrad+=delta;
   for(let j=0;j<dim;j++)grad[j]+=delta*r.x[j];
  }
  b-=V110_ML_POLICY.learningRate*biasGrad/train.length;
  for(let j=0;j<dim;j++){
   w[j]-=V110_ML_POLICY.learningRate*
    (grad[j]/train.length+V110_ML_POLICY.ridge*w[j]);
  }
 }
 return {w,b,trainConstantProbability:p};
}
function predict(model,r){
 let z=model.b;
 for(let j=0;j<model.w.length;j++)z+=model.w[j]*r.x[j];
 return logistic(z);
}
function metrics(rows){
 const n=rows.length;
 return {n,favorablePct:n?round(rows.reduce((s,r)=>s+r.label,0)*100/n,1):null,
  mean15mBps:n?round(rows.reduce((s,r)=>s+r.move15,0)/n,2):null,
  favorable30mPct:n?round(rows.filter(r=>r.move30>0).length*100/n,1):null};
}
const numDays=a=>new Set(a.map(r=>Math.floor(r.sentAt/DAY))).size;
function brier(rows,probability){
 if(!rows.length)return null;
 return round(rows.reduce((sum,r)=>{
  const d=probability(r)-r.label;
  return sum+d*d;
 },0)/rows.length,5);
}
export function evaluateV110MLShadow(input,now=Date.now()){
 const base={mode:'V110_EMBEDDED_ML_SHADOW',
  version:V110_ML_POLICY.version,
  algorithm:V110_ML_POLICY.algorithm,
  outcome:'15M_DIRECTION_AFTER_PUBLISHED_FORECAST',
  featureSource:'ONLY_PUBLICATION_TIME_METADATA_AND_PRE_ALERT_CLOSES',
  modelTrained:false,ordersSent:0,paidApiCalls:0,extraMarketRequests:0,
  liveChanges:0,changesLiveSignals:false,
  independentForwardRequired:true,recommendation:'KEEP_108',
  note:'Real trainable ML, not an LLM. It studies only already-published forecasts. Chronological historical holdout is a screening exercise, NOT proof of future accuracy, independent price prediction or tradable profit.'};
 if(!Array.isArray(input)||input.length>V110_ML_POLICY.maxRecords||
  !Number.isSafeInteger(now))
  return {...base,status:'INVALID_INPUT',eligible:0};
 const rows=eligible(input,now);
 const allDays=[...new Set(rows.map(r=>Math.floor(r.sentAt/DAY)))].sort((a,b)=>a-b);
 if(allDays.length<V110_ML_POLICY.trainDaysMinimum+
   V110_ML_POLICY.holdoutDaysMinimum)
  return {...base,status:'COLLECTING_INDEPENDENT_DAYS',
   eligible:rows.length,distinctDays:allDays.length,requiredDays:5};
 const split=Math.max(V110_ML_POLICY.trainDaysMinimum,
  Math.min(allDays.length-V110_ML_POLICY.holdoutDaysMinimum,
   Math.floor(allDays.length*0.7)));
 const cut=allDays[split]*DAY;
 const train=rows.filter(r=>r.sentAt<cut-V110_ML_POLICY.embargoMinutes*MIN);
 const holdout=rows.filter(r=>r.sentAt>=cut+V110_ML_POLICY.embargoMinutes*MIN);
 const progress={eligible:rows.length,distinctDays:allDays.length,
  trainN:train.length,holdoutN:holdout.length,
  trainDays:numDays(train),holdoutDays:numDays(holdout),
  embargoMinutes:V110_ML_POLICY.embargoMinutes,
  trainEndExclusive:new Date(cut-V110_ML_POLICY.embargoMinutes*MIN).toISOString(),
  holdoutStartInclusive:new Date(cut+V110_ML_POLICY.embargoMinutes*MIN).toISOString()};
 if(train.length<V110_ML_POLICY.minTrain||
  holdout.length<V110_ML_POLICY.minHoldout||
  progress.trainDays<V110_ML_POLICY.trainDaysMinimum||
  progress.holdoutDays<V110_ML_POLICY.holdoutDaysMinimum)
  return {...base,...progress,status:'INSUFFICIENT_SEPARATED_SAMPLES'};
 const model=fit(train);
 const sorted=train.map(r=>predict(model,r)).sort((a,b)=>b-a);
 const threshold=sorted[Math.ceil(train.length*V110_ML_POLICY.topTrainFraction)-1];
 const spread=sorted[0]-sorted.at(-1);
 const held=metrics(holdout);
 const selected=holdout.filter(r=>predict(model,r)>=threshold);
 const chosen=metrics(selected);
 const constantBrier=brier(holdout,()=>model.trainConstantProbability);
 const modelBrier=brier(holdout,r=>predict(model,r));
 const advantage=round(constantBrier-modelBrier,5);
 const lift=chosen.favorablePct===null?null:
  round(chosen.favorablePct-held.favorablePct,1);
 const meanLift=chosen.mean15mBps===null?null:
  round(chosen.mean15mBps-held.mean15mBps,2);
 const coveragePct=round(selected.length*100/holdout.length,1);
 const sufficientlyMany=selected.length>=V110_ML_POLICY.minSelectedHoldout&&
  coveragePct>=V110_ML_POLICY.minCoverage*100;
 const promising=spread>=0.02&&sufficientlyMany&&
  advantage>=V110_ML_POLICY.minBrierImprovement&&
  lift>=V110_ML_POLICY.minHitLiftPct&&
  meanLift>=V110_ML_POLICY.minMeanBpsLift&&
  chosen.favorable30mPct>=held.favorable30mPct;
 return {...base,...progress,modelTrained:true,
  status:promising?'HISTORICAL_HOLDOUT_PROMISING_ONLY':
   'HISTORICAL_HOLDOUT_NO_PROVEN_ADVANTAGE',
  modelFeatures:13,trainingBaselineHitPct:metrics(train).favorablePct,
  holdoutBaseline:held,
  holdoutSelected:{
   n:selected.length,coveragePct,
   // Sparse subsets must not be advertised as promising outcome rates.
   favorablePct:selected.length>=25?chosen.favorablePct:null,
   mean15mBps:selected.length>=25?chosen.mean15mBps:null,
   favorable30mPct:selected.length>=25?chosen.favorable30mPct:null
  },
  holdoutBrier:{constantTrainingRate:constantBrier,
   learnedModel:modelBrier,improvement:advantage},
  trainedTopFraction:V110_ML_POLICY.topTrainFraction,
  validationPassedHistoricalScreen:promising,
  // No probabilities, weights, secret journal rows or IDs are published.
  futurePredictionApproved:false};
}


// Distinct predeclared objective: precision of >=0.5% favorable 15m closes.
// Reuse only pre-publication features and separated historical days. The old
// direction model stays unchanged; no new data or live gate is required.
export function evaluateV110StrongTargetML(input,now=Date.now()){
 const base={mode:'V110_STRONG_TARGET_15M_ML_SHADOW',targetBps:50,
  horizonMinutes:15,topTrainFraction:0.1,modelTrained:false,
  historicalScreenOnly:true,readyForPromotion:false,ordersSent:0,
  liveChanges:0,recommendation:'KEEP_108',
  caveat:'Published forecast archive only. A 15m close >=0.5% is not a fill or guaranteed profit. Historical holdout is not an untouched prospective test.'};
 if(!Array.isArray(input)||input.length>V110_ML_POLICY.maxRecords||
  !Number.isSafeInteger(now))return {...base,status:'INVALID_INPUT'};
 const rows=eligible(input,now).map(r=>({...r,label:r.move15>=50?1:0}));
 const days=[...new Set(rows.map(r=>Math.floor(r.sentAt/DAY)))].sort((a,b)=>a-b);
 if(days.length<5)return {...base,status:'INSUFFICIENT_DAYS',eligible:rows.length};
 const split=Math.max(3,Math.min(days.length-2,Math.floor(days.length*0.7)));
 const cut=days[split]*DAY;
 const train=rows.filter(r=>r.sentAt<cut-30*MIN);
 const holdout=rows.filter(r=>r.sentAt>=cut+30*MIN);
 const positives=train.filter(r=>r.label===1).length;
 const progress={eligible:rows.length,trainN:train.length,holdoutN:holdout.length,
  trainDays:numDays(train),holdoutDays:numDays(holdout),trainStrong:positives,
  trainEndExclusive:new Date(cut-30*MIN).toISOString(),
  holdoutStartInclusive:new Date(cut+30*MIN).toISOString()};
 if(train.length<120||holdout.length<60||positives<20||
  train.length-positives<20||numDays(train)<3||numDays(holdout)<2)
  return {...base,...progress,status:'INSUFFICIENT_SEPARATED_TARGET_SAMPLES'};
 const model=fit(train);
 const scores=train.map(r=>predict(model,r)).sort((a,b)=>b-a);
 const threshold=scores[Math.ceil(train.length*base.topTrainFraction)-1];
 const selected=holdout.filter(r=>predict(model,r)>=threshold);
 const report=rs=>{
  const n=rs.length,strong=rs.filter(r=>r.label).length,
   adverse=rs.filter(r=>r.move15<=-50).length;
  return {n,days:numDays(rs),strong,veryStrong:rs.filter(r=>r.move15>=100).length,
   adverseAtLeast50Bps:adverse,
   strongPct:n>=25?round(100*strong/n,2):null,
   meanSignedBps:n>=25?round(rs.reduce((s,r)=>s+r.move15,0)/n,2):null,
   meanCostProxyBps:n>=25?round(rs.reduce((s,r)=>s+r.move15-22,0)/n,2):null};
 };
 const baseline=report(holdout),chosen=report(selected);
 const b0=brier(holdout,()=>model.trainConstantProbability),b1=brier(holdout,r=>predict(model,r));
 return {...base,...progress,modelTrained:true,status:'HISTORICAL_SCREEN_ONLY',
  modelFeatures:13,holdoutBaseline:baseline,holdoutSelected:chosen,
  coveragePct:round(100*selected.length/holdout.length,2),
  strongLiftPp:chosen.strongPct===null?null:round(chosen.strongPct-baseline.strongPct,2),
  holdoutBrier:{constantTrainingRate:b0,learnedModel:b1,improvement:round(b0-b1,5)},
  costProxyAssumptionBps:22};
}


// Timing objective: first OBSERVED checkpoint with a >=0.5% directional close.
// The old archive does not preserve all minute closes at this magnitude.
// Never call this the instant of onset or a first intraminute crossing.
export function evaluateV110StrongTimingML(input,now=Date.now()){
 const horizons=[5,10,15];
 const base={mode:'V110_STRONG_CHECKPOINT_TIMING_SHADOW',targetBps:50,horizons,
  topTrainFraction:0.1,modelTrained:false,historicalScreenOnly:true,
  liveChanges:0,ordersSent:0,readyForPromotion:false,recommendation:'KEEP_108',
  caveat:'First recorded checkpoint >=0.5%, not first actual crossing or start of a move. A 10m label can follow an unobserved earlier crossing. All NONE outcomes remain in the denominator. No live timing forecasts or proven profitability.'};
 if(!Array.isArray(input)||input.length>V110_ML_POLICY.maxRecords||
  !Number.isSafeInteger(now))return {...base,status:'INVALID_INPUT'};
 const rows=eligible(input,now).filter(r=>finite(r.move5)&&finite(r.move10))
  .map(r=>({...r,timing:horizons.find(h=>r['move'+h]>=50)??0}));
 const days=[...new Set(rows.map(r=>Math.floor(r.sentAt/DAY)))].sort((a,b)=>a-b);
 if(days.length<5)return {...base,status:'INSUFFICIENT_DAYS',eligible:rows.length};
 const cut=days[Math.max(3,Math.min(days.length-2,Math.floor(days.length*0.7)))]*DAY;
 const train=rows.filter(r=>r.sentAt<cut-30*MIN);
 const holdout=rows.filter(r=>r.sentAt>=cut+30*MIN);
 const count=(rs,h)=>rs.filter(r=>r.timing===h).length;
 const trainCounts=Object.fromEntries([0,...horizons].map(h=>[h,count(train,h)]));
 const progress={eligible:rows.length,trainN:train.length,holdoutN:holdout.length,
  trainDays:numDays(train),holdoutDays:numDays(holdout),trainCounts};
 if(train.length<120||holdout.length<60||numDays(train)<3||numDays(holdout)<2||
  horizons.some(h=>trainCounts[h]<20||train.length-trainCounts[h]<20))
  return {...base,...progress,status:'INSUFFICIENT_SEPARATED_TIMING_SAMPLES'};
 const models=horizons.map(h=>fit(train.map(r=>({...r,label:r.timing===h?1:0}))));
 const estimate=r=>{
  const scores=models.map(m=>predict(m,r));
  let index=0;
  for(let i=1;i<scores.length;i++)if(scores[i]>scores[index])index=i;
  return {horizon:horizons[index],score:scores[index]};
 };
 const scores=train.map(r=>estimate(r).score).sort((a,b)=>b-a);
 const threshold=scores[Math.ceil(train.length*base.topTrainFraction)-1];
 const fixed=horizons.reduce((a,b)=>trainCounts[b]>trainCounts[a]?b:a);
 const selected=holdout.filter(r=>estimate(r).score>=threshold);
 const report=rs=>{
  const n=rs.length,correct=rs.filter(r=>estimate(r).horizon===r.timing).length;
  return {n,days:numDays(rs),anyStrong:rs.filter(r=>r.timing!==0).length,
   exactCheckpoint:correct,fixedCheckpointHits:count(rs,fixed),
   exactCheckpointPct:n>=25?round(100*correct/n,2):null,
   fixedCheckpointPct:n>=25?round(100*count(rs,fixed)/n,2):null,
   byPredictedHorizon:Object.fromEntries(horizons.map(h=>{
    const group=rs.filter(r=>estimate(r).horizon===h);
    return [h,{n:group.length,correct:count(group,h),
     correctPct:group.length>=25?round(100*count(group,h)/group.length,2):null}];
   }))};
 };
 return {...base,...progress,status:'HISTORICAL_SCREEN_ONLY',modelTrained:true,
  fixedHorizonChosenOnTrain:fixed,holdoutBaseline:report(holdout),
  holdoutSelected:report(selected),coveragePct:round(100*selected.length/holdout.length,2)};
}


// A single immutable, prospective research trial. Persist parameters in the
// existing authenticated encrypted archive BEFORE future observations arrive.
// Never recompute training weights or thresholds during evaluation.
const STRONG_FORWARD_VERSION='v110-frozen-strong-forward-v1';
const STRONG_FORWARD_DAYS=7;
export function isV110StrongTrial(s){
 return !!s&&s.version===STRONG_FORWARD_VERSION&&
  Number.isSafeInteger(s.frozenAt)&&s.frozenAt>0&&
  s.endAt===s.frozenAt+STRONG_FORWARD_DAYS*DAY&&
  Number.isSafeInteger(s.trainN)&&s.trainN>=120&&
  Number.isSafeInteger(s.trainDays)&&s.trainDays>=3&&
  Number.isSafeInteger(s.trainStrong)&&s.trainStrong>=20&&s.trainStrong<=s.trainN-20&&
  Array.isArray(s.weights)&&s.weights.length===13&&s.weights.every(finite)&&
  finite(s.bias)&&finite(s.threshold)&&s.threshold>0&&s.threshold<1;
}
export function freezeV110StrongTrial(rows,now=Date.now()){
 if(!Array.isArray(rows)||rows.length>V110_ML_POLICY.maxRecords||
  !Number.isSafeInteger(now)||now<=0)return null;
 const train=eligible(rows,now).map(r=>({...r,label:r.move15>=50?1:0}));
 const positives=train.filter(r=>r.label).length;
 if(train.length<120||numDays(train)<3||positives<20||train.length-positives<20)return null;
 const model=fit(train);
 const scores=train.map(r=>predict(model,r)).sort((a,b)=>b-a);
 const state={version:STRONG_FORWARD_VERSION,frozenAt:now,endAt:now+STRONG_FORWARD_DAYS*DAY,
  trainN:train.length,trainDays:numDays(train),trainStrong:positives,
  weights:model.w,bias:model.b,threshold:scores[Math.ceil(scores.length*0.1)-1]};
 return isV110StrongTrial(state)?state:null;
}
export function evaluateV110StrongForward(rows,state,now=Date.now()){
 const base={mode:'V110_FROZEN_STRONG_FORWARD',version:STRONG_FORWARD_VERSION,
  targetBps:50,horizonMinutes:15,ordersSent:0,liveChanges:0,automaticPromotion:false,
  readyForPromotion:false,recommendation:'KEEP_108',
  limitation:'Published forecasts only; not all market moves or actual fills. Frozen weights and threshold; 30-minute spacing per symbol. Fixed seven-day prospective window, no rolling refit. Missing outcomes are excluded from metrics but reported. Cost proxy 22 bps; no verified spread, funding or execution.'};
 if(state==null)return {...base,status:'AWAITING_ENCRYPTED_WRITER_FREEZE'};
 if(!isV110StrongTrial(state)||!Array.isArray(rows)||rows.length>V110_ML_POLICY.maxRecords||
  !Number.isSafeInteger(now)||now<state.frozenAt)return {...base,status:'INVALID_TRIAL'};
 // The extra minute avoids observations at the exact freeze timestamp.
 // Count all matured published receipts, including missing outcome labels.
 const future=rows.filter(r=>r&&Number.isSafeInteger(r.sentAt)&&
  r.sentAt>=state.frozenAt+MIN&&r.sentAt<state.endAt&&r.sentAt+35*MIN<now);
 const unique=new Map();
 for(const r of future)if(/^[a-f0-9]{32}$/.test(r.id||'')&&
  /^[A-Z0-9]{2,24}$/.test(r.symbol||'')&&['LONG','SHORT'].includes(r.direction)&&
  ['STRONG','STANDARD','CAUTION'].includes(r.strength)&&!unique.has(r.id))unique.set(r.id,r);
 // Space before checking labels, so missing outcomes cannot change inclusion.
 const sampled=[],last=new Map();
 for(const r of [...unique.values()].sort((a,b)=>a.sentAt-b.sentAt||a.id.localeCompare(b.id))){
  if(last.has(r.symbol)&&r.sentAt-last.get(r.symbol)<30*MIN)continue;
  last.set(r.symbol,r.sentAt);sampled.push(r);
 }
 const model={w:state.weights,b:state.bias};
 const selected=sampled.filter(r=>predict(model,{x:features(r)})>=state.threshold);
 const report=rs=>{
  const observed=rs.filter(r=>r.windows?.[15]?.status==='OBSERVED'&&finite(r.windows[15].moveBps)&&Math.abs(r.windows[15].moveBps)<10000);
  const n=observed.length;
  const strong=observed.filter(r=>r.windows[15].moveBps>=50).length;
  const adverse=observed.filter(r=>r.windows[15].moveBps<=-50).length;
  const mean=n?observed.reduce((a,r)=>a+r.windows[15].moveBps,0)/n:null;
  return {candidates:rs.length,observed:n,missing:rs.length-n,days:numDays(observed),
   strong,adverseAtLeast50Bps:adverse,strongPct:n?round(100*strong/n,2):null,
   meanSignedBps:n?round(mean,2):null,meanCostProxyBps:n?round(mean-22,2):null};
 };
 const baseline=report(sampled),candidate=report(selected);
 const byDirection=Object.fromEntries(['LONG','SHORT'].map(side=>[side,{
  baseline:report(sampled.filter(r=>r.direction===side)),candidate:report(selected.filter(r=>r.direction===side))}]));
 const complete=now>=state.endAt+36*MIN;
 // Report only; no release authority. Sample thresholds are descriptive
 // screening criteria, not statistical independence or profitability proof.
 const enough=baseline.observed>=100&&candidate.observed>=40&&candidate.days>=5&&
  candidate.missing<=candidate.candidates*0.05&&baseline.missing<=baseline.candidates*0.05&&
  Object.values(byDirection).every(x=>x.candidate.observed>=20);
 const status=!complete?'COLLECTING_FROZEN_FORWARD':!enough?'INSUFFICIENT_FORWARD_SAMPLE':
  candidate.strongPct>baseline.strongPct&&candidate.meanCostProxyBps>0&&
  candidate.meanSignedBps>baseline.meanSignedBps?'FORWARD_REVIEW_REQUIRED':'NO_FORWARD_ADVANTAGE';
 return {...base,status,frozenAt:state.frozenAt,endAt:state.endAt,trainN:state.trainN,
  trainDays:state.trainDays,complete,baseline,candidate,byDirection,
  coveragePct:sampled.length?round(100*selected.length/sampled.length,2):null};
}
