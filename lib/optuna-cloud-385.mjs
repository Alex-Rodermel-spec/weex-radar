// Separate bounded Vercel research scheduler. No exchange keys or orders.
// Only a full exact TRAIN can launch a single private, disposable worker.
import {get,put} from '@vercel/blob';
import {readBatch} from './private-memory-reader-385.mjs';
import {optunaPath380,optunaStudyReady380,readOptunaCandidate380} from './optuna-intake-380.mjs';
import {fetchWorkerStatus384,selectTrainWindow384} from '../scripts/weex-optuna-worker-384.mjs';
import {PROBE_CLAIM,PROBE_RESULT,resultPath385,CLOUD_MAX_BYTES,CLOUD_MAX_READS} from '../scripts/weex-cloud-optuna-385.mjs';
import {cloudFiles385} from './optuna-cloud-files-385.mjs';
import {dirname} from 'node:path';
const M=60000,SPAN=10080*M,WORKER_TTL=4*60*M,SMOKE_TTL=7*M,CWD='/vercel/sandbox';
export const CLOUD_CONTROL='optuna-cloud-385/control.json';
const POLICY='optuna-cloud-385-v1';
const flags={notTrade:true,ordersSent:0,automaticPromotion:false,changesPortfolio:false};
const record=(state,extra={})=>({policy:POLICY,state,...extra,...flags});
const validEpoch=t=>Number.isSafeInteger(t)&&t>=0&&t%M===0;
const workerName=t=>'weex-optuna-385-'+t;
const SMOKE_NAME='weex-optuna-385-smoke-v1';
const reg={allow:{'registry.npmjs.org':[],'pypi.org':[],'files.pythonhosted.org':[]}};
const stateCore=s=>({smokeVerifiedAt:s?.smokeVerifiedAt??null,sourceStart:s?.sourceStart??null,sourceEnd:s?.sourceEnd??null});
export function publicCloud385(s,enabled=true){
 const fields=stateCore(s);
 return record(enabled?(s?.policy===POLICY?s.state:'AWAITING_FIRST_CRON'):'DISABLED',{
  ...fields,connected:!!(enabled&&s?.smokeVerifiedAt),nextCheckAt:s?.nextCheckAt??null,
  checkedAt:s?.checkedAt??null,startedAt:s?.startedAt??null,expiresAt:s?.expiresAt??null,
  resultState:s?.resultState??null,budget:{maxReads:CLOUD_MAX_READS,maxBytes:CLOUD_MAX_BYTES,maxRuntimeMinutes:240,vcpus:1},
  syntheticSmokeOnly:true,marketProfitProven:false
 });
}
async function json(path,read){
 const v=await read(path,{access:'private'});
 if(!v?.stream)return null;
 const body=await new Response(v.stream).text();
 if(body.length>32000)throw Error('CONTROL_SIZE');
 return JSON.parse(body);
}
export async function getCloudControl385(read=get){
 const s=await json(CLOUD_CONTROL,read);
 if(s!==null&&(s.policy!==POLICY||s.notTrade!==true||s.ordersSent!==0||s.automaticPromotion!==false))throw Error('CONTROL_INVALID');
 return s;
}
async function save(s,write){await write(CLOUD_CONTROL,JSON.stringify(s),{access:'private',allowOverwrite:true,addRandomSuffix:false,contentType:'application/json',cacheControlMaxAge:60});return s;}
async function claim(path,kind,now,write,sourceStart=null){
 try{return await write(path,JSON.stringify({policy:'optuna-cloud-claim-385-v1',kind,sourceStart,at:now,...flags}),{access:'private',allowOverwrite:false,addRandomSuffix:false,contentType:'application/json'});}
 catch{return null;}// Never retry a paid launch if lock or storage is uncertain.
}
function authorizedHosts(url){
 const u=new URL(url);
 if(u.protocol!=='https:'||!/^([a-z0-9-]+)\.private\.blob\.vercel-storage\.com$/.test(u.hostname))throw Error('PRIVATE_STORE_HOST_REQUIRED');
 return {allow:{[u.hostname]:[],'blob.vercel-storage.com':[],'weex-radar.vercel.app':[]}};
}
async function checked(box,cmd,args,env){
 const r=await box.runCommand({cmd,args,cwd:CWD,...(env?{env}:{})});
 if(r.exitCode!==0)throw Error('SETUP_COMMAND_FAILED');
}
async function setup(box,files){
 const dirs=[...new Set(files.map(x=>dirname(x.path)).filter(x=>x!=='.'))].sort((a,b)=>a.length-b.length);
 for(const d of dirs)await box.mkDir(d);
 for(let i=0;i<files.length;i+=24)await box.writeFiles(files.slice(i,i+24));
 await checked(box,'npm',['install','--ignore-scripts','--no-audit','--no-fund']);
 await checked(box,'python3',['-m','venv','.venv-optuna']);
 await checked(box,CWD+'/.venv-optuna/bin/pip',['install','--disable-pip-version-check','--no-cache-dir','-r','requirements-optuna-384.txt']);
 await checked(box,'node',['scripts/weex-cloud-optuna-385.mjs','--smoke']);
 await checked(box,CWD+'/.venv-optuna/bin/python',['scripts/weex-optuna-smoke-384.py']);
}
async function getSDK(sdk){return sdk??(await import('@vercel/sandbox')).Sandbox;}
async function stopNamed(name,sdk){
 try{const box=await (await getSDK(sdk)).get({name,resume:false});if(['running','pending'].includes(box.status))await box.stop();return true;}catch{return false;}
}
function epochView(status){
 const since=status?.entryExit370?.since;
 return validEpoch(since)?{sourceStart:since,sourceEnd:since+SPAN-M}:null;
}
export async function cloudCron385({now=Date.now(),env=process.env,read=get,write=put,privateRead=readBatch,statusFetch=fetchWorkerStatus384,packageFiles=cloudFiles385,sdk}={}){
 const previous=await getCloudControl385(read);
 if(env.VERCEL_ENV!=='production'||env.WEEX_OPTUNA_CLOUD_ENABLED!=='true'||env.WEEX_MEMORY_ENABLED!=='true')return publicCloud385(previous,false);
 if(!env.BLOB_READ_WRITE_TOKEN)return record('BLOCKED_PRIVATE_CREDENTIAL');
 const commitStatus=async(state,extra={})=>publicCloud385(await save(record(state,{...stateCore(previous),checkedAt:now,...extra}),write));
 // A detached worker is observed without resuming it. Stop it after a result.
 if(previous?.state==='WORKER_RUNNING'&&validEpoch(previous.sourceStart)){
  const first=previous.sourceStart,done=await json(resultPath385(first),read),report=await json(optunaPath380(first),read);
  if(done||report||now>=previous.expiresAt){
   let verified=false;
   if(report){
    const end=await privateRead(first+SPAN-M);
    if(end?.entryExit370?.since===first){const x=await readOptunaCandidate380(end.entryExit370,Math.floor(now/M)*M,{read:async()=>({stream:new Response(JSON.stringify(report)).body})});verified=x.status.reportVerified===true;}
   }
   const stopped=await stopNamed(workerName(first),sdk);
   return commitStatus(verified?'REPORT_VERIFIED':'WORKER_BLOCKED',{resultState:verified?'PRIVATE_REPORT_VERIFIED':done?.state??'TIME_LIMIT',stopped,nextCheckAt:now+24*60*M});
  }
  try{
   const box=await (await getSDK(sdk)).get({name:workerName(first),resume:false});
   if(!['running','pending'].includes(box.status))return commitStatus('WORKER_BLOCKED',{resultState:'SANDBOX_STOPPED',nextCheckAt:now+24*60*M});
  }catch{return publicCloud385(previous);}
  return publicCloud385(previous);
 }
 // One real smoke: installed Python/Node, and verified private tiny Blob roundtrip.
 if(!previous?.smokeVerifiedAt){
  const existing=await json(PROBE_RESULT,read);
  if(existing?.policy==='optuna-cloud-probe-385-v1'&&existing.state==='VERIFIED'&&existing.ordersSent===0){
   await stopNamed(SMOKE_NAME,sdk);return commitStatus('CONNECTED',{smokeVerifiedAt:existing.at,nextCheckAt:now});
  }
  if(previous?.state==='SMOKE_RUNNING'&&now-previous.checkedAt>SMOKE_TTL){await stopNamed(SMOKE_NAME,sdk);return commitStatus('SMOKE_BLOCKED',{resultState:'SMOKE_TIME_LIMIT'});}
  const lock=await claim(PROBE_CLAIM,'SMOKE',now,write);
  if(!lock)return publicCloud385(previous??record('SMOKE_LOCKED',{checkedAt:now}));
  let box,verified=false;
  try{
   await save(record('SMOKE_RUNNING',{checkedAt:now}),write);
   box=await (await getSDK(sdk)).create({name:SMOKE_NAME,persistent:false,timeout:SMOKE_TTL,resources:{vcpus:1},networkPolicy:reg});
   await setup(box,await packageFiles());
   await box.update({networkPolicy:authorizedHosts(lock.url)});
   await checked(box,'node',['scripts/weex-cloud-optuna-385.mjs','--probe'],{BLOB_READ_WRITE_TOKEN:env.BLOB_READ_WRITE_TOKEN});
   const probe=await json(PROBE_RESULT,read);
   verified=probe?.policy==='optuna-cloud-probe-385-v1'&&probe.state==='VERIFIED'&&probe.ordersSent===0;
   if(!verified)throw Error('PROBE_FAILED');
   const st=await statusFetch().catch(()=>null),epoch=epochView(st);
   return commitStatus('WAITING_COMPLETE_TRAIN',{smokeVerifiedAt:probe.at,...epoch,nextCheckAt:epoch?Math.max(now,epoch.sourceEnd+M):now+5*M});
  }catch{return commitStatus('SMOKE_BLOCKED',{resultState:'SETUP_OR_PRIVATE_PROBE_FAILED'});}
  finally{if(box)try{await box.stop();}catch{}}
 }
 // No heavyweight read while waiting for the predeclared TRAIN boundary.
 if(Number.isSafeInteger(previous.nextCheckAt)&&now<previous.nextCheckAt)return publicCloud385(previous);
 const status=await statusFetch(),epoch=epochView(status),w=selectTrainWindow384(status,now);
 if(!epoch)return commitStatus('WAITING_FRESH_STATUS',{nextCheckAt:now+5*M});
 if(previous.sourceStart===epoch.sourceStart&&['REPORT_VERIFIED','WORKER_BLOCKED','LAUNCH_BLOCKED','ALREADY_REPORTED'].includes(previous.state))return commitStatus(previous.state,{resultState:previous.resultState,nextCheckAt:now+24*60*M});
 if(!w)return commitStatus('WAITING_COMPLETE_TRAIN',{...epoch,nextCheckAt:Math.max(now+5*M,epoch.sourceEnd+M)});
 const end=await privateRead(w.last),study=end?.entryExit370;
 if(end?.slot!==w.last||study?.since!==w.first||study?.slot!==w.last||study?.cycles!==10080||study?.pending?.length!==0||!optunaStudyReady380(study,Math.floor(now/M)*M))return commitStatus('WAITING_EXACT_END',{...epoch,nextCheckAt:now+15*M});
 const report=await json(optunaPath380(w.first),read);
 if(report){
  const x=await readOptunaCandidate380(study,Math.floor(now/M)*M,{read:async()=>({stream:new Response(JSON.stringify(report)).body})});
  return commitStatus(x.status.reportVerified?'ALREADY_REPORTED':'LAUNCH_BLOCKED',{...epoch,resultState:x.status.state,nextCheckAt:now+24*60*M});
 }
 const lock=await claim('optuna-cloud-385/claim/epoch-'+w.first+'.json','TRAIN',now,write,w.first);
 if(!lock){
  const current=await getCloudControl385(read);
  if(current?.state==='WORKER_RUNNING'||current?.state==='REPORT_VERIFIED')return publicCloud385(current);
  const marker=await json('optuna-cloud-385/claim/epoch-'+w.first+'.json',read);
  if(!marker||now-marker.at<10*M)return publicCloud385(record('LAUNCH_LOCKED',{...stateCore(previous),...epoch,checkedAt:now}));
  return commitStatus('LAUNCH_BLOCKED',{...epoch,resultState:'IMMUTABLE_ATTEMPT_EXISTS',nextCheckAt:now+24*60*M});
 }
 let box,detached=false;
 try{
  // Write running state before spawning. A crash can never allocate a second VM.
  await save(record('WORKER_RUNNING',{...stateCore(previous),...epoch,checkedAt:now,startedAt:now,expiresAt:now+WORKER_TTL,...flags}),write);
  box=await (await getSDK(sdk)).create({name:workerName(w.first),persistent:false,timeout:WORKER_TTL,resources:{vcpus:1},networkPolicy:reg});
  await setup(box,await packageFiles());
  await box.update({networkPolicy:authorizedHosts(lock.url)});
  await box.runCommand({cmd:'node',args:['scripts/weex-cloud-optuna-385.mjs',String(w.first)],cwd:CWD,detached:true,timeoutMs:WORKER_TTL-5*M,env:{BLOB_READ_WRITE_TOKEN:env.BLOB_READ_WRITE_TOKEN,WEEX_OPTUNA_PYTHON:CWD+'/.venv-optuna/bin/python'}});
  detached=true;
  return publicCloud385(record('WORKER_RUNNING',{...stateCore(previous),...epoch,checkedAt:now,startedAt:now,expiresAt:now+WORKER_TTL}));
 }catch{return commitStatus('WORKER_BLOCKED',{...epoch,resultState:'LAUNCH_FAILED',nextCheckAt:now+24*60*M});}
 finally{if(box&&!detached)try{await box.stop();}catch{}}
}
