// #417: hourly, event-driven review coordinator. The existing cron calls this
// once per hour; no minute-collector work, exchange requests, or order access.
import {createHash} from 'node:crypto';
import {account422} from './financial-reporting-372.mjs';
const M=60000,H=60*M,DAY=24*H;
export const ASTRA417='astra-continuous-417-v1';
export const ASTRA417_CURRENT='astra-continuous-417/v1/current.json';
const ROOT='astra-continuous-417/v1',DAYKEY=t=>new Date(t).toISOString().slice(0,10),MONTH=t=>DAYKEY(t).slice(0,7);
const dayStart=t=>Math.floor(t/DAY)*DAY,hourStart=t=>Math.floor(t/H)*H,windowOf=t=>Math.floor((t-dayStart(t))/(8*H));
const flags={notTrade:true,ordersSent:0,automaticPromotion:false,changesPortfolio:false};
const immutable={access:'private',allowOverwrite:false,addRandomSuffix:false,contentType:'application/json'};
const mutable={...immutable,allowOverwrite:true};
const count=x=>Number.isSafeInteger(x)&&x>=0?x:null;
export async function readContinuous417(read){
 try{const b=await read(ASTRA417_CURRENT,{access:'private',useCache:false});if(!b?.stream)return null;const t=await new Response(b.stream).text();if(t.length>32000)return null;const x=JSON.parse(t);return x?.policy===ASTRA417&&x.notTrade===true&&x.ordersSent===0&&x.automaticPromotion===false&&Number.isSafeInteger(x.checkedAt)?x:null;}catch{return null;}
}
async function legacyAttempt(path,read){
 // On an unavailable legacy lock read, conservatively reserve its quota.
 try{const b=await read(path,{access:'private'});if(!b?.stream)return null;const t=await new Response(b.stream).text();return t.length<=16000?JSON.parse(t)??{unknown:true}:{unknown:true};}catch{return {unknown:true};}
}
const compact=r=>r?{state:r.state,at:r.at,sourceSlot:r.sourceSlot??null,model:r.model??null,usage:r.usage??null,review:r.review??null,candidatePlan:r.candidatePlan??null}:null;
export function astraEvidence417(batch,brief){
 if(!brief)return null;
 // Compare actual new observations. Never include a timestamp alone in the
 // content digest, and never send holdout or raw trade IDs to the model.
 const {sourceSlot,...body}=brief;
 const e=batch.entryExit370,d=batch.dynamicDesk?.execution397;
 return {hash:createHash('sha256').update(JSON.stringify(body)).digest('hex'),
  pilotClosed:count(batch.unifiedPilot?.history?.length),
  paper420Epoch:batch.paper420?.startAt??null,paper420Closed:count(account422(batch.paper420)?.history?.length),
  studySince:e?.phase==='TRAIN'?e.since??null:null,studyResolved:e?.phase==='TRAIN'?count(e.resolved):null,
  shadowSince:d?.phase==='TRAIN'?d.phaseStart??null:null,shadowClosed:d?.phase==='TRAIN'?count(d.arms?.BASE_30?.stats?.trades):null};
}
export function astraMaterial417(e,previous,now){
 if(!e)return 'NO_TRAIN_COHORT';
 if(!previous?.evidence)return 'FIRST_CONTINUOUS_REVIEW';
 const p=previous.evidence;
 if(e.hash===p.hash)return null;
 const increased=(a,b,n)=>a!==null&&b!==null&&a-b>=n;
 if(increased(e.pilotClosed,p.pilotClosed,5))return 'NEW_CLOSED_TRADES';
 if(e.studySince===p.studySince&&increased(e.studyResolved,p.studyResolved,30))return 'NEW_TRAIN_OBSERVATIONS';
 if(e.shadowSince===p.shadowSince&&increased(e.shadowClosed,p.shadowClosed,6))return 'NEW_SHADOW_FILLS';
 if(e.studySince!==null&&e.studySince!==p.studySince&&(e.studyResolved??0)>=30)return 'NEW_TRAIN_EPOCH';
 if(e.shadowSince!==null&&e.shadowSince!==p.shadowSince&&(e.shadowClosed??0)>=6)return 'NEW_SHADOW_EPOCH';
 if(now-previous.at>=8*H)return 'CHANGED_TRAIN_HEARTBEAT';
 return null;
}
export function publicContinuous417(x,now){
 if(!x)return null;
 const sameDay=x.dayStart===dayStart(now),windows=sameDay?x.normalWindows??[]:[],incident=sameDay&&x.incidentUsed===true;
 return {...flags,policy:ASTRA417,state:x.lastCheck?.state??'SCHEDULED',cadence:'HOURLY_EVENT_DRIVEN',dayStart:dayStart(now),lastCheckAt:x.checkedAt,lastCheck:x.lastCheck??null,lastReview:x.lastReview??null,lastTrainingReview:x.lastTrainingReview??null,lastAttempt:x.lastAttempt??null,incident397:x.lastIncident??{state:'NOT_RECORDED'},maxAttemptsPerHour:1,maxAttemptsPerDay:4,maxNormalAttemptsPerDay:3,maxIncidentAttemptsPerDay:1,normalWindowsUTC:[0,8,16],normalAttemptsUsed:windows.length,incidentAttemptsUsed:Number(incident),projectBudgetUSD:5,budgetRefresh:'MONTHLY',budgetBlocked:x.blockedMonth===MONTH(now),nextCheckAt:hourStart(now)+55*M>now?hourStart(now)+55*M:hourStart(now)+H+55*M,localDiagnosticsEveryHour:true,normalTrigger:'MATERIAL_TRAIN_CHANGE_OR_CHANGED_8H_HEARTBEAT',incidentTrigger:'EXISTING_LOSS_REVIEW_397'};
}
export async function continuousReview417(batch,now,{token,enabled,read,write,briefFor,incidentFor,runModel,legacyDailyPath,legacyIncidentPath}){
 const stub={...flags,policy:ASTRA417,at:now,requests:0};
 if(!enabled)return {...stub,state:'DISABLED'};
 if(!Number.isSafeInteger(now))return {...stub,state:'INVALID_TIME'};
 const old=await readContinuous417(read),hour=hourStart(now),day=dayStart(now),root=ROOT+'/'+DAYKEY(now),b=root+'/hour-'+hour;
 // One durable hourly claim even when no review is due. A lost response or
 // duplicate invocation cannot produce a second request.
 if(old&&old.checkedAt>=hour)return {...stub,state:'ALREADY_CHECKED'};
 try{await write(b+'/attempt.json',JSON.stringify({...stub,sourceSlot:batch?.slot??null}),immutable);}catch{return {...stub,state:'ALREADY_CHECKED_OR_LOCK_UNAVAILABLE'};}
 const sameDay=old?.dayStart===day;
 let normalWindows=sameDay?[...(old.normalWindows??[])]:[],incidentUsed=sameDay&&old.incidentUsed===true;
 // Preserve pre-upgrade daily/incident attempts in the same UTC day.
 if(!sameDay){
  const [normal,incident]=await Promise.all([legacyAttempt(legacyDailyPath(now),read),legacyAttempt(legacyIncidentPath(now),read)]);
  if(normal)normalWindows=[Number.isSafeInteger(normal.at)&&dayStart(normal.at)===day?windowOf(normal.at):0];
  if(incident)incidentUsed=true;
 }
 const control={...flags,policy:ASTRA417,dayStart:day,checkedAt:now,normalWindows,incidentUsed,blockedMonth:old?.blockedMonth===MONTH(now)?old.blockedMonth:null,lastTrainingAttempt:old?.lastTrainingAttempt??null,lastTrainingReview:old?.lastTrainingReview??null,lastReview:old?.lastReview??null,lastIncident:old?.lastIncident??null,lastAttempt:old?.lastAttempt??null};
 let incidentContext=null;
 async function finish(result,reason=null){
  control.lastCheck={at:now,sourceSlot:batch?.slot??null,state:result.state,requests:result.requests??0,reason:reason??null,...(incidentContext?{incident:incidentContext}:{})};
  try{await write(ASTRA417_CURRENT,JSON.stringify(control),mutable);}catch{return {...result,state:'CONTROL_WRITE_FAILED',previousState:result.state,review:undefined,candidatePlan:undefined};}
  return {...result,reason,normalAttemptsUsed:control.normalWindows.length,incidentAttemptsUsed:Number(control.incidentUsed),budgetBlocked:control.blockedMonth===MONTH(now)};
 }
 if(typeof token!=='string'||!token)return finish({...stub,state:'OIDC_UNAVAILABLE'});
 if(!Number.isSafeInteger(batch?.slot)||batch.slot>now||now-batch.slot>5*M)return finish({...stub,state:'STALE_TRAINING_DATA'});
 if(control.blockedMonth)return finish({...stub,state:'BUDGET_OR_CREDITS_BLOCKED'});
 let incident=null,brief=null;
 // Incident monitoring must follow the reconciled active account. The old #347
 // is frozen after #420 activation; never fall back to it if current data fail.
 // Do not feed the paper wallet into TRAIN or candidate selection.
 const currentPaper=Object.hasOwn(batch,'paper420');
 incidentContext={source:currentPaper?'paper420':'unifiedPilot',currency:currentPaper?'EUR':'USD',state:'UNAVAILABLE',triggered:false};
 try{
  const pilot=currentPaper?account422(batch.paper420):batch.unifiedPilot;
  if(pilot&&(!currentPaper||pilot.slot===batch.slot))incident=incidentFor(pilot,batch.slot);
  if(incident){incidentContext.state=incident.state??'OBSERVED';incidentContext.triggered=incident.incident===true;}
  brief=briefFor(batch);
 }catch{return finish({...stub,state:'INPUT_UNAVAILABLE'});}
 const evidence=astraEvidence417(batch,brief),material=astraMaterial417(evidence,control.lastTrainingAttempt,now);
 let mode=null,reason=null;
 if(incident?.incident&&!control.incidentUsed){mode='incident';reason='MATERIAL_DETERIORATION';}
 else if(!brief)return finish({...stub,state:incident?.incident?'INCIDENT_QUOTA_USED':'NO_TRAIN_COHORT'});
 else if(!material)return finish({...stub,state:incident?.incident?'INCIDENT_QUOTA_USED':'NO_MATERIAL_CHANGE'});
 else if(control.normalWindows.includes(windowOf(now)))return finish({...stub,state:incident?.incident?'INCIDENT_QUOTA_USED':'REGULAR_WINDOW_USED'},material);
 else{mode='daily';reason=material;}
 const payload=mode==='incident'?{scope:'OWNER_PAPER_INCIDENT_DIAGNOSTIC_ONLY',source:incidentContext.source,currency:incidentContext.currency,sourceSlot:batch.slot,hour:incident.hour,limitations:incident.notes}:brief;
 if(Buffer.byteLength(JSON.stringify(payload))>6000)return finish({...stub,state:'BRIEF_SIZE_LIMIT'},reason);
 // Durable separate quota locks: three 8h UTC blocks for normal reviews
 // and one daily emergency reservation. Failed calls consume their quota.
 const quota=mode==='incident'?root+'/quota-incident.json':root+'/quota-normal-'+windowOf(now)+'.json';
 try{await write(quota,JSON.stringify({...stub,sourceSlot:batch.slot,reason}),immutable);}
 catch{
  if(mode==='incident')control.incidentUsed=true;
  else if(!control.normalWindows.includes(windowOf(now)))control.normalWindows.push(windowOf(now));
  return finish({...stub,state:'QUOTA_USED_OR_LOCK_UNAVAILABLE'},reason);
 }
 if(mode==='incident')control.incidentUsed=true;else control.normalWindows.push(windowOf(now));
 let result;
 try{result=await runModel({batch,now,token,brief:payload,cadence:mode,b,stub:{...stub,reviewKind:mode==='incident'?'INCIDENT':'TRAIN',trigger:reason}});}
 catch{result={...stub,requests:1,sourceSlot:batch.slot,state:'REQUEST_FAILED'};}
 control.lastAttempt={...compact(result),reviewKind:mode==='incident'?'INCIDENT':'TRAIN',trigger:reason,review:undefined,candidatePlan:undefined};
 if(mode==='daily'){
  control.lastTrainingAttempt={at:now,sourceSlot:batch.slot,state:result.state,evidence};
  if(result.state==='REVIEW_RECEIVED')control.lastTrainingReview=compact(result);
 }else control.lastIncident={...compact(result),source:incidentContext.source,currency:incidentContext.currency};
 if(result.state==='REVIEW_RECEIVED')control.lastReview=compact(result);
 if(result.state==='BUDGET_OR_CREDITS_BLOCKED')control.blockedMonth=MONTH(now);
 return finish(result,reason);
}
