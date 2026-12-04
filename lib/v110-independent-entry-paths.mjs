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

// Shared routing core. A proposal is an independently qualified decision at
// its real decision timestamp, not a vote or a future outcome. No phone I/O.
const MASTER_WINDOW=15*MIN;
const SOURCE_TIE_ORDER=['RADAR','FORECAST','FOLLOWER'];
export function selectUnifiedDecisions(proposals){
 const valid=p=>p&&PATHS.includes(p.source)&&['LONG','SHORT'].includes(p.direction)&&
  typeof p.symbol==='string'&&/^[A-Z0-9]{2,30}$/.test(p.symbol)&&
  Number.isSafeInteger(p.at)&&p.at>0&&typeof p.id==='string'&&p.id.length>0;
 const ordered=proposals.filter(valid).sort((a,b)=>a.at-b.at||
  a.symbol.localeCompare(b.symbol)||SOURCE_TIE_ORDER.indexOf(a.source)-SOURCE_TIE_ORDER.indexOf(b.source)||
  a.id.localeCompare(b.id));
 const accepted=[],seen=new Set(),active=new Map();
 const counts={invalid:proposals.length-ordered.length,duplicateId:0,mergedSameSide:0,
  conflictingSameTime:0,conflictingActiveScenario:0};
 for(let i=0;i<ordered.length;){
  const first=ordered[i],group=[];
  do{
   const p=ordered[i++];
   if(seen.has(p.id)){counts.duplicateId++;continue;}
   seen.add(p.id);group.push(p);
  }while(i<ordered.length&&ordered[i].at===first.at&&ordered[i].symbol===first.symbol);
  if(!group.length)continue;
  const previous=active.get(first.symbol);
  if(previous&&first.at-previous.at<MASTER_WINDOW){
   for(const p of group)counts[p.direction===previous.direction?'mergedSameSide':'conflictingActiveScenario']++;
   continue;
  }
  if(new Set(group.map(p=>p.direction)).size>1){counts.conflictingSameTime+=group.length;continue;}
  const chosen=group[0];
  counts.mergedSameSide+=group.length-1;
  const decision={id:chosen.id,symbol:chosen.symbol,direction:chosen.direction,at:chosen.at,
   source:chosen.source,sources:[...new Set(group.map(p=>p.source))]};
  accepted.push(decision);active.set(first.symbol,decision);
 }
 return {accepted,counts};
}
// Replay the same point-in-time router from the existing frozen journal.
// Do not require a future 30m grid before making an earlier decision.
// Each checkpoint is consumed only if its scheduled closing time has passed.
// Missing checkpoint data never creates a signal.
function unifiedReplay(inputs,now){
 const proposals=[],refs=new Map();
 const sourceStates=Object.fromEntries(PATHS.map(s=>[s,{anchors:0,watch:0,expired:0,missing:0,proposed:0}]));
 for(const source of PATHS){
  const seen=new Set(),last=new Map();
  const rows=inputs[source].filter(r=>r&&['LONG','SHORT'].includes(r.direction)&&
   typeof r.symbol==='string'&&/^[A-Z0-9]{2,30}$/.test(r.symbol)&&
   Number.isSafeInteger(r.sentAt??r.frozenAt)&&(r.sentAt??r.frozenAt)>=BOUNDARY&&
   (r.sentAt??r.frozenAt)<=now).sort((a,b)=>(a.sentAt??a.frozenAt)-(b.sentAt??b.frozenAt));
  for(const row of rows){
   const anchor=row.sentAt??row.frozenAt;
   const id=source+'|'+row.symbol+'|'+row.direction+'|'+anchor;
   if(seen.has(id))continue;
   seen.add(id);
   // Same direction within one source: do not keep restarting a timer.
   // Preserve opposite direction for explicit conflict attribution.
   const key=row.symbol+'|'+row.direction;
   if(anchor-(last.get(key)??-Infinity)<MASTER_WINDOW)continue;
   last.set(key,anchor);
   const tally=sourceStates[source];tally.anchors++;
   const first=Math.ceil((anchor+1)/MIN)*MIN;
   const prefix=[0];
   let result=evaluateIndependentPath(source,prefix,row),missing=false;
   for(const delay of [5,10,15]){
    if(result.state!=='WATCH'||first+delay*MIN>now-1000)break;
    const value=timingReturn(row,0,delay);
    if(!Number.isFinite(value)){missing=true;break;}
    prefix.push(value);result=evaluateIndependentPath(source,prefix,row);
   }
   if(missing||result.state==='UNKNOWN'){tally.missing++;continue;}
   if(result.state==='WATCH'){tally.watch++;continue;}
   if(result.state==='EXPIRED'){tally.expired++;continue;}
   const at=result.minute===0?anchor:first+result.minute*MIN;
   proposals.push({id,symbol:row.symbol,direction:row.direction,source,at});
   refs.set(id,{row,delay:result.minute,first});
   tally.proposed++;
  }
 }
 const {accepted,counts}=selectUnifiedDecisions(proposals);
 const observations=accepted.map(d=>{
  const {row,delay,first}=refs.get(d.id);
  if(first+(delay+15)*MIN>now-1000)return {...d,delay,state:'PENDING'};
  const outcome=timingReturn(row,delay,15),baseline=timingReturn(row,0,15);
  return {...d,delay,state:Number.isFinite(outcome)&&Number.isFinite(baseline)?'OBSERVED':'MISSING',outcome,baseline};
 });
 const summarize=rows=>{
  const measured=rows.filter(r=>r.state==='OBSERVED');
  return {decisions:rows.length,pending:rows.filter(r=>r.state==='PENDING').length,
   missingOutcome:rows.filter(r=>r.state==='MISSING').length,
   delays:Object.fromEntries([0,5,10,15].map(m=>[m,rows.filter(r=>r.delay===m).length])),
   selected:stats(measured.map(r=>r.outcome)),matchedImmediate:stats(measured.map(r=>r.baseline))};
 };
 return {version:'unified-independent-router-v1',status:'RESEARCH_ONLY',readyForPromotion:false,
  policy:{independentSources:true,minimumSources:1,scenarioMinutes:15,sameTimeConflict:'NO_DECISION',
   activeConflict:'KEEP_EXISTING_SCENARIO',tieOrder:SOURCE_TIE_ORDER,holdMinutes:15,
   forwardBoundaryUtc:new Date(BOUNDARY).toISOString(),ordersSent:0,phoneNotices:0,liveChanges:0},
  sourceStates,proposals:proposals.length,routingCounts:counts,all:summarize(observations),
  bySource:Object.fromEntries(PATHS.map(s=>[s,summarize(observations.filter(r=>r.source===s))])),
  byDirection:Object.fromEntries(['LONG','SHORT'].map(s=>[s,summarize(observations.filter(r=>r.direction===s))])),
  caveat:'Replay of archived checkpoints, not a running persistent timer or unified ntfy channel. Same-time tie order is fixed for representation, not a claim of source superiority. Missing archived checkpoints and outcomes remain unknown. No trades, actual fills, new requests or automatic promotion.'};
}

export function summarizeIndependentPaths({forecastRows=[],confirmedRows=[],followerRows=[]}={},now=Date.now()){
 return {policy:INDEPENDENT_POLICY,status:'RESEARCH_ONLY',readyForPromotion:false,
 FOLLOWER:report(followerRows,'FOLLOWER',now),FORECAST:report(forecastRows,'FORECAST',now),RADAR:report(confirmedRows,'RADAR',now),
 unifiedDecisionReplay:unifiedReplay({FOLLOWER:followerRows,FORECAST:forecastRows,RADAR:confirmedRows},now),
 caveat:'Separate hypotheses, no mandatory agreement. Follower uses frozen leader count and subsequent local catch-up only, not verified continued leader motion or phone receipt. Forecast uses local pullback/recovery. Radar is existing confirmed-entry baseline. Checkpoint replay only, not minute-by-minute live scheduling, calibrated ETA or actual fills. No unified live channel or automatic promotion. Full 30m paths required for comparable outcomes.'};
}
