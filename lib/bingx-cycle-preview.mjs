// Isolated BingX preview cycle. No orders, no production notifications.
// One immutable journal decision per symbol/closed 5m bar; one send claim per ID.
// Only authenticated POST, dedicated test topic, and a successful phone smoke receipt.
import {createHash} from 'node:crypto';
import {get,put} from '@vercel/blob';
import {phoneAuthorized,PHONE_RUN} from './bingx-e2e-preview.mjs';
const M=60000,base='bingx/research/cycle/v1/';
const opts={access:'private',allowOverwrite:false,addRandomSuffix:false,contentType:'application/json'};
const idFor=(symbol,at,slot=null)=>createHash('sha256').update('BingX|5m|'+symbol+'|'+at+'|'+(slot===null?'confirmed':slot)).digest('hex').slice(0,24);
const safeError=e=>String(e?.message??e).replace(/https?:\/\/\S+/g,'[redacted]').slice(0,90);
async function readJson(path,read){const x=await read(path,{access:'private'});if(!x?.stream)return null;return JSON.parse(await new Response(x.stream).text());}
async function immutable(path,value,write,read){
 try{await write(path,JSON.stringify(value),opts);}catch(e){const old=await readJson(path,read).catch(()=>null);if(old)return {value:old,reused:true};throw e;}
 const proof=await readJson(path,read);if(JSON.stringify(proof)!==JSON.stringify(value))throw Error('READBACK_MISMATCH');
 return {value:proof,reused:false};
}
export function cycleDecision(row,symbol){
 const at=row.evidence?.five?.closeTime,now=row.observedAt;
 if(!Number.isSafeInteger(at)||at%(5*M)||!Number.isFinite(now)||at>now||now-at>=5*M+2000)throw Error('CLOSED_CONTEXT');
 const direction=row.confirmation?.direction??null;
 const confirmed=row.confirmation?.gate==='PHONE_LONG_SHORT'&&['LONG','SHORT'].includes(direction);
 const slot=Math.floor(now/M)*M;
 return {id:idFor(symbol,at,confirmed?null:slot),slot,expiresAt:confirmed?at+180000:null,exchange:'BingX',symbol,candleCloseTime:at,observedAt:now,direction:confirmed?direction:row.observationDirection??null,status:confirmed?'CONFIRMED':'OBSERVATION',gate:row.confirmation?.gate??'UNAVAILABLE',price:row.evidence.five.close,nextCheckAt:Math.floor(now/M)*M+M,scope:'RADAR_5M_PHONE_POLICY',fullMegaValidated:false,ordersSent:0};
}
export async function cycleJournal({row,symbol,write=put,read=get}){
 const value=cycleDecision(row,symbol),path=base+value.id+'/decision.json';
 const saved=await immutable(path,value,write,read);
 if(saved.value.id!==value.id||saved.value.exchange!=='BingX'||saved.value.symbol!==symbol||saved.value.candleCloseTime!==value.candleCloseTime)throw Error('JOURNAL_ID_MISMATCH');
 return saved;
}
export async function cycle({authorization,calculate,env=process.env,clock=Date.now,write=put,read=get,fetchImpl=fetch}){
 const out={exchange:'BingX',preview:true,ordersSent:0};
 if(env.VERCEL_ENV!=='preview'||env.VERCEL_GIT_COMMIT_REF!=='research/bingx-market-adapter-20261208'||!phoneAuthorized(authorization,env.BINGX_PHONE_TEST_TOKEN))return {...out,state:'BLOCKED_AUTH_OR_ENV'};
 const rows=await calculate();const results=[];
 for(const row of rows){
  if(row.status!=='OK'){results.push({symbol:row.symbol,status:'UNAVAILABLE',error:row.error});continue;}
  try{
   const {value:d,reused}=await cycleJournal({row,symbol:row.symbol,write,read});
   results.push({...d,journalVerified:true,reused,delivery:'NOT_ENABLED'});
  }catch(e){results.push({symbol:row.symbol,status:'JOURNAL_FAILED',error:safeError(e)});}
 }
 // Deliberately fail closed until the complete master + FOLLOWER + NEWS policy
 // is migrated and an owner phone receipt is independently confirmed.
 return {...out,state:'JOURNALED_SHADOW',results,deliveryEnabled:false,reason:'FULL_MASTER_AND_PHONE_NOT_VALIDATED'};
}
export async function cycleStatus(symbol,at,{read=get,now=Date.now()}={}){
 const confirmed=await readJson(base+idFor(symbol,at)+'/decision.json',read).catch(()=>null);
 if(confirmed?.status==='CONFIRMED'&&confirmed.expiresAt>now)return {...confirmed,journalVerified:true};
 const d=await readJson(base+idFor(symbol,at,Math.floor(now/M)*M)+'/decision.json',read).catch(()=>null);
 return d?{...d,journalVerified:true}:null;
}
