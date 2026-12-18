// Persist the existing hourly diagnostic so missing log ingestion cannot hide it.
import {get,put} from '@vercel/blob';
import {createHash} from 'node:crypto';
const M=60000,H=60*M,OFFSET=55*M,MAX=65536;
const path=t=>'market-memory/hourly-exit-376/'+t+'.json';
const digest=t=>createHash('sha256').update(t).digest('hex');
export const scheduledHour376=now=>Math.floor((now-OFFSET)/H)*H+OFFSET;
const flags={notTrade:true,ordersSent:0,automaticPromotion:false,changesPortfolio:false};
async function readReport(t,read){
 try{
  const blob=await read(path(t),{access:'private'});if(!blob?.stream)return null;
  const raw=await new Response(blob.stream).text();if(Buffer.byteLength(raw)>MAX)return null;
  const x=JSON.parse(raw);
  if(x?.policy!=='hourly-exit-report-376-v1'||x.bucket!==t||x.sha256!==digest(JSON.stringify(x.report))||x.report?.notTrade!==true||x.report?.ordersSent!==0)return null;
  return x;
 }catch{return null;}
}
export async function saveHourlyExit376(report,now,{read=get,write=put}={}){
 const bucket=scheduledHour376(now);
 if(!Number.isSafeInteger(now)||report?.notTrade!==true||report?.ordersSent!==0||report?.automaticPromotion!==false||now-bucket>10*M)return {state:'NOT_SCHEDULED',...flags};
 const doc={policy:'hourly-exit-report-376-v1',bucket,at:now,report,sha256:digest(JSON.stringify(report))},raw=JSON.stringify(doc);
 if(Buffer.byteLength(raw)>MAX)return {state:'REPORT_SIZE_LIMIT',...flags};
 try{
  try{await write(path(bucket),raw,{access:'private',allowOverwrite:false,addRandomSuffix:false,contentType:'application/json'});}catch(e){if(!/already exists|conflict|409/i.test(String(e?.message??'')))throw e;}
  const stored=await readReport(bucket,read);
  return stored?{state:'READBACK_VERIFIED',bucket,sha256:stored.sha256,...flags}:{state:'READBACK_UNAVAILABLE',bucket,...flags};
 }catch{return {state:'STORAGE_UNAVAILABLE',bucket,...flags};}
}
export async function hourlyExitStatus376(now,{read=get}={}){
 const bucket=scheduledHour376(now),x=await readReport(bucket,read);
 if(x)return {state:'OBSERVED',bucket,at:x.at,report:x.report,...flags};
 const previous=await readReport(bucket-H,read);
 return {state:'CURRENT_REPORT_NOT_OBSERVED',bucket,lastReport:previous?{at:previous.at,bucket:previous.bucket,report:previous.report}:null,...flags};
}

