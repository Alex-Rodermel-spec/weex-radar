// Point-in-time join of existing authenticated receipt observations and public-market memory.
// Private research ledger; never a trade gate or publisher.
import {newsMatchesAsset} from '../memory-universe.mjs';
import {put} from '@vercel/blob';
import {readBatch,memoryEnabled} from './market-memory.mjs';
import {parseV110NewsComment} from './v110-news-shadow.mjs';
const M=60000,REPO='Alex-Rodermel-spec/weex-radar';
const side=d=>d===1?'LONG':d===-1?'SHORT':null;
export function receiptAgreement(observations,history,symbol,d,now){
 return Object.fromEntries(['FORECAST','FOLLOWER'].map(source=>{
  if(history?.[source]!==true)return [source,'UNKNOWN'];
  const valid=observations.filter(o=>o.source===source&&o.receipt?.symbol===symbol&&['LONG','SHORT'].includes(o.receipt?.direction)&&Number.isSafeInteger(o.receipt.sentAt)&&o.receipt.sentAt<=now&&now-o.receipt.sentAt<=15*M);
  if(!valid.length)return [source,'NO_RECENT_RECEIPT'];
  const dirs=new Set(valid.map(o=>o.receipt.direction));
  return [source,dirs.size>1?'MIXED':dirs.has(d)?'ALIGNED':'CONFLICT'];
 }));
}
export function newsAgreement(comments,symbol,d,now){
 if(!Array.isArray(comments))return 'UNKNOWN';
 const unique=new Map();
 for(const c of comments){
  const created=Date.parse(c?.created_at),updated=Date.parse(c?.updated_at);
  if(!Number.isFinite(created)||created>now||!Number.isFinite(updated)||updated>now)continue;
  for(const e of parseV110NewsComment(c.body)){
   if(!e.primaryTimeVerified||e.planned||e.detectedAt<e.publishedAt||e.detectedAt-e.publishedAt>5*M||e.detectedAt>created+1000||now-e.publishedAt>60*M||!e.impactAssets.some(x=>newsMatchesAsset(x,symbol))||!e.marketImpact)continue;
   if(!unique.has(e.eventId))unique.set(e.eventId,e.marketImpact);
  }
 }
 const dirs=new Set(unique.values());
 return !dirs.size?'NO_VERIFIED_MATCH':dirs.size>1||dirs.has('MIXED')?'MIXED':dirs.has(d==='LONG'?'POSITIVE':'NEGATIVE')?'EDITORIAL_ALIGNED':'EDITORIAL_CONFLICT';
}
export function buildUnifiedStudy({batch,master,observations=[],comments=null,now}){
 if(!batch||!Number.isSafeInteger(batch.slot)||batch.slot>now||now-batch.slot>2*M||!Number.isSafeInteger(batch.completedAt)||batch.completedAt>now)return [];
 const rows=[];
 for(const r of batch.rows??[]){
  if(!Number.isSafeInteger(r.at)||r.at>now||now-r.at>2*M)continue;
  const proposals=(master?.freshCandidates??[]).filter(p=>p.symbol===r.symbol&&['LONG','SHORT'].includes(p.direction)&&p.at<=now&&now-p.at<=90000).map(p=>({id:['RECEIPT',r.symbol,p.direction,p.at].join(':'),direction:p.direction,at:p.at,source:p.source,receiptSources:(p.sources??[p.source]).filter(x=>['RADAR','FORECAST','FOLLOWER'].includes(x))}));
  const dWatch=x=>x==='LONG_WATCH'?'LONG':x==='SHORT_WATCH'?'SHORT':null;
  for(const [source,decision] of [['MTF',r.mtf?.asOf===batch.slot?dWatch(r.mtf.decision):null],['CORE',dWatch(r.core?.decision)]]){
   if(decision)proposals.push({id:[source,r.symbol,batch.slot,decision].join(':'),direction:decision,at:batch.slot,source});
  }
  for(const p of r.quality?.pending??[]){
   if(p.state==='RETEST_CONFIRMED'&&p.terminalAt===batch.slot&&side(p.d))proposals.push({id:['RETEST',r.symbol,p.id].join(':'),direction:side(p.d),at:p.terminalAt,source:'RETEST',minutes:p.minutes,pressure:r.closedPressure?.sign===p.d});
  }
  for(const [model,frames] of [['WEDGE',r.wedge?.frames],['TRIANGLE',r.wedge?.triangles],['EARLY_WEDGE',r.wedge?.early]]){
   for(const [n,s] of Object.entries(frames??{})){
    const h=s?.break;
    if(h?.confirmedAt===batch.slot&&side(h.d))proposals.push({id:[model,r.symbol,n,h.id].join(':'),direction:side(h.d),at:h.confirmedAt,source:model,minutes:Number(n),choch:h.choch,pressure:h.pressure});
   }
  }
  for(const hit of r.scenario?.hits??[]){
   const d=side(r.scenario?.state?.d);
   if(d&&r.scenario.stage==='BREAK_OBSERVED'&&r.scenario.slot===batch.slot)proposals.push({id:['SCENARIO',r.symbol,r.scenario.state.impulseId,hit.zone,hit.minutes].join(':'),direction:d,at:batch.slot,source:'SMART_SCENARIO',minutes:hit.minutes,pressure:hit.pressure,choch:hit.choch===true});
  }
  for(const p of proposals){
   const d=p.direction==='LONG'?1:-1;
   rows.push({...p,symbol:r.symbol,sessionPreference:r.sessionPreference??'UNKNOWN',decisionAt:now,entryAt:Math.ceil(now/M)*M+M,receipts:receiptAgreement(observations,master?.history,r.symbol,p.direction,now),news:newsAgreement(comments,r.symbol,p.direction,now),discoveryContext:(batch.newsMemory?.events??[]).filter(e=>e.firstSeenAt<=now&&now-e.firstSeenAt<=60*M&&e.symbols?.includes(r.symbol)).slice(0,8).map(e=>e.id),scenario:r.scenario?.stage??'UNAVAILABLE',fib:Object.fromEntries([30,60,240].map(n=>{const z=r.fib?.[n];return [n,z?.slot!==batch.slot?'UNKNOWN':z?.state==='TOUCHED'&&z.d===d?'TOUCH_ALIGNED':z?.d!==d?'CONFLICT':z?.state??'UNKNOWN']})),book:Number.isFinite(r.book?.bidShare)?(d===1?r.book.bidShare>=60:r.book.bidShare<=40):null,acceleration:r.core?.acceleration?.state??'UNKNOWN',notTrade:true});
  }
 }
 return [...new Map(rows.map(r=>[r.id,r])).values()].slice(0,100);
}
export async function recordUnifiedStudy({master,observations,env=process.env,clock=Date.now,fetchImpl=fetch,read=readBatch,write=put}={}){
 const now=clock(),base={notTrade:true,ordersSent:0,phoneNotices:0};
 if(!memoryEnabled(env,now))return {...base,state:'DISABLED'};
 const slot=Math.floor(now/M)*M;
 const receiptHistory=Object.fromEntries(['RADAR','FORECAST','FOLLOWER'].map(k=>[k,typeof master?.history?.[k]==='boolean'?master.history[k]:null]));
 const batch=await read(slot)??await read(slot-M);
 if(!batch)return {...base,state:'MEMORY_UNAVAILABLE',slot,receiptHistory};
 const readAt=clock(),readSlot=Math.floor(readAt/M)*M;
 if(!Number.isSafeInteger(readAt)||readAt<now)return {...base,state:'INVALID_OBSERVATION_CLOCK',slot,receiptHistory};
 let rows=buildUnifiedStudy({batch,master,observations,now:readAt});
 // A genuinely empty observation is evidence, not a missing input. Store it
 // separately so a later nonempty observation in the same minute can win.
 if(!rows.length){
  if(!Number.isSafeInteger(batch.completedAt)||batch.completedAt>readAt||batch.slot>readAt||readAt-batch.slot>2*M||!Array.isArray(batch.rows)||!batch.rows.some(r=>Number.isSafeInteger(r.at)&&r.at<=readAt&&readAt-r.at<=2*M)||!Object.values(receiptHistory).every(x=>x===true))return {...base,state:'INPUT_INCOMPLETE',slot:readSlot,batchSlot:batch.slot,receiptHistory};
  try{
   await write('mega-confluence/v1/'+new Date(readSlot).toISOString().slice(0,16).replace(/:/g,'-')+'.empty.json',JSON.stringify({policy:'mega-confluence-v1',slot:readSlot,observedAt:readAt,rows:[],receiptHistory,observation:'NO_CANDIDATES',...base}),{access:'private',allowOverwrite:false,addRandomSuffix:false,contentType:'application/json'});
   return {...base,state:'NO_CANDIDATES_SAVED',slot:readSlot,batchSlot:batch.slot,observedAt:readAt,receiptHistory,count:0};
  }catch(e){return {...base,state:/already exists|conflict|409/i.test(String(e?.message??''))?'DUPLICATE_EMPTY_SLOT':'STORAGE_UNAVAILABLE',slot:readSlot,receiptHistory};}
 }
 let comments=null;
 try{
  const r=await fetchImpl('https://api.github.com/repos/'+REPO+'/issues/62/comments?per_page=100&page=1',{cache:'no-store',signal:AbortSignal.timeout(2500),headers:{Accept:'application/vnd.github+json','User-Agent':'WEEX-MEGA-RESEARCH'}});
  if(r.ok){const raw=await r.text();if(raw.length<=175000){const a=JSON.parse(raw);if(Array.isArray(a)&&a.length<=100)comments=a;}}
 }catch{}
 const observed=clock(),observedSlot=Math.floor(observed/M)*M;
 if(!Number.isSafeInteger(observed)||observed<readAt)return {...base,state:'INVALID_OBSERVATION_CLOCK',slot,receiptHistory};
 rows=buildUnifiedStudy({batch,master,observations,comments,now:observed});
 if(!rows.length)return {...base,state:'STALE_AFTER_READ',slot:observedSlot,batchSlot:batch.slot,receiptHistory};
 try{
  await write('mega-confluence/v1/'+new Date(observedSlot).toISOString().slice(0,16).replace(/:/g,'-')+'.json',JSON.stringify({policy:'mega-confluence-v1',slot:observedSlot,observedAt:observed,rows,receiptHistory,...base}),{access:'private',allowOverwrite:false,addRandomSuffix:false,contentType:'application/json'});
  return {...base,state:'SAVED',slot:observedSlot,batchSlot:batch.slot,observedAt:observed,receiptHistory,count:rows.length,newsKnown:rows.filter(r=>r.news.startsWith('EDITORIAL')||r.news==='MIXED').length};
 }catch(e){return {...base,state:/already exists|conflict|409/i.test(String(e?.message??''))?'DUPLICATE_SLOT':'STORAGE_UNAVAILABLE'};}
}

