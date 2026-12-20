// Owner-controlled compute only. Never run this with private Blob credentials
// in GitHub CI, a shared runner, a browser or an exchange-connected process.
// The public status is an eligibility hint; exact private source is authoritative.
import {get,put} from '@vercel/blob';
import {readBatch} from '../lib/private-memory-reader-385.mjs';
import {compact370} from './weex-private-export-370.mjs';
import {replay370} from './weex-entry-exit-370.mjs';
import {optunaEnvelope380,optunaPath380,optunaStudyReady380,readOptunaCandidate380} from '../lib/optuna-intake-380.mjs';
import {studyCoverage413} from '../lib/study-recovery-376.mjs';
import {ENTRY_EXIT_370} from '../lib/entry-exit-370.mjs';
import {execFile} from 'node:child_process';
import {promisify,isDeepStrictEqual} from 'node:util';
import {MEMORY_SYMBOLS,memoryGroup} from '../memory-universe.mjs';
import {sessionForMarket} from '../lib/mega-market-entry.mjs';
import {createTrain393,collectTrain393,finishTrain393,verifyPullbackReport393} from '../lib/pullback-auto-393.mjs';
import {mkdtemp,readFile,writeFile,rm,mkdir,lstat,open} from 'node:fs/promises';
import {join,isAbsolute} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
const M=60000,COUNT=10080,SPAN=COUNT*M,MAX_REPORT=24000;
const STATUS='https://weex-radar.vercel.app/api/signals?mode=evolution-status';
const flags={notTrade:true,ordersSent:0,automaticPromotion:false,changesPortfolio:false};
const result=(state,extra={})=>({state,...extra,...flags});
const int=Number.isSafeInteger;
export function selectTrainWindow384(status,now=Date.now()){
 const s=status?.entryExit370;
 if(status?.state!=='FRESH'||status.ordersSent!==0||status.notTrade!==true||!int(status.completedAt)||status.completedAt>now||now-status.completedAt>=3*M||s?.policy!==ENTRY_EXIT_370||s.state!=='SHADOW'||!int(s.since)||s.since%M||!int(s.slot)||s.slot!==status.slot||s.cycles<COUNT||!studyCoverage413(s))return null;
 const end=s.since+SPAN-M;
 return s.slot>=end&&now>=end+M?{first:s.since,last:end,count:COUNT}:null;
}
export async function fetchWorkerStatus384(){
 const r=await fetch(STATUS,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error('STATUS_UNAVAILABLE');
 const raw=await r.text();if(raw.length>16000000)throw Error('STATUS_SIZE');
 return JSON.parse(raw);
}
export async function optimizePython384(train,{python=process.env.WEEX_OPTUNA_PYTHON??'python3'}={}){
 const temp=await mkdtemp(join(tmpdir(),'weex-optuna-'));
 try{
  const input=join(temp,'train.json'),output=join(temp,'nomination.json');
  await writeFile(input,JSON.stringify(train),{flag:'wx',mode:0o600});
  // No Blob credential or exchange key is inherited by Python.
  const env={PATH:process.env.PATH??'/usr/bin:/bin',PYTHONNOUSERSITE:'1',PYTHONDONTWRITEBYTECODE:'1'};
  await promisify(execFile)(python,[fileURLToPath(new URL('./weex-optuna-entry-exit-370.py',import.meta.url)),input,output],{env,timeout:120000,maxBuffer:256000});
  const body=await readFile(output,'utf8');if(body.length>64000)throw Error('NOMINATION_SIZE');
  return JSON.parse(body);
 }finally{await rm(temp,{recursive:true,force:true});}
}
// At most 10080 TRAIN observations plus one lineage-only predecessor.
// Read sequentially, stream in memory, no raw export to disk or external tools.
// The last batch is checked up-front and reused; never fetch HOLDOUT.
export async function runOptunaWorker384(status,{now=Date.now(),read=readBatch,readReport=get,writeReport=put,optimize=optimizePython384,replay=replay370}={}){
 const window=selectTrainWindow384(status,now);
 if(!window)return result('WAITING_COMPLETE_TRAIN');
 const {first,last}=window,slot=Math.floor(now/M)*M;
 const end=await read(last),study=end?.entryExit370;
 if(end?.slot!==last||study?.slot!==last||study?.since!==first||study?.cycles!==COUNT||study?.pending?.length!==0||!optunaStudyReady380(study,slot))return result('BLOCKED_END_CHECKPOINT',{sourceStart:first});
 const coverage=studyCoverage413(study),gapSlots=coverage.gapSlots,gapSet=new Set(gapSlots);
 const path=optunaPath380(first),existing=await readReport(path,{access:'private',useCache:false});
 if(existing?.stream){
  const check=await readOptunaCandidate380(study,slot,{read:async()=>existing});
  return result(check.status.reportVerified?'ALREADY_VERIFIED':'BLOCKED_EXISTING_REPORT',{sourceStart:first,intake:check.status.state});
 }
 const seed=await read(first);
 if(seed?.slot!==first)throw Error('MISSING_TRAIN_SEED');
 const predecessor=seed.entryExit370?.previousEpoch379?await read(first-M):null;
 if(seed.entryExit370?.previousEpoch379&&predecessor?.slot!==first-M)throw Error('MISSING_SEED_PREDECESSOR');
 // Optional fixed #393 research is computed from the SAME already-read
 // TRAIN batches. It must not extend the worker's reads or block #370.
 const sidecar=createTrain393(first);
 const workerStart=performance.now();
 async function* trainOnly(){
  for(let t=first;t<=last;t+=M){
   if(gapSet.has(t)){yield {policy:'market-memory-gap-413-v1',slot:t};continue;}
   const b=t===first?seed:t===last?end:await read(t);
   if(b?.slot!==t)throw Error('MISSING_TRAIN_BATCH');
   const compact=compact370(b);
   if(performance.now()-workerStart>210*60*1000)sidecar.aborted='WORKER_BUDGET';
   if(!gapSlots.length&&!sidecar.aborted)try{collectTrain393(sidecar,compact,{groupOf:memoryGroup,session:sessionForMarket,expectedSymbols:MEMORY_SYMBOLS});}catch{sidecar.aborted='OPTIONAL_ERROR';}
   yield compact;
  }
 }
 const train=await replay(trainOnly(),{seedPrevious:predecessor,declaredGaps:gapSlots});
 if(train?.complete!==true||train.first!==first||train.last!==last||train.checked!==COUNT||train.pilotChecked!==coverage.pilotChecked||train.holdoutExposed!==false||(gapSlots.length?!isDeepStrictEqual(train.sourceCoverage,coverage):train.sourceCoverage!=null))throw Error('EXACT_TRAIN_REPLAY_REQUIRED');
 let pullbackTrain=null;
 try{if(!gapSlots.length)pullbackTrain=finishTrain393(sidecar,train);}catch{/* Optional research never blocks primary. */}
 if(pullbackTrain)train.pullbackTrain393=pullbackTrain;
 const report=await optimize(train),generatedAt=Math.max(now,Date.now());
 let optional=report?.pullback393;
 const {pullback393:ignored,...primary}=report??{};
 if(!pullbackTrain||!isDeepStrictEqual(optional?.train,pullbackTrain)||!verifyPullbackReport393(optional,primary,generatedAt))optional=null;
 let envelope=optunaEnvelope380(train,optional?{...primary,pullback393:optional}:primary,generatedAt);
 if(!envelope)throw Error('OPTUNA_REPORT_REJECTED');
 let body=JSON.stringify(envelope);
 if(body.length>MAX_REPORT&&optional){optional=null;envelope=optunaEnvelope380(train,primary,generatedAt);body=JSON.stringify(envelope);}
 if(body.length>MAX_REPORT)throw Error('ENVELOPE_SIZE');
 await writeReport(path,body,{access:'private',allowOverwrite:false,addRandomSuffix:false,contentType:'application/json'});
 const saved=await readReport(path,{access:'private',useCache:false});
 if(!saved?.stream||await new Response(saved.stream).text()!==body)throw Error('REPORT_READBACK_FAILED');
 return result('PRIVATE_REPORT_VERIFIED',{sourceStart:first,sourceEnd:last,checked:train.checked,pilotChecked:train.pilotChecked,...(gapSlots.length?{gapCount:gapSlots.length,observedCount:coverage.observedCount}:{}),winners:Object.values(report.groups).filter(g=>g.nomination).length,pullback393:optional?.state??'OPTIONAL_NOT_VERIFIED'});
}
// Persistent exclusive attempt marker prevents hourly retries from repeatedly
// downloading an entire week if a data/compute failure needs investigation.
// Operator may remove the marker after resolving the failure; never auto-delete.
async function claimAttempt(dir,first){
 if(!isAbsolute(dir))throw Error('ABSOLUTE_PRIVATE_STATE_DIR_REQUIRED');
 await mkdir(dir,{recursive:true,mode:0o700});
 const stat=await lstat(dir);
 if(!stat.isDirectory()||stat.isSymbolicLink()||(stat.mode&0o077)!==0||(process.getuid&&stat.uid!==process.getuid()))throw Error('PRIVATE_STATE_DIR_REQUIRED');
 const path=join(dir,'epoch-'+first+'.json');
 try{
  const file=await open(path,'wx',0o600);
  try{await file.writeFile(JSON.stringify(result('ATTEMPT_STARTED',{sourceStart:first,at:Date.now()})));await file.sync();}finally{await file.close();}
  return path;
 }catch(e){if(e.code==='EEXIST')return null;throw e;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 process.umask(0o077);
 const mode=process.argv[2]??'--check';
 try{
  if(!['--check','--run'].includes(mode))throw Error('USE_CHECK_OR_RUN');
  const status=await fetchWorkerStatus384(),now=Date.now(),w=selectTrainWindow384(status,now);
  if(!w||mode==='--check')console.log(JSON.stringify(result(w?'READY_FOR_PRIVATE_REPLAY':'WAITING_COMPLETE_TRAIN',{sourceStart:w?.first??status?.entryExit370?.since??null})));
  else {
   if(!process.env.BLOB_READ_WRITE_TOKEN)throw Error('AUTHORIZED_PRIVATE_BLOB_TOKEN_REQUIRED');
   const dir=process.env.WEEX_OPTUNA_STATE_DIR;if(!dir)throw Error('PRIVATE_STATE_DIR_REQUIRED');
   const path=await claimAttempt(dir,w.first);
   if(!path)console.log(JSON.stringify(result('ATTEMPT_ALREADY_RECORDED',{sourceStart:w.first})));
   else{
    try{const r=await runOptunaWorker384(status,{now});await writeFile(path,JSON.stringify(r),{mode:0o600});console.log(JSON.stringify(r));}
    catch(e){await writeFile(path,JSON.stringify(result('ATTEMPT_BLOCKED',{sourceStart:w.first,at:Date.now()})),{mode:0o600});throw e;}
   }
  }
 }catch(e){
  // Never write exception messages from private data, SDKs or child processes.
  console.error(JSON.stringify(result('WORKER_BLOCKED',{reason:'CHECK_LOCAL_CONFIGURATION_AND_PARITY'})));process.exitCode=1;
 }
}

