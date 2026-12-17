// Independent read-only diagnostics. Never modifies balances, signals, orders or notification decisions.
import {createHash} from 'node:crypto';
import {MEMORY_SYMBOLS,HISTORICAL_MEMORY_SYMBOLS} from '../memory-universe.mjs';
const M=60000,B=5*M,P='weex-evidence-360-v1';
const count=x=>Number.isSafeInteger(x)&&x>=0&&x<=1000?x:null;
const finite=Number.isFinite,positive=x=>finite(x)&&x>0;
const digest=x=>createHash('sha256').update(x).digest('hex');
const opts={access:'private',allowOverwrite:false,addRandomSuffix:false,contentType:'application/json'};
const bucket=t=>Math.floor(t/B)*B;
function source(checked,available,expected,extra={}){
 return {checked,available,expected,state:checked===null?'UNKNOWN':checked===0?'NOT_OBSERVED':available===null?'COVERAGE_UNKNOWN':available>=expected?'FULL':available>0?'PARTIAL':'NO_DATA',...extra};
}
export function scannerEvidence(http,body,markets,at){
 const f=body?.independentForecast,g=f?.leaderFollowerResearch,history=body?.forecastFollowup?.observations?.master?.history;
 return {policy:P,at,bucket:bucket(at),http:count(http),sources:{
 RADAR:source(count(markets?.total),count(markets?.weex),MEMORY_SYMBOLS.length,{unavailable:count(markets?.unavailable),publishedCandidates:count(body?.signals),receiptHistory:history?.RADAR===true}),
 FORECAST:source(count(f?.scanned),count(f?.available),MEMORY_SYMBOLS.length,{eligible:count(f?.eligible),published:count(f?.delivered),receiptHistory:history?.FORECAST===true}),
 FOLLOWER:source(count(g?.validCrypto),count(g?.validCrypto),16,{candidates:count(g?.candidateCount),published:count(f?.followerNotices?.delivered),receiptHistory:history?.FOLLOWER===true,scope:'16 crypto same closed 5m bar; derived from forecast observations'})
 },notTrade:true,ordersSent:0};
}
// Reuse existing server-only heartbeat. No new storage or delivery dependency.
export function readScannerEvidence(prior,heartbeat,now){
 const v=heartbeat?.last?.scanner;
 if(heartbeat?.reachable===true&&v?.policy===P&&Number.isSafeInteger(v.at)&&v.at===heartbeat.last.at&&v.at<=now&&now-v.at<=20*M&&(!prior||v.at>=prior.at))return v;
 return prior??null;
}
export function scannerView(v,now){
 if(v?.policy!==P||!Number.isSafeInteger(v.at)||v.at>now)return {state:'NO_EVIDENCE',notTrade:true};
 return {...v,state:now-v.at>15*M?'STALE':'OBSERVED',ageMs:now-v.at,notTrade:true,scannerHealthIsNotCandidateAgreement:true};
}
export async function archiveLedger(pilot,prior,slot,{read,write}){
 if(pilot?.state==='CHECKPOINT_LOST'||!Array.isArray(pilot?.history)||!finite(pilot.balance)||pilot.slot!==slot)return prior??{state:'SOURCE_UNAVAILABLE'};
 const h=pilot.history,bytes=Buffer.byteLength(JSON.stringify(pilot));
 if(prior?.verifiedCount===h.length&&prior?.state==='READBACK_VERIFIED')return {...prior,activeBytes:bytes,rotationRequired:bytes>=120000||h.length>=800};
 const payload=JSON.stringify({policy:P,slot,startAt:pilot.startAt,balance:pilot.balance,history:h,positions:pilot.positions,pending:pilot.pending,halt:pilot.halt??null}),sha256=digest(payload);
 if(Buffer.byteLength(payload)>2000000)return {...prior,state:'ARCHIVE_SIZE_LIMIT',activeBytes:bytes};
 const path='market-memory/ledger-360/'+slot+'.json';
 try{
  try{await write(path,payload,opts);}catch(e){if(!/already exists|conflict|409/i.test(String(e?.message??'')))throw e;}
  const copy=await read(path,{access:'private'}),raw=copy?.stream?await new Response(copy.stream).text():null;
  if(raw===null||digest(raw)!==sha256)return {...prior,state:'READBACK_MISMATCH',activeBytes:bytes};
  return {state:'READBACK_VERIFIED',slot,verifiedCount:h.length,sha256,activeBytes:bytes,rotationRequired:bytes>=120000||h.length>=800,storage:'SAME_PRIVATE_BLOB',independentBackup:false,historyDeleted:false};
 }catch{return {...prior,state:'STORAGE_UNAVAILABLE',activeBytes:bytes};}
}
export function fundingEstimate(h,raw){
 const rows=Array.isArray(raw)?raw:raw?.data;
 if(!Array.isArray(rows)||rows.length>=50)return {state:'INVALID_RESPONSE'};
 if(!rows.length)return {state:'EMPTY_UNVERIFIED'};
 const records=rows.map(x=>({symbol:x.symbol,at:Number(x.fundingTime),rate:x.fundingRate==null||x.fundingRate===''?NaN:Number(x.fundingRate),mark:Number(x.markPrice)}));
 if(records.some(x=>x.symbol!==h.symbol||!Number.isSafeInteger(x.at)||x.at<h.entryAt||x.at>h.exitAt||!finite(x.rate)||!positive(x.mark))||new Set(records.map(x=>x.at)).size!==records.length)return {state:'INVALID_RESPONSE'};
 if(records.some(x=>x.at===h.entryAt||x.at>=h.exitAt-M))return {state:'BOUNDARY_AMBIGUOUS'};
 return {state:'PUBLIC_EVENTS_ONLY',events:records.length,estimatedFundingUSD:records.reduce((n,x)=>n-(h.direction==='LONG'?1:-1)*h.notional/h.entryPrice*x.mark*x.rate,0),coverageVerified:false};
}
export async function checkPilotFunding(prior,pilot,slot,fetchImpl){
 const s=prior?.policy===P?structuredClone(prior):{policy:P,lastAttempt:null,records:{}};
 if(s.lastAttempt===slot||slot%B!==0||!Array.isArray(pilot?.history))return s;
 const h=pilot.history.find(h=>HISTORICAL_MEMORY_SYMBOLS.includes(h.symbol)&&typeof h.id==='string'&&/^[a-f0-9]{32}$/.test(h.id)&&['LONG','SHORT'].includes(h.direction)&&positive(h.notional)&&positive(h.entryPrice)&&Number.isSafeInteger(h.entryAt)&&Number.isSafeInteger(h.exitAt)&&h.exitAt>h.entryAt&&(!s.records[h.id]||s.records[h.id].state==='RETRY'&&s.records[h.id].attempts<3));
 if(!h)return s;s.lastAttempt=slot;
 const attempts=(s.records[h.id]?.attempts??0)+1;
 try{
  const url='https://api-contract.weex.com/capi/v3/market/fundingRate?'+new URLSearchParams({symbol:h.symbol,startTime:String(h.entryAt),endTime:String(h.exitAt),limit:'50'});
  const r=await fetchImpl(url,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(2500),headers:{Accept:'application/json'}});
  if(!r.ok)throw Error('HTTP');
  const raw=await r.text();if(raw.length>200000)throw Error('SIZE');
  s.records[h.id]={...fundingEstimate(h,JSON.parse(raw)),attempts,checkedAt:slot};
 }catch{s.records[h.id]={state:attempts>=3?'UNAVAILABLE':'RETRY',attempts,checkedAt:slot};}
 return s;
}
export function ledgerEvidence(pilot,funding,archive,cost,now){
 const h=pilot?.history??[],checked=h.filter(x=>funding?.records?.[x.id]),states={};
 for(const x of checked){const k=funding.records[x.id].state;states[k]=(states[k]??0)+1;}
 const measured=h.filter(x=>positive(x.notional)&&finite(x.costBps)&&finite(x.netBeforeFunding));
 const gross=measured.reduce((n,x)=>n+x.netBeforeFunding+x.notional*x.costBps/10000,0);
 const total=measured.reduce((n,x)=>n+x.notional,0);
 const fresh=c=>c&&finite(c.at)&&c.at<=now&&now-c.at<=120*M;
 const reference=MEMORY_SYMBOLS.filter(x=>{const c=cost?.contracts?.[x];return fresh(c)&&finite(c.taker);}).length;
 const scenarios=['taker','apiTaker'].map(role=>{let n=0,feeUSD=0,grossUSD=0,modeledUSD=0;for(const x of measured){const c=cost?.contracts?.[x.symbol];if(!fresh(c)||!finite(c[role])||c[role]<0||!positive(x.entryPrice)||!positive(x.exitPrice))continue;n++;const fee=x.notional*c[role]*(1+x.exitPrice/x.entryPrice);feeUSD+=fee;grossUSD+=x.netBeforeFunding+x.notional*x.costBps/10000;modeledUSD+=x.netBeforeFunding;}return {role,measured:n,feeUSD,grossUSD,feeOnlyNetUSD:grossUSD-feeUSD,modeledNetUSD:modeledUSD,notHistoricalRate:true,excludesSpreadSlippageFunding:true};});
 return {policy:P,closed:h.length,archive:archive??null,funding:{checked:checked.length,states,estimatedKnownEventsUSD:checked.reduce((n,x)=>n+(funding.records[x.id].estimatedFundingUSD??0),0),coverageVerified:false},costs:{grossUSD:gross,notionalUSD:total,breakEvenRoundTripBps:total>0?10000*gross/total:null,publicContractRatesFresh:reference,feeOnlyScenarios:scenarios,accountFeesVerified:false,actualFillsVerified:false,liquidationVerified:false},notTrade:true,ordersSent:0,changesPortfolio:false};
}

