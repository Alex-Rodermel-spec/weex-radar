// Trusted, non-persistent Vercel Sandbox entry. No exchange keys or order API.
import {get,put} from '@vercel/blob';
import {readBatch} from '../lib/private-memory-reader-385.mjs';
import {fetchWorkerStatus384,selectTrainWindow384,runOptunaWorker384} from './weex-optuna-worker-384.mjs';
import {MAX_WIRE_376} from '../lib/checkpoint-storage-376.mjs';
import {pathToFileURL} from 'node:url';
export const CLOUD_MAX_READS=10081,CLOUD_MAX_BYTES=51000000000;
export const PROBE_CLAIM='optuna-cloud-385/claim/smoke-v2.json',PROBE_RESULT='optuna-cloud-385/probe-v2.json';
export const resultPath385=first=>'optuna-cloud-385/result/'+first+'.json';
const flags={notTrade:true,ordersSent:0,automaticPromotion:false,changesPortfolio:false};
export function budgetReader385(read=get,{maxReads=CLOUD_MAX_READS,maxBytes=CLOUD_MAX_BYTES,maxBlob=MAX_WIRE_376}={}){
 let count=0,bytes=0;
 const readBounded=async(path,options)=>{
  if(++count>maxReads)throw Error('READ_BUDGET');
  const r=await read(path,{...options,abortSignal:AbortSignal.timeout(60000)});
  if(!r?.stream)return r;
  const reader=r.stream.getReader();let n=0;
  const stream=new ReadableStream({
   async pull(controller){try{
    const part=await reader.read();
    if(part.done){controller.close();return;}
    n+=part.value.byteLength;bytes+=part.value.byteLength;
    if(n>maxBlob||bytes>maxBytes){await reader.cancel();controller.error(Error('BYTE_BUDGET'));return;}
    controller.enqueue(part.value);
   }catch(e){controller.error(e);}},
   cancel:reason=>reader.cancel(reason)
  });
  return {...r,stream};
 };
 return {read:readBounded,usage:()=>({reads:count,bytes})};
}
export function safeWorkerResult385(r,first,usage){
 const states=['PRIVATE_REPORT_VERIFIED','ALREADY_VERIFIED','WAITING_COMPLETE_TRAIN','BLOCKED_END_CHECKPOINT','BLOCKED_EXISTING_REPORT','ATTEMPT_BLOCKED'];
 const state=states.includes(r?.state)?r.state:'ATTEMPT_BLOCKED';
 return {policy:'optuna-cloud-result-385-v1',state,sourceStart:first,at:Date.now(),reads:usage.reads,downloadedBytes:usage.bytes,...flags};
}
export async function cloudWorker385(first,{statusFetch=fetchWorkerStatus384,worker=runOptunaWorker384,read=get,write=put}={}){
 if(!Number.isSafeInteger(first)||first%60000)throw Error('EPOCH_REQUIRED');
 const budget=budgetReader385(read);
 let r;
 try{
  const status=await statusFetch(),now=Date.now(),w=selectTrainWindow384(status,now);
  // An old scheduled launch must not train a different epoch.
  if(w?.first!==first)r={state:'WAITING_COMPLETE_TRAIN'};
  else r=await worker(status,{now,read:t=>readBatch(t,budget.read),readReport:read,writeReport:write});
 }catch{r={state:'ATTEMPT_BLOCKED'};}
 const safe=safeWorkerResult385(r,first,budget.usage());
 await write(resultPath385(first),JSON.stringify(safe),{access:'private',allowOverwrite:false,addRandomSuffix:false,contentType:'application/json'});
 return safe;
}
export async function blobProbe385(read=get,write=put){
 const b=await read(PROBE_CLAIM,{access:'private',useCache:false});
 if(!b?.stream)throw Error('PROBE_CLAIM_MISSING');
 const claim=JSON.parse(await new Response(b.stream).text());
 if(claim?.policy!=='optuna-cloud-claim-385-v1'||claim.kind!=='SMOKE'||claim.ordersSent!==0)throw Error('PROBE_INVALID');
 const result={policy:'optuna-cloud-probe-385-v1',state:'VERIFIED',at:Date.now(),...flags};
 const body=JSON.stringify(result);
 await write(PROBE_RESULT,body,{access:'private',allowOverwrite:false,addRandomSuffix:false,contentType:'application/json'});
 const check=await read(PROBE_RESULT,{access:'private',useCache:false});
 if(!check?.stream||await new Response(check.stream).text()!==body)throw Error('PROBE_READBACK');
 return result;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 process.umask(0o077);
 if(process.argv[2]==='--smoke'){console.log('WEEX CLOUD JS IMPORTS OK');}
 else try{
  if(!process.env.BLOB_READ_WRITE_TOKEN)throw Error('AUTH');
  if(process.argv[2]==='--probe'){await blobProbe385();console.log('WEEX PRIVATE CONTROL READBACK OK');}
  else {
  const r=await cloudWorker385(Number(process.argv[2]));
  console.log(JSON.stringify(r));if(!['PRIVATE_REPORT_VERIFIED','ALREADY_VERIFIED'].includes(r.state))process.exitCode=1;
  }
 }catch{console.error('WEEX CLOUD WORKER BLOCKED');process.exitCode=1;}
}
