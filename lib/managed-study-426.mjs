// Frozen TRAIN -> one disjoint HOLDOUT evaluation, research-only.
// Candidate selection is supplied by the existing Python Optuna process
// using only paired TRAIN metrics. No policy is applied to production.
import {createHash} from 'node:crypto';
import {compareManaged426,replayManaged426,validateFrames426,qualification426} from './managed-replay-426.mjs';
import {BASE_POLICY426} from './managed-policy-426.mjs';
const M=60000,EMBARGO=240*M,ARM={B:'managed-426-b-no-structure',C:'managed-426-c-entry-reclaim',D:'managed-426-d-joint'};
const flags={notTrade:true,ordersSent:0,automaticPromotion:false,changesPortfolio:false};
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
export function trainInput426(frames){
 const r=compareManaged426(frames);
 if(r.state!=='RESEARCH_ONLY'||r.aa!==true)throw Error('TRAIN_AA_OR_COVERAGE_FAILED');
 return {phase:'TRAIN',holdoutExposed:false,aa:true,framesHash:hash(frames),first:frames[0].slot,last:frames.at(-1).slot,replayManifestHash:r.manifestHash,arms:Object.fromEntries(Object.entries(r.arms).map(([k,v])=>[k,v.metrics])),...flags};
}
export function freezeStudy426(input,selection,holdoutBounds){
 if(input?.phase!=='TRAIN'||input.holdoutExposed!==false||input.aa!==true||selection?.phase!=='TRAIN'||selection.holdoutExposed!==false||selection.automaticPromotion!==false||selection.ordersSent!==0||selection.trials!==3||!['NO_TRAIN_CANDIDATE','REQUIRES_LOCKED_HOLDOUT'].includes(selection.state))throw Error('TRAIN_ONLY_REQUIRED');
 if(selection.candidate!==null&&!Object.hasOwn(ARM,selection.candidate))throw Error('UNKNOWN_CANDIDATE');
 if(!Array.isArray(holdoutBounds)||holdoutBounds.length!==5||holdoutBounds.some((w,i)=>![w.first,w.last].every(t=>Number.isSafeInteger(t)&&t%M===0)||w.first>w.last||w.first-(i?holdoutBounds[i-1].last:input.last)<EMBARGO))throw Error('INVALID_HOLDOUT_BOUNDS');
 if(selection.candidate){
  const a=input.arms.A,c=input.arms[selection.candidate];
  if(!a||!c||c.opportunities!==a.opportunities||!c.opportunities||a.open||a.pending||c.open||c.pending||!(c.stress1_5>0&&c.net>a.net&&c.drawdown<=a.drawdown))throw Error('NO_TRAIN_ADVANTAGE');
 }
 const manifest={schema:'managed-study-426-v1',train:{first:input.first,last:input.last,framesHash:input.framesHash,replayManifestHash:input.replayManifestHash,arms:input.arms},selection,holdoutBounds,embargoMinutes:240,...flags};
 return {...manifest,manifestHash:hash(manifest)};
}
export function evaluateFrozenStudy426(manifest,windows){
 const {manifestHash,...body}=manifest??{};
 if(body.schema!=='managed-study-426-v1'||manifestHash!==hash(body)||manifest.automaticPromotion!==false||manifest.ordersSent!==0)throw Error('MANIFEST_INVALID');
 if(!manifest.selection.candidate)return {...flags,state:'NO_TRAIN_CANDIDATE',manifestHash,promotion:false};
 if(!Array.isArray(windows)||windows.length!==5||windows.some((f,i)=>!validateFrames426(f)||f[0].slot!==manifest.holdoutBounds[i].first||f.at(-1).slot!==manifest.holdoutBounds[i].last))throw Error('HOLDOUT_MISMATCH');
 const id=ARM[manifest.selection.candidate];if(!id)throw Error('UNKNOWN_CANDIDATE');
 const results=windows.map(f=>{
  const a=replayManaged426(f,BASE_POLICY426),b=replayManaged426(f,id);
  if(a.state!=='REPLAYED'||b.state!=='REPLAYED')throw Error('HOLDOUT_INCOMPLETE');
  return {first:f[0].slot,last:f.at(-1).slot,framesHash:hash(f),baseline:a.metrics,candidate:b.metrics};
 });
 const sum=(k,field)=>results.reduce((n,x)=>n+x[k][field],0),max=(k,field)=>Math.max(...results.map(x=>x[k][field]));
 const qualification=qualification426({aa:true,independentValidation:false,independentOOS:0,windows:results.map(x=>({net:x.candidate.net})),net:sum('candidate','net'),baselineNet:sum('baseline','net'),stress1_5:sum('candidate','stress1_5'),drawdown:max('candidate','drawdown'),baselineDrawdown:max('baseline','drawdown'),holdoutExposed:false,actualFillsVerified:false,fundingVerified:false,actualCostsVerified:false});
 const report={state:'HOLDOUT_DIAGNOSTIC_ONLY',manifestHash,policyId:id,windows:results,qualification,independentValidation:false,promotion:false,...flags};
 return {...report,evidenceHash:hash(report)};
}
