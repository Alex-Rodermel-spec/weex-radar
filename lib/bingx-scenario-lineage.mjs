// Isolated prospective EARLY/RADAR lineage. No order, push, gate, or scheduler calls.
import {createHash} from 'node:crypto';
import {get,put} from '@vercel/blob';
import {immutable} from './bingx-cycle-preview.mjs';
const M=60000,F=5*M,BASE='bingx/research/scenario-lineage/v1/',RADAR='bingx/research/cycle/v1/',END=1796842800000;
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const pos=x=>Number.isFinite(x)&&x>0;
const minute=t=>Math.floor(t/M)*M;
const targetFor=t=>Math.floor(t/F)*F+F;
const rowPath=(s,t)=>BASE+s+'/checks/'+t+'.json';
const proofPath=(s,t)=>BASE+s+'/proofs/'+t+'.json';
const terminalPath=(s,t)=>BASE+s+'/radar/'+t+'.json';
const shape=b=>[b.time,b.closeTime,b.open,b.high,b.low,b.close,b.volume];
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function breakoutAnchor(symbol,direction,target,five){
 if(!['LONG','SHORT'].includes(direction)||!Number.isSafeInteger(target)||target%F)throw Error('BAD_ANCHOR');
 const before=five.filter(b=>b.closeTime<=target-F).slice(-12);
 if(before.length!==12||before.some((b,i)=>b.time!==target-(13-i)*F||b.closeTime!==b.time+F||![b.open,b.high,b.low,b.close].every(pos)||b.high<Math.max(b.open,b.close)||b.low>Math.min(b.open,b.close)||!Number.isFinite(b.volume)||b.volume<0))throw Error('ANCHOR_CONTEXT_MISSING');
 const field=direction==='LONG'?'high':'low',level=direction==='LONG'?Math.max(...before.map(b=>b[field])):Math.min(...before.map(b=>b[field]));
 const pivot=before.filter(b=>b[field]===level).at(-1),rangeHash=hash(before.map(shape));
 const anchor={symbol,direction,target,level,pivotTime:pivot.time,rangeHash,method:'RADAR_12_CLOSED_5M_V1'};
 return {...anchor,id:'SC-'+hash(anchor).slice(0,24)};
}
async function readJson(path,read){
 try{const b=await read(path,{access:'private',useCache:false});if(!b||b.statusCode===404)return null;if(!b.stream)throw Error('BLOB_READ_INVALID');return JSON.parse(await new Response(b.stream).text());}
 catch(e){if(e?.statusCode===404||e?.status===404||e?.name==='BlobNotFoundError')return null;throw e}
}
async function save(path,value,write,read,valid){
 const v=(await immutable(path,value,write,read)).value;if(!valid(v))throw Error('SCENARIO_JOURNAL_ID_MISMATCH');return v;
}
const isCheck=(r,s,t)=>r?.symbol===s&&r.minute===t&&r.target===targetFor(t)&&r.source==='PROSPECTIVE_CLOSED_1M'&&['CHECKED','UNAVAILABLE'].includes(r.status)&&Number.isSafeInteger(r.detectedAt)&&r.detectedAt>=t&&r.detectedAt<t+M;
const isProof=(p,r)=>p?.symbol===r.symbol&&p.minute===r.minute&&p.checkHash===hash(r)&&Number.isSafeInteger(p.verifiedAt)&&p.verifiedAt>=r.detectedAt;
export async function windowChecks(symbol,target,read=get,now=null){
 const times=Array.from({length:5},(_,i)=>target-F+i*M);
 return Promise.all(times.map(async t=>{
  if(now!==null&&t+M>now){const r=await readJson(rowPath(symbol,t),read);if(!r)return {minute:t,status:'PENDING'};}
  const r=await readJson(rowPath(symbol,t),read);
  if(!isCheck(r,symbol,t))return {minute:t,status:'MISSING'};
  const p=await readJson(proofPath(symbol,t),read);
  if(!isProof(p,r))return {minute:t,status:'UNVERIFIED'};
  return {...r,verifiedAt:p.verifiedAt};
 }));
}
export function summarizeWindow(symbol,target,checks,terminal){
 const checked=checks.filter(r=>r.status==='CHECKED'),unavailable=checks.filter(r=>r.status==='UNAVAILABLE').length,pending=checks.filter(r=>r.status==='PENDING').length,missing=5-checked.length-unavailable-pending;
 const candidates=new Map();
 for(const r of checked){if(!r.early?.id)continue;const old=candidates.get(r.early.id);if(!old)candidates.set(r.early.id,{...r.early,firstDetectedAt:r.detectedAt,firstVerifiedAt:r.verifiedAt,lastDetectedAt:r.detectedAt,checks:1});else{old.lastDetectedAt=r.detectedAt;old.checks++;}}
 const outcomes=terminal?.outcomes??[];
 const scenarios=[...candidates.values()].map(s=>({...s,...(outcomes.find(x=>x.id===s.id)??{status:'OBSERVATION'})}));
 const counts={early:scenarios.length,confirmed:scenarios.filter(x=>x.status==='CONFIRMED').length,lead60:scenarios.filter(x=>x.status==='CONFIRMED'&&x.leadSeconds>=60&&x.verifiedBeforeRadar).length,cancelled:scenarios.filter(x=>x.status==='CANCELLED').length,open:scenarios.filter(x=>x.status==='OBSERVATION').length,radarWithoutEarly:terminal?.radarWithoutEarly===true?1:0,radarCoverageUnknown:terminal?.radarCoverageUnknown===true?1:0};
 return {symbol,target,checks,coverage:{checked:checked.length,unavailable,missing,pending,expected:5},scenarios,radar:terminal?.radar??null,reconciledAt:terminal?.reconciledAt??null,counts};
}
function outcomeFor(s,anchor,d){
 if(s.direction!==anchor.direction||s.id!==anchor.id)throw Error('ANCHOR_CHANGED');
 const confirmed=d.status==='CONFIRMED'&&d.direction===s.direction;
 const verifiedBeforeRadar=s.firstVerifiedAt<=d.observedAt;
 // Late or unverified EARLY never receives prospective confirmation credit.
 return {id:s.id,status:confirmed&&verifiedBeforeRadar?'CONFIRMED':confirmed?'LATE_UNVERIFIED':'CANCELLED',at:d.observedAt,reason:confirmed?(verifiedBeforeRadar?'RADAR_EXACT_WINDOW':'EARLY_NOT_VERIFIED_BEFORE_RADAR'):(d.status==='CONFIRMED'?'RADAR_OPPOSITE_DIRECTION':d.gate),radarDecisionId:d.id,verifiedBeforeRadar,leadSeconds:confirmed&&verifiedBeforeRadar?(d.observedAt-s.firstDetectedAt)/1000:null};
}
export function reconcileWindow({symbol,target,checks,decision,five,now}){
 const w=summarizeWindow(symbol,target,checks,null),d=decision;
 if(!d||d.symbol!==symbol||d.exchange!=='BingX'||d.source!=='SERVER_CRON'||d.scheduledAt!==target||d.candleCloseTime!==target||!['CONFIRMED','OBSERVATION'].includes(d.status)||!Number.isSafeInteger(d.observedAt)||d.observedAt<target||d.observedAt>=target+F||typeof d.id!=='string')throw Error('RADAR_DECISION_UNVERIFIED');
 const last=five.find(b=>b.closeTime===target);
 if(!last||!d.candle||!same(shape(last),shape(d.candle)))throw Error('RADAR_CANDLE_MISMATCH');
 if(d.status==='CONFIRMED'&&(d.gate!=='PHONE_LONG_SHORT'||!['LONG','SHORT'].includes(d.direction)))throw Error('RADAR_GATE_MISMATCH');
 const outcomes=w.scenarios.map(s=>outcomeFor(s,breakoutAnchor(symbol,s.direction,target,five),d));
 const confirmed=outcomes.some(x=>x.status==='CONFIRMED'),full=w.coverage.checked===5;
 return {source:'ACTUAL_RADAR_JOURNAL',symbol,target,reconciledAt:now,radar:{id:d.id,status:d.status,direction:d.direction,at:d.observedAt,reason:d.gate},outcomes,radarWithoutEarly:d.status==='CONFIRMED'&&!confirmed&&full,radarCoverageUnknown:d.status==='CONFIRMED'&&!confirmed&&!full,signalPermission:false,marketPush:false,ordersSent:0};
}
async function actualRadar(symbol,target,shard,read){
 const m=await readJson(RADAR+'scheduled/'+target+'/'+shard+'.json',read);
 if(m?.source!=='SERVER_CRON'||m.scheduledAt!==target||m.shard!==shard)return null;
 const matches=m.results?.filter(r=>r.symbol===symbol)??[];
 if(matches.length!==1||matches[0].journalVerified!==true)return null;
 const r=matches[0],d=await readJson(RADAR+r.id+'/decision.json',read);
 if(!d||d.id!==r.id||d.symbol!==symbol||d.status!==r.status||d.direction!==r.direction||d.gate!==r.gate||d.observedAt!==r.observedAt||!same(d.candle,r.candle))throw Error('RADAR_DECISION_READBACK_MISMATCH');
 return d;
}
export async function collectScenarioMinute({symbol,shard,calculate,clock=Date.now,write=put,read=get}){
 const started=clock(),t=minute(started),target=targetFor(t);
 if(started>=END||started-t<1000||started-t>45000)throw Error('OUTSIDE_FRESH_MINUTE');
 let check=await readJson(rowPath(symbol,t),read),data=null;
 if(check&&!isCheck(check,symbol,t))throw Error('CHECK_ID_MISMATCH');
 if(!check){
  let early=null,reason=null,status='CHECKED';
  try{data=await calculate(t);const e=data.early;
   if(data.closedAt!==t)throw Error('STALE_MINUTE');
   if(e.state==='SETUP'){const a=breakoutAnchor(symbol,e.direction,target,data.five);early={...a,localMethod:e.method,localStructure:e.structural,reference:e.reference};}
   else{reason=e.reason??'NO_SETUP';if(['STALE_MINUTE','CLOSED_CONTEXT_UNAVAILABLE','TIMEFRAME_MISMATCH'].includes(reason))throw Error(reason);}
  }catch(e){status='UNAVAILABLE';reason=String(e?.message??e).slice(0,90);early=null;}
  const at=clock();if(minute(at)!==t||at>=END)throw Error('MINUTE_EXPIRED_BEFORE_WRITE');
  check=await save(rowPath(symbol,t),{source:'PROSPECTIVE_CLOSED_1M',symbol,minute:t,target,detectedAt:at,status,reason,early},write,read,r=>isCheck(r,symbol,t));
 }
 const proof=await save(proofPath(symbol,t),{symbol,minute:t,checkHash:hash(check),verifiedAt:clock()},write,read,p=>isProof(p,check));
 // Reconcile ONLY new, actually sampled windows. No backfill or new RADAR decision.
 const reconciliation=[];
 if(data?.five)for(const close of [target-F,target-2*F]){
  try{const checks=await windowChecks(symbol,close,read);if(!checks.some(r=>r.verifiedAt))continue;
   const old=await readJson(terminalPath(symbol,close),read);if(old){reconciliation.push({target:close,status:'REUSED',radar:old.radar});continue;}
   const d=await actualRadar(symbol,close,shard,read);if(!d){reconciliation.push({target:close,status:'RADAR_PENDING_OR_UNAVAILABLE'});continue;}
   const result=reconcileWindow({symbol,target:close,checks,decision:d,five:data.five,now:clock()});
   const saved=await save(terminalPath(symbol,close),result,write,read,v=>v?.symbol===symbol&&v.target===close&&v.source==='ACTUAL_RADAR_JOURNAL'&&v.radar?.id===d.id);
   reconciliation.push({target:close,status:'RECORDED',radar:saved.radar,outcomes:saved.outcomes});
  }catch(e){reconciliation.push({target:close,status:'UNRESOLVED',reason:String(e?.message??e).slice(0,90)})}
 }
 return {exchange:'BingX',check,verifiedAt:proof.verifiedAt,reconciliation,signalPermission:false,marketPush:false,ordersSent:0};
}
export async function scenarioJournal({symbol,target=null,clock=Date.now,read=get}){
 const now=clock(),current=targetFor(Math.min(now,END-1)),t=target??current;
 if(!Number.isSafeInteger(t)||t%F||t>current||t<1796757300000)throw Error('INVALID_WINDOW');
 const windows=await Promise.all([t,t-F].map(async close=>summarizeWindow(symbol,close,await windowChecks(symbol,close,read,now),await readJson(terminalPath(symbol,close),read))));
 return {exchange:'BingX',scope:'PROSPECTIVE_SCENARIO_LINEAGE',symbol,observedAt:now,windows,source:'AUTHENTICATED_MINUTE_COLLECTOR_NOT_SCHEDULED_BY_THIS_MODULE',signalPermission:false,marketPush:false,ordersSent:0};
}
