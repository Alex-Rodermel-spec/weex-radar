// Authenticated private offline handoff. No new model calls, raw exports or live settings.
import {gapCoverage413,studyCoverage413} from './study-recovery-376.mjs';
import {isDeepStrictEqual} from 'node:util';
import {MEMORY_SYMBOLS} from '../memory-universe.mjs';
import {createHash} from 'node:crypto';
import {offlineOptunaPlan378,validateCandidatePlan378} from './dynamic-candidates-378.mjs';
import {ENTRY_EXIT_370,GROUPS_370,nominate370} from './entry-exit-370.mjs';
import {verifyPullbackReport393} from './pullback-auto-393.mjs';
const M=60000,SPAN=10080*M,MAX=24000;
const flags={notTrade:true,ordersSent:0,automaticPromotion:false};
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const digest=x=>createHash('sha256').update(JSON.stringify(canonical(x))).digest('hex');
const int=Number.isSafeInteger;
export const optunaPath380=since=>'optuna-370/v1/'+since+'/nomination.json';
const exactGroups=g=>g&&Object.keys(g).length===GROUPS_370.length&&GROUPS_370.every(k=>Object.hasOwn(g,k));
function validCoverage413(first,value){
 if(value==null)return gapCoverage413(first);
 const expected=gapCoverage413(first,value.gapSlots);
 return expected?.gapCount>0&&isDeepStrictEqual(expected,value)?expected:null;
}
function validReport(report,generatedAt){
 return report?.policy==='entry-exit-optuna-370-v1'&&report.phase==='TRAIN'&&report.complete===true&&report.state==='RESEARCH_ONLY'&&report.holdoutExposed===false&&report.ordersSent===0&&report.automaticPromotion===false&&typeof report.sourceSha256==='string'&&/^[a-f0-9]{64}$/.test(report.sourceSha256)&&int(report.sourceStart)&&report.sourceStart%M===0&&int(report.sourceEnd)&&report.sourceEnd===report.sourceStart+SPAN-M&&int(generatedAt)&&generatedAt>=report.sourceEnd&&!!validCoverage413(report.sourceStart,report.sourceCoverage);
}
function matchesNomination(report,groups){
 if(!exactGroups(groups)||!exactGroups(report?.groups))return false;
 for(const k of GROUPS_370){
  const expected=nominate370(groups[k]),got=report.groups[k];
  if(!got||got.nomination!==expected)return false;
  if(expected){const x=groups[k][expected];if(got.state!=='REQUIRES_HOLDOUT_FORWARD_PORTFOLIO'||!Number.isFinite(got.stressPerOpportunityBps)||Math.abs(got.stressPerOpportunityBps-x.stress/x.expected)>1e-8)return false;}
  else if(!['NO_TRAIN_WINNER','NO_COST_ADVANTAGE'].includes(got.state))return false;
 }
 return true;
}
// Executed only by the owner-controlled offline publisher after exact replay.
export function optunaEnvelope380(train,report,generatedAt){
 const coverage=validCoverage413(train?.first,train?.sourceCoverage);
 if(!coverage||!isDeepStrictEqual(train?.sourceCoverage??null,report?.sourceCoverage??null)||!report||train?.policy!=='entry-exit-train-370-v1'||train.phase!=='TRAIN'||train.complete!==true||train.holdoutExposed!==false||train.ordersSent!==0||train.automaticPromotion!==false||train.checked!==10080||train.pilotChecked!==coverage.pilotChecked||!int(train.first)||train.first%M||train.last!==train.first+SPAN-M||report?.sourceSha256!==train.sourceSha256||report.sourceStart!==train.first||report.sourceEnd!==train.last||!matchesNomination(report,train.groups))return null;
 // A valid negative outcome must also be published: it is evidence, not a candidate.
 if(!validReport(report,generatedAt))return null;
 return {policy:'optuna-private-intake-380-v1',generatedAt,trainDigest:digest(train.groups),report,...flags};
}
export function optunaStudyReady380(study,slot){
 return study?.policy===ENTRY_EXIT_370&&(study.universeSize??31)===MEMORY_SYMBOLS.length&&study.state!=='INCOMPLETE'&&!!studyCoverage413(study)&&int(study.since)&&study.since%M===0&&int(study.slot)&&study.slot<slot&&study.slot>=study.since+SPAN-M&&study.cycles>=10080&&Array.isArray(study.pending)&&!study.pending.some(p=>p.phase==='TRAIN')&&exactGroups(study.cohorts?.TRAIN);
}
export async function readOptunaCandidate380(study,slot,{read,timeoutMs=1200}={}){
 const status=(state,extra={})=>({state,...extra,...flags});
 if(!optunaStudyReady380(study,slot))return {status:status('WAITING_COMPLETE_TRAIN'),plan:null};
 let timer;try{
  const path=optunaPath380(study.since),load=async()=>{const b=await read(path,{access:'private',useCache:false});if(!b?.stream)return null;const t=await new Response(b.stream).text();if(t.length>MAX)throw Error('LIMIT');return JSON.parse(t);};
  const x=await Promise.race([load(),new Promise(resolve=>{timer=setTimeout(()=>resolve(null),timeoutMs);})]);
  if(!x)return {status:status('REPORT_NOT_AVAILABLE',{sourceStart:study.since}),plan:null};
  const r=x.report,coverage=studyCoverage413(study);
  if(!coverage||!isDeepStrictEqual(r?.sourceCoverage??null,coverage.gapCount?coverage:null)||x.policy!=='optuna-private-intake-380-v1'||x.notTrade!==true||x.ordersSent!==0||x.automaticPromotion!==false||x.trainDigest!==digest(study.cohorts.TRAIN)||!validReport(r,x.generatedAt)||x.generatedAt>=slot||r?.sourceStart!==study.since||r?.sourceEnd!==study.since+SPAN-M||!matchesNomination(r,study.cohorts.TRAIN))return {status:status('REPORT_REJECTED'),plan:null};
  const pullbackPlan=coverage.gapCount?null:verifyPullbackReport393(r.pullback393,r,x.generatedAt);
  const evidence={sourceStart:r.sourceStart,sourceEnd:r.sourceEnd,reportVerified:true,...(coverage.gapCount?{sourceCoverage:coverage,exactFullMinuteReplay:false}:{}),pullbackState:pullbackPlan?.state??'OPTIONAL_NOT_VERIFIED'};
  const proposed=offlineOptunaPlan378(r,x.generatedAt);
  if(!proposed)return {status:status(Object.values(r.groups).some(g=>g.nomination)?'VERIFIED_NO_SUPPORTED_HYPOTHESIS':'VERIFIED_NO_TRAIN_WINNER',evidence),plan:null,pullbackPlan};
  const plan=validateCandidatePlan378(proposed,slot);
  return plan?{status:status('VALIDATED_HYPOTHESIS',{...evidence,ids:plan.ids}),plan,pullbackPlan}:{status:status('NO_FRESH_SUPPORTED_HYPOTHESIS',evidence),plan:null,pullbackPlan};
 }catch{return {status:status('REPORT_UNAVAILABLE'),plan:null};}finally{clearTimeout(timer);}
}


