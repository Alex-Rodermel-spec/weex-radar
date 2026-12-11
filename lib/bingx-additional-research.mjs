// Isolated research only. Never writes to the live decision namespace or orders.
import {createHash} from 'node:crypto';
import {DESKTOP_TRADFI} from '../bingx-desktop-markets.mjs';
import {get,put} from '@vercel/blob';
import {phoneAuthorized} from './bingx-e2e-preview.mjs';
const F=300000,H='bingx/research/historical-test/20261208-algo-v1/',T='bingx/research/tradfi/v1/';
const opts={access:'private',allowOverwrite:false,addRandomSuffix:false,contentType:'application/json'};
const guard=e=>e.VERCEL_ENV==='preview'&&e.VERCEL_GIT_COMMIT_REF==='research/bingx-market-adapter-20261208';
export function authorizedResearch(header,env=process.env){return guard(env)&&phoneAuthorized(header,env.BINGX_PHONE_TEST_TOKEN);}
async function read(path,reader=get){try{const b=await reader(path,{access:'private'});return b?.stream?JSON.parse(await new Response(b.stream).text()):null;}catch{return null;}}
async function persist(path,v,writer,reader){try{await writer(path,JSON.stringify(v),opts);}catch(e){const old=await read(path,reader);if(old)return {value:old,reused:true};throw e;}
 const proof=await read(path,reader);if(JSON.stringify(proof)!==JSON.stringify(v))throw Error('READBACK_MISMATCH');return {value:proof,reused:false};}
export async function historyRead({reader=get}={}){const j=await read(H+'decision.json',reader),r=await read(H+'receipt.json',reader);return {label:'ИСТОРИЧЕСКИЙ ТЕСТ — НЕ ВХОД',marketAlert:false,journal:j,receipt:r,identityMatches:!!j&&r?.id===j.id&&r?.symbol===j.symbol&&r?.direction===j.direction&&r?.candleCloseTime===j.candleCloseTime,phoneVerified:false};}
export async function historicalTest({calculate,env=process.env,writer=put,reader=get,fetchImpl=fetch,clock=Date.now}){
 const base={label:'ИСТОРИЧЕСКИЙ ТЕСТ — НЕ ВХОД',marketAlert:false,phoneVerified:false,ordersSent:0};
 if(!guard(env)||clock()>=Date.parse('2026-12-09T19:00:00Z')||!/^wr-[a-f0-9]{32}$/.test(env.BINGX_NTFY_TEST_TOPIC??'')||env.BINGX_NTFY_TEST_TOPIC===env.NTFY_TOPIC)return {...base,state:'BLOCKED'};
 const previous=await historyRead({reader});if(previous.receipt)return {...base,...previous.receipt,reused:true,receiptVerified:true};
 let j=previous.journal;
 if(!j){const calc=await calculate(),c=calc?.candidate;
  if(c?.gate!=='PHONE_LONG_SHORT'||c.symbol!=='ALGOUSDT'||c.direction!=='SHORT'||c.candleCloseTime!==1796740200000||c.actualHistoricalBookVerified!==false||c.counts?.five!==124||c.counts?.fifteen!==124)return {...base,state:'NO_QUALIFYING_HISTORICAL_SCENARIO'};
  const id='HIST-'+createHash('sha256').update('BingX|ALGOUSDT|1796740200000|SHORT|v1').digest('hex').slice(0,20);
  j=(await persist(H+'decision.json',{...base,...c,id,recordedAt:clock(),status:'HISTORICAL_MODEL_PASS',signalPermission:false},writer,reader)).value;
 }
 if(j.symbol!=='ALGOUSDT'||j.direction!=='SHORT'||j.candleCloseTime!==1796740200000||j.gate!=='PHONE_LONG_SHORT'||j.marketAlert!==false)return {...base,state:'JOURNAL_INVALID'};
 try{await writer(H+'claim.json',JSON.stringify({id:j.id,at:clock()}),opts);}catch{return {...base,state:'CLAIM_EXISTS_OR_UNAVAILABLE',id:j.id,retryAllowed:false};}
 const topic=env.BINGX_NTFY_TEST_TOPIC;
 const message=[base.label,'BingX '+j.symbol+' '+j.direction,'Историческая свеча: '+new Date(j.candleCloseTime).toISOString(),'ID: '+j.id,'Реальные свечи; цена закрытия и модель спреда 4 б.п. Архивный стакан не проверен. Не входить.'].join('\n');
 let receipt={...base,id:j.id,symbol:j.symbol,direction:j.direction,candleCloseTime:j.candleCloseTime,state:'RELAY_OUTCOME_UNKNOWN',retryAllowed:false};
 try{const x=await fetchImpl('https://ntfy.sh/',{method:'POST',redirect:'error',signal:AbortSignal.timeout(5500),headers:{'Content-Type':'application/json'},body:JSON.stringify({topic,title:base.label,message,priority:2})});receipt.httpStatus=x.status;
 const b=await x.json().catch(()=>null);if(x.ok&&b?.event==='message'&&b.topic===topic&&b.message===message&&/^[A-Za-z0-9_-]{1,100}$/.test(b.id??'')){receipt.state='RELAY_ACCEPTED';receipt.ntfyId=b.id;receipt.ntfyTime=b.time;}else receipt.state=x.ok?'RELAY_RESPONSE_UNVERIFIED':'RELAY_REJECTED';}catch{}
 try{const p=await persist(H+'receipt.json',receipt,writer,reader);return {...p.value,receiptVerified:true,reused:p.reused};}catch{return {...receipt,receiptVerified:false};}
}
const manifest=(slot,shard)=>T+slot+'/'+shard+'.json';
export async function tradfiSave({shard,slot,calculate,writer=put,reader=get,clock=Date.now}){
 const old=await read(manifest(slot,shard),reader);if(old)return {...old,reused:true,journalVerified:true};
 const rows=await calculate();const value={scope:'TRADFI_OBSERVATION_ONLY',source:'SERVER_CRON_TRADFI',slot,shard,finishedAt:clock(),rows:rows.map(r=>({...r,id:'TF-'+createHash('sha256').update(r.symbol+'|'+slot).digest('hex').slice(0,20),signalPermission:false,marketPush:false})),marketPush:false,ordersSent:0};
 const p=await persist(manifest(slot,shard),value,writer,reader);return {...p.value,reused:p.reused,journalVerified:true};
}
export async function tradfiRead(now=Date.now(),{reader=get}={}){
 const slot=Math.floor(now/F)*F,cycles=[];
 for(const t of [slot,slot-F,slot-2*F]){const a=(await Promise.all(Array.from({length:5},(_,i)=>read(manifest(t,i),reader)))).filter(x=>x?.slot===t&&x.source==='SERVER_CRON_TRADFI');
 if(a.length)cycles.push({slot:t,shards:a.length,rows:a.flatMap(x=>x.rows),finishedAt:Math.max(...a.map(x=>x.finishedAt)),journalVerified:true,freshCount:a.flatMap(x=>x.rows).filter(x=>x.status==='OBSERVATION'&&x.latestClose===t).length});}
 return {scope:'TRADFI_OBSERVATION_ONLY',observedAt:now,slot,latest:cycles[0]??null,previous:cycles.slice(1).map(x=>({slot:x.slot,shards:x.shards,freshCount:x.freshCount})),marketPush:false,ordersSent:0};
}

