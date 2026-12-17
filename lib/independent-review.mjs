// Read-only #313 research. No changes to the pilot, real orders, alerts or selection.
import {MEMORY_SYMBOLS} from '../memory-universe.mjs';
const M=60000,H=[1,5,10,15,30],HOST='https://api-contract.weex.com/capi/v3/market/';
const POLICY='weex-independent-review-v1',num=x=>(typeof x==='number'||typeof x==='string'&&x.trim()!=='')&&Number.isFinite(Number(x))?Number(x):null;
const pos=x=>Number.isFinite(x)&&x>0,valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
const rate=x=>{const n=num(x);return n!==null&&n>=0&&n<=.05?n:null;};
export function contractRates(raw,at){
 const out={};for(const x of raw?.symbols??[]){
  if(!MEMORY_SYMBOLS.includes(x.symbol)||out[x.symbol])continue;
  const maker=rate(x.makerFeeRate),taker=rate(x.takerFeeRate),apiMaker=rate(x.apiMakerFeeRate),apiTaker=rate(x.apiTakerFeeRate);
  out[x.symbol]={maker,taker,apiMaker,apiTaker,minLeverage:num(x.minLeverage),maxLeverage:num(x.maxLeverage),minOrderSize:num(x.minOrderSize),at};
 }return out;
}
export function fundingRates(raw,at){
 const out={};for(const x of Array.isArray(raw)?raw:[]){
  const time=num(x.time),next=num(x.nextFundingTime),mark=num(x.markPrice),forecast=num(x.forecastFundingRate),last=num(x.lastFundingRate);
  if(!MEMORY_SYMBOLS.includes(x.symbol)||time===null||time>at+1000||at-time>5*M||!pos(mark)||!pos(next)||next<time||out[x.symbol])continue;
  out[x.symbol]={at:time,next,mark,forecast,last,intervalMinutes:num(x.collectCycle)};
 }return out;
}
async function publicGet(path,fetchImpl){
 const r=await fetchImpl(HOST+path,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(2500),headers:{Accept:'application/json'}});
 if(!r.ok||Number(r.headers?.get?.('content-length')||0)>2000000)throw Error('HTTP_OR_SIZE');
 const reader=r.body?.getReader();if(!reader)throw Error('NO_BODY');
 const parts=[];let n=0;try{while(true){const x=await reader.read();if(x.done)break;n+=x.value.length;if(n>2000000){await reader.cancel();throw Error('SIZE');}parts.push(Buffer.from(x.value));}}finally{reader.releaseLock();}
 const d=JSON.parse(Buffer.concat(parts).toString('utf8'));return d?.data??d;
}
export async function collectCostReference(prior,slot,clock,fetchImpl){
 const s=structuredClone(prior??{contracts:{},funding:{},contractAttempt:null,fundingAttempt:null});
 const dueC=s.contractAttempt===null||slot-s.contractAttempt>=60*M,dueF=s.fundingAttempt===null||slot-s.fundingAttempt>=15*M;
 await Promise.all([
  dueC?(async()=>{s.contractAttempt=slot;try{const x=contractRates(await publicGet('exchangeInfo',fetchImpl),clock());if(!Object.keys(x).length)throw Error('EMPTY');s.contracts=x;s.contractState='FETCHED';}catch{s.contractState='UNAVAILABLE';}})():null,
  dueF?(async()=>{s.fundingAttempt=slot;try{const x=fundingRates(await publicGet('premiumIndex',fetchImpl),clock());if(!Object.keys(x).length)throw Error('EMPTY');s.funding=x;s.fundingState='FETCHED';}catch{s.fundingState='UNAVAILABLE';}})():null
 ]);return s;
}
export function costView(s,now){
 if(!s)return null;
 return {contractState:s.contractState??'UNKNOWN',fundingState:s.fundingState??'UNKNOWN',contractAttempt:s.contractAttempt,fundingAttempt:s.fundingAttempt,contracts:MEMORY_SYMBOLS.map(symbol=>{
 const c=s.contracts?.[symbol],f=s.funding?.[symbol],cf=c&&now-c.at<=120*M&&c.at<=now,ff=f&&now-f.at<=20*M&&f.at<=now+1000;
 return {symbol,contractFresh:!!cf,apiMakerBps:cf&&c.apiMaker!==null?c.apiMaker*10000:null,apiTakerBps:cf&&c.apiTaker!==null?c.apiTaker*10000:null,manualMakerBps:cf&&c.maker!==null?c.maker*10000:null,manualTakerBps:cf&&c.taker!==null?c.taker*10000:null,maxLeverage:cf?c.maxLeverage:null,minOrderSize:cf?c.minOrderSize:null,fundingForecastBps:ff&&f.forecast!==null?f.forecast*10000:null,nextFundingAt:ff?f.next:null,mark:ff?f.mark:null,fundingAt:ff?f.at:null};}),notAccountFees:true,notActualFills:true};
}
const keyFor=h=>[h.symbol,h.direction,h.signalAt,h.entryAt].join('/');
function barMap(row){const m=new Map();for(const b of row?.closedBars??[])m.set(b.t,m.has(b.t)?null:b);return m;}
function pathStats(map,first,entry,d,h){
 const bars=Array.from({length:h},(_,i)=>map.get(first+i*M));
 if(!pos(entry)||!bars.every((b,i)=>valid(b,first+i*M)))return null;
 return {grossBps:10000*d*(bars.at(-1).c/entry-1),maeBps:Math.max(0,...bars.map(b=>-10000*d*((d===1?b.l:b.h)/entry-1))),mfeBps:Math.max(0,...bars.map(b=>10000*d*((d===1?b.h:b.l)/entry-1)))};
}
export function stepIndependent(prior,trial,news,rows,slot,now){
 if(prior?.policy===POLICY&&prior.slot>=slot)return prior;
 const s=prior?.policy===POLICY?structuredClone(prior):{policy:POLICY,since:slot,slot:slot-M,signals:{},newsPending:[],newsSeen:{},newsResults:{},newsSkipped:0};
 const maps=new Map(rows.map(r=>[r.symbol,barMap(r)]));
 // The closed trial is authoritative; same candidate across leverages is one market observation.
 for(const a of trial?.accounts??[])for(const h of a.history??[]){
  if(!MEMORY_SYMBOLS.includes(h.symbol)||!['LONG','SHORT'].includes(h.direction)||!pos(h.entryPrice)||!pos(h.exitPrice)||!pos(h.notionalEur)||!Number.isFinite(h.netEur)||!Number.isSafeInteger(h.entryAt)||!Number.isSafeInteger(h.exitAt))continue;
  const k=keyFor(h),g=s.signals[k]??={symbol:h.symbol,direction:h.direction,signalAt:h.signalAt,entryAt:h.entryAt,entryPrice:h.entryPrice,accounts:{},horizons:{},funding:null};
  const d=h.direction==='LONG'?1:-1,gross=h.notionalEur*d*(h.exitPrice/h.entryPrice-1),cost=num(h.modeledCostEur);
  g.accounts[a.leverage]={exitAt:h.exitAt,exitPrice:h.exitPrice,reason:h.reason,net:h.netEur,gross,cost,notional:h.notionalEur,holdMinutes:(h.exitAt-h.entryAt)/M,costDrag:cost===null?null:gross>0&&h.netEur<=0&&h.reason!=='LIQUIDATION_PROXY',modelAdjustment:cost===null?null:h.netEur-(gross-cost)};
 }
 for(const g of Object.values(s.signals)){
  for(const h of [5,10,15]){
   if(g.horizons[h]||slot<g.entryAt+h*M)continue;
   const v=pathStats(maps.get(g.symbol)??new Map(),g.entryAt,g.entryPrice,g.direction==='LONG'?1:-1,h);
   if(v)g.horizons[h]={state:'MEASURED',...v};
   else if(slot>=g.entryAt+(h+3)*M)g.horizons[h]={state:'MISSING'};
  }
 }
 // News measurement starts after discovery, not at a retrospectively claimed event time.
 // Only narrowly mapped pairs; bound sample and retain explicit missed/missing counts.
 for(const [k,t] of Object.entries(s.newsSeen))if(now-t>24*60*M)delete s.newsSeen[k];
 const events=(news?.events??[]).filter(e=>Number.isSafeInteger(e.firstSeenAt)&&e.firstSeenAt<=now&&now-e.firstSeenAt<=5*M).sort((a,b)=>Number(!!b.primaryPageVerified)-Number(!!a.primaryPageVerified)||Number(b.sourceKind==='OFFICIAL_FEED')-Number(a.sourceKind==='OFFICIAL_FEED')||a.firstSeenAt-b.firstSeenAt);
 // One matched pre/post control per symbol and scheduled bar; overlapping headlines are not independent.
 s.newsControlSeen??={};
 for(const [k,t] of Object.entries(s.newsControlSeen))if(now-t>24*60*M)delete s.newsControlSeen[k];
 let added=0;
 for(const e of events){
  if(typeof e.id!=='string'||!e.symbols?.length||e.symbols.length>4)continue;
  for(const symbol of e.symbols){
   if(!MEMORY_SYMBOLS.includes(symbol))continue;
   const k=e.id+'/'+symbol;if(s.newsSeen[k])continue;
   s.newsSeen[k]=now;
   if(added>=12||s.newsPending.length>=120||Object.keys(s.newsSeen).length>3000){s.newsSkipped++;continue;}
   const source=e.primaryPageVerified?'PUBLICATION_MATCHED':e.sourceKind==='OFFICIAL_FEED'?'OFFICIAL_UNVERIFIED':'MEDIA_UNVERIFIED';
   const first=Math.ceil(now/M)*M+M,controlKey=symbol+'/'+first;
   // Save only closed bars strictly before first detection; no retrospective backfill.
   let preControl=null;
   if(!s.newsControlSeen[controlKey]){
    s.newsControlSeen[controlKey]=now;
    const edge=Math.floor(e.firstSeenAt/M)*M,map=maps.get(symbol)??new Map();
    preControl={};
    for(const h of H){const start=edge-h*M,base=pathStats(map,start,map.get(start)?.o,1,h);if(base)preControl[h]=Math.abs(base.grossBps);}
   }
   s.newsPending.push({k,symbol,source,first,detectedAt:e.firstSeenAt,horizons:{},preControl});added++;
  }
 }
 const pending=[];
 for(const p of s.newsPending){
  const map=maps.get(p.symbol)??new Map();
  for(const h of H){
   if(p.horizons[h]||slot<p.first+h*M)continue;
   const b=map.get(p.first),v=pathStats(map,p.first,b?.o,1,h);
   if(!v&&slot<p.first+(h+3)*M)continue;
   p.horizons[h]=v?'MEASURED':'MISSING';
   const k=p.source+'/'+h,z=s.newsResults[k]??={measured:0,missing:0,sum:0,abs:0,up:0,down:0};
   if(v){z.measured++;z.sum+=v.grossBps;z.abs+=Math.abs(v.grossBps);z.up+=Number(v.grossBps>0);z.down+=Number(v.grossBps<0);
    if(Number.isFinite(p.preControl?.[h])){z.paired=(z.paired??0)+1;z.preAbs=(z.preAbs??0)+p.preControl[h];z.postAbs=(z.postAbs??0)+Math.abs(v.grossBps);}
   }else z.missing++;
  }if(H.some(h=>!p.horizons[h]))pending.push(p);
 }
 s.newsPending=pending;s.slot=slot;return s;
}
// At most one unique fully closed signal per five-minute polling slot. No guessed
// payment when exit occurs in the settlement minute or account outcome is unknown.
export async function checkSettlements(s,trial,slot,fetchImpl){
 if(!s||s.lastFundingCheck===slot||slot%(5*M)!==0)return s;
 const active=new Set((trial?.accounts??[]).flatMap(a=>[a.position,a.pending].filter(Boolean).map(p=>[p.symbol,p.d===1?'LONG':'SHORT',p.observedAt,p.first].join('/'))));
 const g=Object.entries(s.signals).find(([k,v])=>!active.has(k)&&!v.funding&&Object.values(v.accounts).length);
 if(!g)return s;s.lastFundingCheck=slot;
 const v=g[1],end=Math.max(...Object.values(v.accounts).map(a=>a.exitAt));
 try{
  const raw=await publicGet('fundingRate?'+new URLSearchParams({symbol:v.symbol,startTime:String(v.entryAt),endTime:String(end),limit:'50'}),fetchImpl);
  if(!Array.isArray(raw)||raw.length>=50)throw Error('FORMAT');
  const records=raw.map(x=>({symbol:x.symbol,time:num(x.fundingTime),rate:num(x.fundingRate),mark:num(x.markPrice)}));
  if(records.some(x=>x.symbol!==v.symbol||!Number.isSafeInteger(x.time)||x.time<v.entryAt||x.time>end||x.rate===null||!pos(x.mark))||new Set(records.map(x=>x.time)).size!==records.length)throw Error('DATA');
  v.funding={state:records.length?'PUBLIC_HISTORY':'EMPTY_UNVERIFIED',checkedAt:slot,records};
 }catch{v.funding={state:'UNAVAILABLE',checkedAt:slot,records:[]};}
 return s;
}
export function independentView(s,now){
 if(!s)return null;
 const signals=Object.values(s.signals),exits={};
 for(const g of signals)for(const [lev,a] of Object.entries(g.accounts)){
  const k=lev+'/'+a.reason,z=exits[k]??={n:0,net:0,gross:0,cost:0,costKnown:0,costDrag:0,minutes:0};
  z.n++;z.net+=a.net;z.gross+=a.gross;if(a.cost!==null){z.cost+=a.cost;z.costKnown++;}z.costDrag+=Number(a.costDrag===true);z.minutes+=a.holdMinutes;
 }
 const horizons=[5,10,15].map(h=>{const measured=signals.map(g=>g.horizons[h]).filter(x=>x?.state==='MEASURED');return {minutes:h,n:measured.length,missing:signals.filter(g=>g.horizons[h]?.state==='MISSING').length,meanGrossBps:measured.length?measured.reduce((n,x)=>n+x.grossBps,0)/measured.length:null,meanMaeBps:measured.length?measured.reduce((n,x)=>n+x.maeBps,0)/measured.length:null,meanMfeBps:measured.length?measured.reduce((n,x)=>n+x.mfeBps,0)/measured.length:null};});
 return {since:s.since,slot:s.slot,uniqueSignals:signals.length,closedAccounts:signals.reduce((n,g)=>n+Object.keys(g.accounts).length,0),exits:Object.entries(exits).map(([key,v])=>({key,...v})),horizons,newsPending:s.newsPending.length,newsSkipped:s.newsSkipped,newsResults:Object.entries(s.newsResults).map(([key,v])=>({key,measured:v.measured,missing:v.missing,meanMoveBps:v.measured?v.sum/v.measured:null,meanAbsBps:v.measured?v.abs/v.measured:null,up:v.up,down:v.down,pairedControls:v.paired??0,meanPreAbsBps:v.paired?v.preAbs/v.paired:null,meanPostAbsPairedBps:v.paired?v.postAbs/v.paired:null,meanExcessAbsBps:v.paired?(v.postAbs-v.preAbs)/v.paired:null})),fundingHistory:signals.map(g=>({symbol:g.symbol,entryAt:g.entryAt,status:g.funding?.state==='PUBLIC_HISTORY'&&!g.funding.records?.length?'EMPTY_UNVERIFIED':g.funding?.state??'PENDING',records:g.funding?.records??[],accounts:Object.entries(g.accounts).map(([leverage,a])=>{const rs=g.funding?.records??[],boundary=rs.some(r=>r.time===g.entryAt||r.time>=a.exitAt-M&&r.time<=a.exitAt);return {leverage,estimatedFundingEur:g.funding?.state==='PUBLIC_HISTORY'&&rs.length>0&&!boundary?rs.filter(r=>r.time>g.entryAt&&r.time<a.exitAt-M).reduce((n,r)=>n-(g.direction==='LONG'?1:-1)*a.notional*r.mark/g.entryPrice*r.rate,0):null,boundaryAmbiguous:boundary};})})),notTrade:true,automaticPromotion:false,note:'5/10/15m counterfactual close ignores stop and take; not actual fills. News reaction is association since detection, not causation. Paired controls compare equal-length closed pre-detection and prospective post-detection windows, at most one per symbol/scheduled bar; no statistical independence or causal claim. Funding history is public, boundary-minute exposure uncertain; EUR is trial nominal proxy.'};
}
