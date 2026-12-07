// Read-only aggregated research results, including the unfinished UTC day.
// Never expose individual decisions, private journal rows, account data or trade instructions.
import {MEMORY_GROUPS} from '../memory-universe.mjs';
import {periodStats,qualification} from './master-quality.mjs';
import {readBatch} from './market-memory.mjs';
const DAY=86400000,M=60000;
const day=t=>new Date(t).toISOString().slice(0,10);
const arms=['BASELINE','DELAY_3','DELAY_5','DELAY_10','DELAY_15','STRUCTURE_PRESSURE','FIB_TOUCH','RETEST','FLOW','RECEIPTS','NEWS_ALIGNED','MASTER','MASTER_RETEST'];
function clean(r){
 return {anchors:r.anchors,missing:r.missing,entered:r.entered,positive:r.positive,positivePct:r.entered?100*r.positive/r.entered:null,coverage:r.coverage,participation:r.participation,meanNetBps:r.meanNetBps,meanStressBps:r.meanStressBps,meanPairedBps:r.meanPairedBps,netPerAnchorBps:r.anchors?r.sum/r.anchors:null,days:r.days,symbolCount:r.symbols.length};
}
export function masterScoreboard(batch,now){
 if(!batch||!Number.isSafeInteger(batch.slot)||batch.slot>now||now-batch.slot>3*M||!Number.isSafeInteger(batch.completedAt)||batch.completedAt>now)return null;
 const s=batch.masterQuality;
 if(s?.policy!=='master-quality-v1'||!Number.isSafeInteger(s.epoch)||s.epoch>now||s.slot!==batch.slot)return null;
 const from=day(now-21*DAY),to=day(now+DAY);
 const groups=Object.fromEntries(Object.keys(MEMORY_GROUPS).map(g=>{
  const stats=Object.fromEntries(arms.map(a=>[a,clean(periodStats(s.daily,g,a,from,to))]));
  const q=qualification(s,g,now);
  return [g,{qualification:q.state,selected:q.selected,stats}];
 }));
 const all=Object.fromEntries(arms.map(a=>{
  const r={anchors:0,missing:0,entered:0,positive:0,sum:0,stress:0,paired:0,days:0,symbols:[]};
  const names=new Set();
  for(const g of Object.keys(MEMORY_GROUPS)){
   const v=periodStats(s.daily,g,a,from,to);
   for(const k of ['anchors','missing','entered','positive','sum','stress','paired'])r[k]+=v[k];
   for(const n of v.symbols)names.add(n);
  }
  r.symbols=[...names];
  r.days=Object.entries(s.daily??{}).filter(([k,d])=>k>=from&&k<to&&Object.values(d).some(g=>(g.arms?.[a]?.entered??0)>0)).length;
  r.coverage=r.anchors+r.missing?r.anchors/(r.anchors+r.missing):0;
  r.participation=r.anchors?r.entered/r.anchors:0;
  r.meanNetBps=r.entered?r.sum/r.entered:null;r.meanStressBps=r.entered?r.stress/r.entered:null;r.meanPairedBps=r.anchors?r.paired/r.anchors:null;
  return [a,clean(r)];
 }));
 return {state:'DESCRIPTIVE_ONLY',observedAt:batch.completedAt,epoch:s.epoch,from,toExclusive:to,includesPartialUtcDay:true,horizonMinutes:30,costBps:26,stressExtraBps:10,universe:31,freshMarkets:batch.rows?.length??0,missingMarkets:batch.missing?.length??0,pending:s.pending?.length??0,conflicts:s.conflicts??0,all,groups,notTrade:true,readyForLivePromotion:false};
}
export async function handleMasterScoreboard(req,res,{now=Date.now(),read=readBatch}={}){
 res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');
 const slot=Math.floor(now/M)*M;
 for(const t of [slot,slot-M,slot-2*M]){
  const r=masterScoreboard(await read(t),now);
  if(r)return res.status(200).json(r);
 }
 return res.status(503).json({state:'UNAVAILABLE',notTrade:true,readyForLivePromotion:false});
}
