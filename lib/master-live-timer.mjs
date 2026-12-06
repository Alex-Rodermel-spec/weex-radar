// MEGA BRAIN: evaluate independent published scenarios on live closed 1m data.
// Read-only. No publishing, orders, new requests, or persistent state writes.
import {summarizeMinuteStructure} from './minute-structure-study.mjs';
import {evaluateIndependentPath,selectUnifiedDecisions} from './v110-independent-entry-paths.mjs';
import {isConfirmedRadarTitle} from './mega-radar-format.mjs';
import {parseConfirmedNotification} from './signal-quality.mjs';
const MIN=60000,WINDOW=15*MIN,FRESH=90000;
const positive=x=>Number.isFinite(x)&&x>0;
const validSide=x=>x==='LONG'||x==='SHORT';
const validId=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
export function radarMasterProposal(row,now){
 if(!isConfirmedRadarTitle(row?.title))return null;
 const r=parseConfirmedNotification(row);
 if(!r||!validId(r.id)||!validSide(r.direction)||r.sentAt>now||
  now-r.sentAt>WINDOW||!Number.isSafeInteger(r.candleCloseAt)||
  r.candleCloseAt>r.sentAt||r.sentAt-r.candleCloseAt>90000)return null;
 return {id:'RADAR|'+r.id,source:'RADAR',symbol:r.symbol,direction:r.direction,at:r.sentAt,delay:0};
}
export function liveMasterObservation({source,receipt,leaderCount,bars,now}){
 const r=receipt;
 if(!['FORECAST','FOLLOWER'].includes(source)||!validId(r?.id)||
  !validSide(r.direction)||!positive(r.reference)||!Number.isSafeInteger(r.sentAt)||
  r.sentAt>now||!Number.isSafeInteger(now)||typeof r.symbol!=='string'||
  !/^[A-Z0-9]{2,30}$/.test(r.symbol))return {state:'UNKNOWN'};
 const first=Math.ceil((r.sentAt+1)/MIN)*MIN;
 if(now>first+30*MIN+FRESH)return {state:'EXPIRED'};
 const byTime=new Map(),duplicates=new Set();
 for(const b of Array.isArray(bars)?bars:[]){
  if(!Number.isSafeInteger(b?.time)||b.time%MIN||b.time<first||
   b.closeTime!==b.time+MIN||b.closeTime>now-1000)continue;
  if(byTime.has(b.time)){duplicates.add(b.time);continue;}
  byTime.set(b.time,b);
 }
 const prefix=[0],side=r.direction==='LONG'?1:-1;
 let decision=evaluateIndependentPath(source,prefix,{leaderCount});
 if(decision.state==='UNKNOWN')return decision;
 for(const delay of [5,10,15]){
  if(decision.state!=='WATCH'||first+delay*MIN>now-1000)break;
  // Each earlier minute must be present, closed, and valid; never bridge gaps.
  for(let i=0;i<delay;i++){
   const t=first+i*MIN,b=byTime.get(t);
   if(duplicates.has(t)||!b||![b.open,b.high,b.low,b.close].every(positive)||
    b.high<Math.max(b.open,b.low,b.close)||b.low>Math.min(b.open,b.close))
    return {state:'MISSING'};
  }
  const b=byTime.get(first+(delay-1)*MIN);
  prefix.push(Math.round(side*(b.close/r.reference-1)*1000000)/100);
  decision=evaluateIndependentPath(source,prefix,{leaderCount});
 }
 if(decision.state!=='CANDIDATE')return decision;
 const at=first+decision.minute*MIN;
 return {state:'CANDIDATE',proposal:{id:source+'|'+r.id,source,symbol:r.symbol,
  direction:r.direction,at,delay:decision.minute},fresh:now-at<=FRESH};
}
export function liveMasterReport({radarProposals=[],observations=[],history={},now}={}){
 const counts={};
 const proposals=[...radarProposals];
 for(const x of observations){
  const key=x.source+'_'+x.state;
  counts[key]=(counts[key]??0)+1;
  if(x.proposal&&x.proposal.at<=now&&now-x.proposal.at<=WINDOW)proposals.push(x.proposal);
 }
 const routed=selectUnifiedDecisions(proposals.filter(p=>p.at<=now&&now-p.at<=WINDOW));
 const byId=new Map(proposals.map(p=>[p.id,p]));
 const fresh=routed.accepted.filter(p=>now-p.at<=FRESH).map(p=>({
  symbol:p.symbol,direction:p.direction,source:p.source,sources:p.sources,
  at:p.at,delay:byId.get(p.id)?.delay??null
 }));
 return {mode:'MEGA_BRAIN_LIVE_TIMER_SHADOW',status:'OBSERVATION_ONLY',history,
  completeHistory:['RADAR','FORECAST','FOLLOWER'].every(s=>history[s]===true),
  counts,proposals:proposals.length,routingCounts:routed.counts,
  freshCandidates:fresh,minuteStructure:summarizeMinuteStructure(observations,now),readyForPromotion:false,phoneNotices:0,ordersSent:0,
  note:'Actual minute-cycle replay from validated published receipts and closed bars. Rolling 15m proposal window; not a durable decision ledger. Missing history stays unknown. Fresh candidates are not confirmed entries; no live channel switch.'};
}
