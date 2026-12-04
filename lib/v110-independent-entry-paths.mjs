// Independent research paths; no live consensus gate, no phone or order code.
// Fixed hypotheses, not trained, no adaptive tuning from future outcomes.
import {normalizeTimingGrid,timingReturn} from './v110-entry-timing-grid.mjs';
const MIN=60000,DAY=86400000,BOUNDARY=Date.parse('2026-12-04T07:00:00Z'),COST=22;
const PATHS=['FOLLOWER','FORECAST','RADAR'];
const round=x=>Math.round(x*100)/100;
export const INDEPENDENT_POLICY=Object.freeze({version:'independent-entry-paths-v1',researchOnly:true,liveChanges:0,ordersSent:0,extraMarketRequests:0,checkpointMinutes:[0,5,10,15],holdMinutes:15,costProxyBps:COST,forwardBoundaryUtc:new Date(BOUNDARY).toISOString(),autoPromotion:false});
// This function sees ONLY prices observable at the evaluation checkpoint.
// No prices after that checkpoint, other source votes, or future P&L inputs.
export function evaluateIndependentPath(source,prefix,metadata={}){
 if(!PATHS.includes(source)||!Array.isArray(prefix)||prefix.length>4||prefix.length<1||prefix[0]!==0||!prefix.every(Number.isFinite))
  return {state:'UNKNOWN'};
 if(source==='FOLLOWER'&&(!Number.isInteger(metadata.leaderCount)||metadata.leaderCount<6))
  return {state:'UNKNOWN'};
 if(source==='RADAR')return {state:'CANDIDATE',minute:0,reason:'EXISTING_TECHNICAL_CONFIRMATION'};
 let trough=0;
 for(let i=1;i<prefix.length;i++){
  const p=prefix[i],prev=prefix[i-1];
  if(p<=-25||p>=35)return {state:'EXPIRED',minute:5*i,reason:p<=-25?'ADVERSE_EXTENSION':'LATE_EXTENSION'};
  if(source==='FOLLOWER'&&p>=3&&p<=25&&p-prev>=3)
   return {state:'CANDIDATE',minute:5*i,reason:'FIRST_LOCAL_CATCH_UP'};
  if(source==='FORECAST'&&trough<=-10&&p-trough>=5&&p-prev>=3&&p<=10)
   return {state:'CANDIDATE',minute:5*i,reason:'RECOVERY_AFTER_PULLBACK'};
  trough=Math.min(trough,p);
 }
 return prefix.length===4?{state:'EXPIRED',minute:15,reason:'NO_LOCAL_TRIGGER'}:{state:'WATCH',minute:(prefix.length-1)*5};
}
function stats(values){
 const n=values.length,mean=n?values.reduce((a,b)=>a+b,0)/n:null;
 return {n,strong50:values.filter(x=>x>=50).length,adverse50:values.filter(x=>x<=-50).length,meanBps:n?round(mean):null,meanAfterCostBps:n?round(mean-COST):null};
}
function panel(rows,source){
 const known=[],triggered=[],counts={UNKNOWN:0,EXPIRED:0,CANDIDATE:0},delays={0:0,5:0,10:0,15:0},reasons={};
 for(const r of rows){
  const grid=normalizeTimingGrid(r.entryTimingGrid);
  if(!grid){counts.UNKNOWN++;continue;}
  const result=evaluateIndependentPath(source,[0,...grid.slice(0,3)],r);
  if(result.state==='UNKNOWN'){counts.UNKNOWN++;continue;}
  const baseline=timingReturn(r,0,15);
  if(!Number.isFinite(baseline)){counts.UNKNOWN++;continue;}
  const chosen=result.state==='CANDIDATE'?timingReturn(r,result.minute,15):null;
  if(result.state==='CANDIDATE'&&!Number.isFinite(chosen)){counts.UNKNOWN++;continue;}
  known.push(baseline);counts[result.state]++;
  reasons[result.reason]=(reasons[result.reason]??0)+1;
  if(result.state==='CANDIDATE'){delays[result.minute]++;triggered.push({chosen,baseline});}
 }
 return {anchors:rows.length,counts,reasons,delays,coveragePct:known.length?round(100*triggered.length/known.length):null,
  allKnownImmediate:stats(known),selectedImmediate:stats(triggered.map(r=>r.baseline)),selectedPath:stats(triggered.map(r=>r.chosen))};
}
// Keep coverage separate from performance; missing data must never be treated as a loss.
function directionEvidence(rows,source){
 const result=panel(rows,source);
 const missingGrid=rows.filter(r=>!normalizeTimingGrid(r.entryTimingGrid)).length;
 const known=result.allKnownImmediate.n;
 return {anchors:rows.length,completeGrid:rows.length-missingGrid,missingGrid,
  unknownOther:result.counts.UNKNOWN-missingGrid,evaluable:known,
  coveragePct:rows.length?round(100*known/rows.length):null,
  selected:result.selectedPath,selectedImmediate:result.selectedImmediate,
  counts:result.counts,delays:result.delays,reasons:result.reasons};
}
function directionReport(rows,source){
 return Object.fromEntries(['LONG','SHORT'].map(direction=>[
  direction,directionEvidence(rows.filter(r=>r.direction===direction),source)
 ]));
}
function report(input,source,now){
 const unique=[],last=new Map();
 for(const r of [...input].filter(r=>r&&['LONG','SHORT'].includes(r.direction)&&typeof r.symbol==='string'&&Number.isSafeInteger(r.sentAt??r.frozenAt)&&(r.sentAt??r.frozenAt)<=now).sort((a,b)=>(a.sentAt??a.frozenAt)-(b.sentAt??b.frozenAt))){
  const t=r.sentAt??r.frozenAt;
  if(t-(last.get(r.symbol)??-Infinity)<30*MIN)continue;
  last.set(r.symbol,t);unique.push(r);
 }
 // Pending samples are shown separately, never counted as failures.
 const mature=unique.filter(r=>Math.ceil(((r.sentAt??r.frozenAt)+1)/MIN)*MIN+30*MIN<=now-1000);
 return {pending:unique.length-mature.length,all:panel(mature,source),historical:panel(mature.filter(r=>(r.sentAt??r.frozenAt)<BOUNDARY),source),forward:panel(mature.filter(r=>(r.sentAt??r.frozenAt)>=BOUNDARY),source),directionEvidence:{all:directionReport(mature,source),forward:directionReport(mature.filter(r=>(r.sentAt??r.frozenAt)>=BOUNDARY),source)},distinctForwardDays:new Set(mature.filter(r=>(r.sentAt??r.frozenAt)>=BOUNDARY&&normalizeTimingGrid(r.entryTimingGrid)).map(r=>Math.floor((r.sentAt??r.frozenAt)/DAY))).size};
}
export function summarizeIndependentPaths({forecastRows=[],confirmedRows=[],followerRows=[]}={},now=Date.now()){
 return {policy:INDEPENDENT_POLICY,status:'RESEARCH_ONLY',readyForPromotion:false,
 FOLLOWER:report(followerRows,'FOLLOWER',now),FORECAST:report(forecastRows,'FORECAST',now),RADAR:report(confirmedRows,'RADAR',now),
 caveat:'Separate hypotheses, no mandatory agreement. Follower uses frozen leader count and subsequent local catch-up only, not verified continued leader motion or phone receipt. Forecast uses local pullback/recovery. Radar is existing confirmed-entry baseline. Checkpoint replay only, not minute-by-minute live scheduling, calibrated ETA or actual fills. No unified live channel or automatic promotion. Full 30m paths required for comparable outcomes.'};
}
