// Isolated offline A/A and A/B/C/D experiment using *the existing paper420
// kernel*. No order API, no Blob writes, no automatic policy switch.
import {createHash} from 'node:crypto';
import {create420,step420} from './paper-epoch-420.mjs';
import {BASE_POLICY426,POLICIES426,policy426} from './managed-policy-426.mjs';
const M=60000,flags={notTrade:true,ordersSent:0,automaticPromotion:false,changesPortfolio:false};
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const arms=Object.freeze({A:BASE_POLICY426,B:'managed-426-b-no-structure',C:'managed-426-c-entry-reclaim',D:'managed-426-d-joint'});
export function validateFrames426(frames){
 if(!Array.isArray(frames)||!frames.length)return false;
 return frames.every((f,i)=>Number.isSafeInteger(f.slot)&&f.slot%M===0&&(!i||f.slot===frames[i-1].slot+M)&&Number.isSafeInteger(f.now)&&f.now>=f.slot&&f.now<f.slot+M&&Array.isArray(f.rows)&&
  new Set(f.rows.map(r=>r.symbol)).size===f.rows.length&&f.rows.every(r=>(r.closedBars??[]).every(b=>Number.isSafeInteger(b.t)&&b.t<f.slot))&&
  (!f.timing||f.timing.slot===f.slot)&&(!f.lifecycle||f.lifecycle.slot===f.slot&&f.lifecycle.observedAt===f.now));
}
function metrics(s,opportunities){
 const a=s.active,net=a.history.reduce((n,h)=>n+h.netBeforeFunding,0),cost=a.history.reduce((n,h)=>n+h.notional*h.costBps/10000,0);
 return {trades:a.history.length,opportunities,opportunityScope:'PLANNED_SEEDS_ONLY',net,modeledCost:cost,stress1_5:net-.5*cost,netPerOpportunity:opportunities?net/opportunities:null,balance:a.balance,equity:a.equity,drawdown:a.maxDrawdown,open:a.positions.length,pending:a.pending.length,halt:a.halt,state:a.state,fundingVerified:false,
  profitFactor:a.history.some(h=>h.netBeforeFunding<0)?a.history.reduce((n,h)=>n+Math.max(0,h.netBeforeFunding),0)/a.history.reduce((n,h)=>n+Math.max(0,-h.netBeforeFunding),0):null};
}
export function replayManaged426(frames,id=BASE_POLICY426){
 if(!policy426(id)||!validateFrames426(frames))return {...flags,state:'INVALID_OR_GAPPED_FRAMES'};
 const ids=new Set(),events=[];let s=create420(frames[0].slot,{sha256:hash(['RESEARCH_ONLY',frames[0].slot,frames.at(-1).slot])});
 for(const f of frames){
  for(const p of f.timing?.pending??[])if(p.observedAt===f.now)ids.add(p.id);
  s=step420(s,f.timing,f.lifecycle,f.rows,f.slot,f.now,true,(stage,decision,p,reason,detail)=>events.push({stage,decision,id:p.id,slot:f.slot,reason,detail}),id);
 }
 return {...flags,state:'REPLAYED',policyId:id,metrics:metrics(s,ids.size),digest:hash({ledger:s.active,events}),history:s.active.history,events,ledger:s.active};
}
export function compareManaged426(frames){
 if(!validateFrames426(frames))return {...flags,state:'INVALID_OR_GAPPED_FRAMES'};
 const a=replayManaged426(frames),a2=replayManaged426(frames),aa=a.digest===a2.digest;
 if(!aa)return {...flags,state:'AA_MISMATCH',aa:false};
 const result=Object.fromEntries(Object.entries(arms).map(([k,id])=>[k,k==='A'?a:replayManaged426(frames,id)]));
 return {...flags,state:'RESEARCH_ONLY',aa:true,deltaAA:a.metrics.net-a2.metrics.net,
  manifestHash:hash({policy:POLICIES426,framesSha:hash(frames),first:frames[0].slot,last:frames.at(-1).slot,arms}),arms:result,independentValidation:false,profitProven:false};
}
// Qualification is intentionally separate from research. The current #426
// code cannot establish independent OOS blocks merely by counting fills.
// This function reports which evidence must exist; it NEVER promotes.
export function qualification426(e){
 const failures=[];
 if(e?.independentValidation!==true||!Number.isSafeInteger(e.independentOOS)||e.independentOOS<200)failures.push('INSUFFICIENT_INDEPENDENT_OOS');
 if(!Array.isArray(e?.windows)||e.windows.length!==5||e.windows.filter(w=>Number.isFinite(w.net)&&w.net>0).length<4)failures.push('FOUR_OF_FIVE_WINDOWS');
 if(!Number.isFinite(e?.net)||e.net<=0||!Number.isFinite(e?.baselineNet)||e.net<=e.baselineNet)failures.push('NO_NET_ADVANTAGE');
 if(!Number.isFinite(e?.stress1_5)||e.stress1_5<=0)failures.push('STRESS_NEGATIVE');
 if(!Number.isFinite(e?.drawdown)||!Number.isFinite(e?.baselineDrawdown)||e.drawdown>e.baselineDrawdown)failures.push('DRAWDOWN');
 if(e?.holdoutExposed!==false||e?.aa!==true||e?.actualFillsVerified!==true||e?.fundingVerified!==true||e?.actualCostsVerified!==true)failures.push('EVIDENCE_UNVERIFIED');
 return {...flags,state:failures.length?'REJECTED':'REQUIRES_OWNER_APPROVAL',failures,promotion:false};
}