// Exact current-slot observation only; never promote previous cycle to fresh data.
export async function tradfiDesktopRead({key,contract,shard,slot,reader=get}){
 const a=await read(manifest(slot,shard),reader);
 if(a?.scope!=='TRADFI_OBSERVATION_ONLY'||a?.source!=='SERVER_CRON_TRADFI'||a.slot!==slot||a.shard!==shard||a.marketPush!==false||a.ordersSent!==0||!Array.isArray(a.rows))return {verified:false,reason:'NO_CURRENT_JOURNAL'};
 const rows=a.rows.filter(r=>r.key===key&&r.symbol===contract),r=rows[0],id='TF-'+createHash('sha256').update(contract+'|'+slot).digest('hex').slice(0,20);
 if(rows.length!==1||r.id!==id||r.signalPermission!==false||r.marketPush!==false||!['OBSERVATION','MARKET_CLOSED','UNAVAILABLE'].includes(r.status))return {verified:false,reason:'JOURNAL_IDENTITY_UNVERIFIED'};
 return {verified:true,row:r};
}

// Read existing immutable TradFi manifests only. Four shared shard reads, never eight market requests.
const DISPLAY_SHARDS=Object.freeze({XAU:0,XAG:0,GOOGL:2,MRNA:2,NVDA:3,AMD:3,MSFT:3,CSCO:4});
let overviewCache=null;
export async function tradfiOverviewRead(slot,{reader=get}={}){
 if(!Number.isSafeInteger(slot)||slot%F)throw Error('INVALID_SLOT');
 if(reader===get&&overviewCache?.slot===slot)return overviewCache;
 const shards=[...new Set(Object.values(DISPLAY_SHARDS))];
 const entries=await Promise.all(shards.map(async shard=>[shard,await read(manifest(slot,shard),reader)])),map=new Map(entries);
 const rows=Object.entries(DESKTOP_TRADFI).map(([key,contract])=>{
  const a=map.get(DISPLAY_SHARDS[key]),base={key,contract,slot,verified:false,direction:null,reason:'NO_CURRENT_JOURNAL',status:'UNAVAILABLE'};
  if(a?.scope!=='TRADFI_OBSERVATION_ONLY'||a.source!=='SERVER_CRON_TRADFI'||a.slot!==slot||a.shard!==DISPLAY_SHARDS[key]||a.marketPush!==false||a.ordersSent!==0||!Array.isArray(a.rows))return base;
  const rs=a.rows.filter(r=>r.key===key&&r.symbol===contract),r=rs[0],id='TF-'+createHash('sha256').update(contract+'|'+slot).digest('hex').slice(0,20);
  if(rs.length!==1||r.id!==id||r.signalPermission!==false||r.marketPush!==false||!['OBSERVATION','MARKET_CLOSED','UNAVAILABLE'].includes(r.status))return {...base,reason:'JOURNAL_IDENTITY_UNVERIFIED'};
  const fresh=r.status==='OBSERVATION'&&r.latestClose===slot&&r.fresh===true&&r.marketStatus==='open'&&r.session==='REGULAR'&&r.eligibleForReadOnlyPreview===true;
  const direction=fresh&&['LONG','SHORT','NEUTRAL'].includes(r.direction)?r.direction:null;
  return {...base,verified:true,id:r.id,status:r.status,direction,latestClose:r.latestClose??null,observedAt:r.observedAt??null,marketStatus:r.marketStatus??null,session:r.session??null,fresh,reason:r.status==='MARKET_CLOSED'?'MARKET_CLOSED':!fresh?(r.error??'STALE_OR_UNAVAILABLE'):direction?'DIRECTION_RECORDED':'DIRECTION_NOT_RECORDED'};
 });
 const result={scope:'TRADFI_JOURNAL_OVERVIEW',slot,rows,expected:8,verified:rows.filter(r=>r.verified).length,marketPush:false,ordersSent:0};
 if(reader===get&&result.verified===8)overviewCache=result;
 return result;
}
