// Hourly bounded diagnostics over the existing immutable minute archive.
// Opportunity price paths are NOT actual fills or portfolio PnL.
import {createHash} from 'node:crypto';
import {opportunityPath426,validJournal426,limits426,recording426} from './opportunity-ledger-426.mjs';
const M=60000,H=60*M,HORIZONS=[5,15,30,60,120,240],MAX_OUT=2000000;
const flags={notTrade:true,ordersSent:0,automaticPromotion:false,changesPortfolio:false};
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const pos=x=>Number.isFinite(x)&&x>0;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.l,b.c)&&b.l<=Math.min(b.o,b.h,b.c);
export const outcomePath426=hour=>'market-memory/opportunities-426/outcome-hour-'+hour+'.json';
function candleMaps(batches){
 const maps=new Map();
 for(const batch of batches)for(const r of batch?.rows??[]){
  const m=maps.get(r.symbol)??new Map();maps.set(r.symbol,m);
  const local=new Set();
  for(const b of r.closedBars??[]){
   if(!Number.isSafeInteger(b.t)||b.t>=batch.slot)continue;
   if(local.has(b.t)||!valid(b,b.t)){m.set(b.t,null);continue;}local.add(b.t);
   const v=m.get(b.t);if(m.has(b.t)&&(!v||['o','h','l','c'].some(k=>v[k]!==b[k])))m.set(b.t,null);
   else m.set(b.t,{t:b.t,o:b.o,h:b.h,l:b.l,c:b.c});
  }
 }
 return maps;
}
export function matureOpportunity426(e,m){
 const base={id:e.id,decisionEventId:e.eventId,slot:e.slot,symbol:e.symbol,direction:e.direction,decision:e.decision,reason:e.reason,policyId:e.policyId,codeCommit:e.codeCommit,
  modeledCostBps:e.costBps??null,actualCostsVerified:false,funding:'UNKNOWN',...flags};
 if(!['LONG','SHORT'].includes(e.direction)||![e.level,e.stop,e.take1,e.target].every(pos)||!Number.isSafeInteger(e.plannedAt)||e.plannedAt%M||!Number.isFinite(e.costBps))return {...base,state:'NO_PLAN',netBeforeFunding:null,metrics:null};
 const start=e.plannedAt,rows=Array.from({length:240},(_,i)=>m?.get(start+i*M)),d=e.direction==='LONG'?1:-1;
 const missing=rows.reduce((n,b,i)=>n+Number(!valid(b,start+i*M)),0);
 if(missing)return {...base,state:'MISSING',missingCandles:missing,netBeforeFunding:null,metrics:null};
 const anchor=rows[0].o;
 const metrics=Object.fromEntries(HORIZONS.map(n=>{
  const a=rows.slice(0,n),v=a.at(-1),move=10000*d*(v.c/anchor-1);
  return [n,{moveBps:move,mfeBps:Math.max(0,...a.map(b=>10000*d*((d===1?b.h:b.l)/anchor-1))),maeBps:Math.max(0,...a.map(b=>10000*d*(1-(d===1?b.l:b.h)/anchor)))}];
 }));
 return {...base,state:'OK',anchor,from:start,to:start+240*M,pathSha256:hash(rows),metrics,netBeforeFunding:null,interpretation:'PRICE_PATH_ONLY_NOT_FILL_OR_EXIT'};
}
export function matureHour426(hour,journals,batches){
 const bySlot=new Map(journals.map(j=>[j.slot,j])),missingSlots=[],incompleteSlots=[],unique=new Map();
 for(let i=0;i<60;i++){
  const slot=hour+i*M,j=bySlot.get(slot);
  if(!validJournal426(j,slot)){missingSlots.push(slot);continue;}
  if(j.state!=='RECORDED'||!j.codeCommit||j.inputState!=='OBSERVED')incompleteSlots.push(slot);
  // One opportunity ID per hour, not one row per source or paper retry.
  // Timing is more informative than a canonical-only refusal.
  for(const e of j.events.filter(e=>e.stage==='TIMING'&&e.decision!=='REPEAT'||e.stage==='CANONICAL'&&e.decision==='SKIP'||e.stage==='CANONICAL'&&e.decision==='CANDIDATE')){
   const old=unique.get(e.id);
   if(!old||old.stage==='CANONICAL'&&e.stage==='TIMING')unique.set(e.id,e);
  }
 }
 const maps=candleMaps(batches),outcomes=[...unique.values()].map(e=>matureOpportunity426(e,maps.get(e.symbol)));
 const counts=outcomes.reduce((a,e)=>(a[e.state]=(a[e.state]??0)+1,a),{OK:0,MISSING:0,NO_PLAN:0});
 const body={policy:'weex-opportunity-outcomes-426-v1',hour,state:missingSlots.length||incompleteSlots.length||counts.MISSING?'PARTIAL':'OBSERVED',expectedJournalSlots:60,observedJournalSlots:60-missingSlots.length,missingSlots,incompleteSlots,archiveSlots:batches.filter(Boolean).map(b=>b.slot),uniqueOpportunities:outcomes.length,counts,outcomes,...flags};
 return {...body,sha256:hash(body)};
}
async function readJson(path,read,limit,signal){
 try{const b=await read(path,{access:'private',useCache:false,abortSignal:signal});if(!b?.stream)return null;
  let n=0,parts=[];const r=b.stream.getReader();
  try{while(true){const x=await r.read();if(x.done)break;n+=x.value.byteLength;if(n>limit){await r.cancel();return null;}parts.push(Buffer.from(x.value));}}finally{r.releaseLock();}
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
 }catch{return null;}
}
// Run at most one matured hour per existing five-minute Optuna cron at :05.
// 60 small immutable journals + two pre-existing checkpoint reads. No new
// market requests, no additional scheduled function. Disabled by default.
export async function runOutcomeHour426({now=Date.now(),env=process.env,read,write,readBatch,clock=Date.now}={}){
 const slot=Math.floor(now/M)*M;
 if(!recording426(env,slot,now)||env.WEEX_LEARN_426_EVALUATE!=='true')return {...flags,state:'DISABLED'};
 if(slot%H!==5*M)return {...flags,state:'NOT_DUE'};
 const hour=Math.floor(slot/H)*H-6*H,path=outcomePath426(hour),deadline=clock()+45000;
 const existing=await readJson(path,read,MAX_OUT,AbortSignal.timeout(3000));
 if(existing)return {...flags,state:'ALREADY_RECORDED',hour};
 const journals=[],slots=Array.from({length:60},(_,i)=>hour+i*M);
 for(let i=0;i<slots.length;i+=6){
  if(clock()>=deadline)return {...flags,state:'TIME_BUDGET',hour};
  const page=await Promise.all(slots.slice(i,i+6).map(t=>readJson(opportunityPath426(t),read,limits426.bytes,AbortSignal.timeout(3000))));
  journals.push(...page.filter(Boolean));
 }
 if(clock()>=deadline)return {...flags,state:'TIME_BUDGET',hour};
 // 220 closed 1m bars per batch; these overlapping snapshots cover
 // hour..hour+303m where planned entries can start up to three minutes late.
 const batches=await Promise.all([hour+160*M,hour+303*M].map(t=>readBatch(t)));
 if(clock()>=deadline)return {...flags,state:'TIME_BUDGET',hour};
 const data=matureHour426(hour,journals,batches),raw=JSON.stringify(data);
 if(Buffer.byteLength(raw)>MAX_OUT)return {...flags,state:'SIZE_LIMIT',hour};
 try{await write(path,raw,{access:'private',allowOverwrite:false,addRandomSuffix:false,contentType:'application/json',abortSignal:AbortSignal.timeout(Math.max(1,deadline-clock()))});}
 catch(e){return {...flags,state:/already exists|conflict|409/i.test(String(e?.message??''))?'ALREADY_RECORDED':'STORAGE_UNAVAILABLE',hour};}
 return {...flags,state:data.state,hour,counts:data.counts,observedJournalSlots:data.observedJournalSlots,uniqueOpportunities:data.uniqueOpportunities};
}
