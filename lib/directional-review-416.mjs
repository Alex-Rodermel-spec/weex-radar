// Direction-specific forward review of existing virtual arms. No new
// portfolios, requests, trade routes or owner promotion. The arms still
// share LONG/SHORT capital inside each original research portfolio.
import {MEMORY_SYMBOLS} from '../memory-universe.mjs';
const M=60000,DAY=1440*M,BASE='BASE_30',SIDES=['LONG','SHORT'];
export const DIRECTION416='directional-shadow-review-416-v1';
const flags={notTrade:true,ordersSent:0,automaticPromotion:false,changesPortfolio:false,isolatedSidePortfolio:false,fundingVerified:false,actualFillsVerified:false};
const validSide=d=>SIDES.includes(d),scopes=(symbol,d)=>[d,symbol+'/'+d];
const allScopes=()=>[...SIDES,...MEMORY_SYMBOLS.flatMap(symbol=>SIDES.map(d=>symbol+'/'+d))];
const blank=()=>({n:0,wins:0,net:0,stress:0,gains:0,losses:0,days:[]});
const finite=Number.isFinite;
export function beginDirectional416(s,slot){
 const old=s.direction416,ids=Object.keys(s.arms).sort();
 if(old?.policy===DIRECTION416&&old.phaseStart===s.phaseStart&&Array.isArray(old.ids)&&old.ids.join('|')===ids.join('|'))return old;
 const adjacent=old?.policy===DIRECTION416&&old.completedTo===s.phaseStart-M&&Array.isArray(old.ids)&&old.ids.join('|')===ids.join('|');
 return s.direction416={policy:DIRECTION416,phase:s.phase,phaseStart:s.phaseStart,from:slot,partialStart:slot!==s.phaseStart,ids,opportunities:{},metrics:Object.fromEntries(ids.map(k=>[k,{}])),reviews:adjacent?old.reviews:{},previous:adjacent?old.last??null:null,completedTo:null};
}
export function directionalSeeds416(q,seeds){
 for(const p of seeds){const d=p.d===1?'LONG':p.d===-1?'SHORT':null;if(!validSide(d)||!MEMORY_SYMBOLS.includes(p.symbol))continue;for(const k of scopes(p.symbol,d))q.opportunities[k]=(q.opportunities[k]??0)+1;}
}
export function directionalTrades416(q,id,history){
 if(!q.metrics[id])return;
 for(const t of history){
  // A fill of an older pending signal is not part of the new review window.
  if(!MEMORY_SYMBOLS.includes(t.symbol)||!validSide(t.direction)||!Number.isSafeInteger(t.observedAt)||t.observedAt<q.from||!Number.isSafeInteger(t.entryAt)||t.entryAt<q.from||!Number.isSafeInteger(t.exitAt)||t.exitAt<t.entryAt||![t.netBeforeFunding,t.stressBeforeFunding].every(finite))continue;
  for(const k of scopes(t.symbol,t.direction)){
   const a=q.metrics[id][k]??=blank(),net=t.netBeforeFunding;
   a.n++;a.wins+=Number(net>0);a.net+=net;a.stress+=t.stressBeforeFunding;a.gains+=Math.max(0,net);a.losses+=Math.max(0,-net);
   const day=Math.floor(t.exitAt/DAY);if(!a.days.includes(day))a.days.push(day);
  }
 }
}
const metric=(q,id,k)=>{const a=q.metrics[id]?.[k]??blank();return {n:a.n,wins:a.wins,net:a.net,stress:a.stress,pf:a.losses>0?a.gains/a.losses:null,days:a.days.length,opportunities:q.opportunities[k]??0};};
function validArm(s,id){const a=s.arms[id]?.ledger;return a?.state==='MODEL_RUNNING'&&!a.halt&&!a.positions.length&&!a.pending.length&&a.maxDrawdown<=12.5&&a.missingCycles/Math.max(1,a.cycles+a.missingCycles)<=.05;}
function comparators(s,id){
 const out=[BASE];
 if(['execution-management-397-v1','execution-structure-399-v1'].includes(s.policy)&&id!=='HOLD_BRACKET_120')out.push('HOLD_BRACKET_120');
 if(s.policy==='execution-quality-414-v1'&&id==='CONFIRMED_ROOM_COST_H30')out.push('ROOM_COST_DIRECT_H30');
 if(s.policy==='execution-quality-414-v1'&&id==='ROOM_COST_RETEST_MANAGED_H120')out.push('ROOM_COST_RETEST_H30');
 return out;
}
function qualifies(s,q,id,k,min){
 const a=metric(q,id,k);
 if(!validArm(s,id)||a.n<min||a.days<3||a.n>a.opportunities||a.net<=0||a.stress<=0||!finite(a.pf)||a.pf<1.25)return false;
 return comparators(s,id).every(base=>{
  const b=metric(q,base,k);
  return validArm(s,base)&&b.n>=min&&b.days>=3&&b.n<=b.opportunities&&a.net>b.net&&a.stress>b.stress;
 });
}
const evidence=(q,id,k,slot)=>({from:q.from,to:slot,arm:metric(q,id,k),base:metric(q,BASE,k)});
export function finishDirectional416(s,slot){
 const q=s.direction416;if(q?.policy!==DIRECTION416||q.completedTo!==null)return;
 const complete=!q.partialStart&&q.phaseStart===s.phaseStart&&s.phaseMissing/Math.max(1,s.phaseCycles)<=.05;
 const next={};
 for(const k of allScopes()){
  const prev=q.reviews[k],adjacent=prev?.to===q.phaseStart-M;
  if(adjacent&&prev.state==='HOLDOUT_PENDING'){
   const passed=complete&&q.ids.includes(prev.id)&&qualifies(s,q,prev.id,k,20);
   next[k]={state:passed?'REQUIRES_ISOLATED_PORTFOLIO':'HOLDOUT_REJECTED',id:prev.id,to:slot,train:prev.train,holdout:evidence(q,prev.id,k,slot)};
  }else if(adjacent&&prev.state==='REQUIRES_ISOLATED_PORTFOLIO'){
   const passed=complete&&qualifies(s,q,prev.id,k,20);
   next[k]={state:passed?'MONITOR_PASSED_REVIEW_ONLY':'ROLLED_BACK',id:prev.id,to:slot,train:prev.train,holdout:prev.holdout,monitor:evidence(q,prev.id,k,slot)};
  }else if(adjacent&&prev.state==='ROLLED_BACK_EARLY'){
   next[k]={state:'ROLLED_BACK',id:prev.id,to:slot,reason:prev.reason};
  }else if(complete&&q.phase==='TRAIN'){
   const best=q.ids.filter(id=>id!==BASE&&qualifies(s,q,id,k,30)).sort((a,b)=>metric(q,b,k).stress-metric(q,a,k).stress||a.localeCompare(b))[0];
   next[k]=best?{state:'HOLDOUT_PENDING',id:best,to:slot,train:evidence(q,best,k,slot)}:{state:'NO_QUALIFIED_TRAIN',to:slot};
  }else next[k]={state:q.partialStart?'PARTIAL_WINDOW_OBSERVATION':'NOT_TRAIN_OR_INCOMPLETE',to:slot};
 }
 q.reviews=next;q.completedTo=slot;q.last={from:q.from,to:slot,phase:q.phase,complete,counts:Object.values(next).reduce((a,r)=>(a[r.state]=(a[r.state]??0)+1,a),{})};
}
// Early review-only rollback in a monitor window; never accesses owner gate.
export function monitorDirectional416(s,slot){
 const q=s.direction416;if(q?.policy!==DIRECTION416)return;
 for(const [k,r] of Object.entries(q.reviews)){
  if(r.state!=='REQUIRES_ISOLATED_PORTFOLIO'||r.to!==q.phaseStart-M)continue;
  const a=metric(q,r.id,k),b=metric(q,BASE,k),l=s.arms[r.id]?.ledger,base=s.arms[BASE]?.ledger;
  if(l?.state!=='MODEL_RUNNING'||base?.state!=='MODEL_RUNNING'||l.halt||base.halt||l.maxDrawdown>=12.5||a.net<=-2.5||a.n>=20&&a.stress-b.stress<=-2.5||s.phaseCycles>=60&&s.phaseMissing/s.phaseCycles>.05)q.reviews[k]={...r,state:'ROLLED_BACK_EARLY',reason:'DIRECTIONAL_MONITOR_OR_SOURCE'};
 }
}
export function directionalView416(s){
 const q=s?.direction416;if(q?.policy!==DIRECTION416)return null;
 return {...flags,policy:DIRECTION416,state:q.partialStart?'OBSERVATION_ONLY':'COLLECTING',phase:q.phase,from:q.from,phaseStart:q.phaseStart,partialStart:q.partialStart,thresholds:{train:30,holdout:20,monitor:20,days:3,profitFactor:1.25},byDirection:Object.fromEntries(SIDES.map(k=>[k,Object.fromEntries(q.ids.map(id=>[id,metric(q,id,k)]))])),byInstrumentDirection:Object.fromEntries(allScopes().filter(k=>k.includes('/')&&q.opportunities[k]).map(k=>[k,Object.fromEntries(q.ids.filter(id=>q.metrics[id][k]).map(id=>[id,metric(q,id,k)]))])),reviews:q.reviews,last:q.last??q.previous??null,notes:'New forward observations only. Existing shared-capital research arms; not independent LONG/SHORT portfolios. Nominations can never change owner policy or paper allocation. Each instrument/direction must have its own evidence; no aggregate transfer.'};
}
// Model sees current TRAIN aggregates only. Do not expose a scope's pending
// holdout/monitor even when the global research phase happens to be TRAIN.
export function directionalTrain416(s,slot){
 const q=s?.direction416;if(s?.phase!=='TRAIN'||s.slot!==slot||q?.policy!==DIRECTION416||q.phase!=='TRAIN'||q.phaseStart!==s.phaseStart)return [];
 const rows=[];
 for(const k of SIDES){
  if(Object.entries(q.reviews).some(([scope,r])=>(scope===k||scope.endsWith('/'+k))&&['HOLDOUT_PENDING','REQUIRES_ISOLATED_PORTFOLIO','ROLLED_BACK_EARLY'].includes(r.state)))continue;
  for(const id of q.ids){const a=metric(q,id,k);if(a.n>0)rows.push([k,id,a.n,a.opportunities,Math.round(a.net*100)/100,Math.round(a.stress*100)/100,a.days]);}
 }
 return rows;
}
