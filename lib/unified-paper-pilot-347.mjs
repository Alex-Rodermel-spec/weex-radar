// Explicitly owner-authorized exploratory PAPER trial. Reuse the canonical
// frozen plans and existing execution kernel, never access a trading account.
// The prior #341/ALL SIGNALS experiments are immutable controls.
import {createUnifiedPaper,stepUnifiedPaper} from './mega-unified-paper.mjs';
import {researchRiskPlan} from './canonical-timing.mjs';
import {MEMORY_SYMBOLS,memoryGroup} from '../memory-universe.mjs';
const M=60000,H=30,DAY=1440*M,CAP=250;
export const PILOT='weex-unified-paper-347-v1';
const LOCK='mega-unified-paper-347/v1/started.json';
const ARMS=Object.freeze(Object.fromEntries(['CRYPTO','METALS','FX','EQUITY'].flatMap(g=>['LONG','SHORT'].flatMap(d=>['COMMON','SMART_LINKED'].map(src=>[g+'/'+d+'/'+src,'DELAY_0'])))));
const int=Number.isSafeInteger;
const failed=(slot,reason)=>({pilot:PILOT,state:'CHECKPOINT_LOST',slot,reason,initial:CAP,ordersSent:0,notTrade:true});
const audit=(s,p,reason,at)=>{s.reasons[reason]=(s.reasons[reason]??0)+1;s.audit.push({id:p.id,symbol:p.symbol,direction:p.d===1?'LONG':'SHORT',at,state:'REJECTED',reason});s.audit=s.audit.slice(-80);};
export function createUnifiedPilot(slot){
 if(!int(slot)||slot%M)return null;
 return {...createUnifiedPaper(slot,ARMS,{maxConcurrent:1}),pilot:PILOT,endAt:slot+3*DAY,audit:[],offered:0,admitted:0,diagnosticMissing:0};
}
export function stepUnifiedPilot(prior,timing,lifecycle,rows,slot,now){
 if(prior?.pilot!==PILOT||prior.policy!=='weex-unified-paper-v1'||prior.state!=='MODEL_RUNNING'||!int(slot)||slot%M||slot<=prior.slot||!int(now)||now<slot||now>=slot+M)return prior;
 const s=structuredClone(prior),seeds=[];
 if(timing?.slot!==slot||lifecycle?.slot!==slot||lifecycle.observedAt!==now)s.diagnosticMissing++;
 else if(slot<s.endAt&&!s.halt){
  for(const p of timing.pending??[]){
   if(p.observedAt!==now||p.checkFrom!==slot||!MEMORY_SYMBOLS.includes(p.symbol))continue;
   s.offered++;
   const r=lifecycle.records?.[p.id],d=p.d===1?'LONG':'SHORT';
   // A standalone SMART plan is a research arm, not a confirmed common alert.
   // Do not require all modules to agree, but never override a known conflict.
   if(!r||r.firstSeenAt!==now||r.state!=='WAIT_ENTRY_CHECK'||r.commonState==='NOT_READY'||r.direction!==d||r.symbol!==p.symbol||r.entryAt!==p.first||p.key!==memoryGroup(p.symbol)+'/'+d){audit(s,p,'CANONICAL_LINK_INVALID',slot);continue;}
   if(p.first+H*M>s.endAt){audit(s,p,'TRIAL_END',slot);continue;}
   const plan=researchRiskPlan(p.d,p.level,p.stop,p.target,p.cost);
   if(!plan||plan.rewardBps<=0){audit(s,p,'TARGET_BELOW_COST',slot);continue;}
   seeds.push({...p,plan,sources:r.sources??[],commonState:r.commonState});
   s.admitted++;
  }
 }
 if(slot>=s.endAt)s.pending=[];
 // Existing kernel models a scheduled open only after its candle is available,
 // and retains capital reservations until a verified modeled exit.
 const next=stepUnifiedPaper(s,seeds,rows,slot,now);
 if(slot>=next.endAt&&next.state==='MODEL_RUNNING'){
  if(!next.positions.length){next.state='FINISHED';next.pending=[];}
  else if(slot>=next.endAt+3*M){next.state='INCOMPLETE';next.halt??='TRIAL_EXIT_UNRESOLVED';}
 }
 return next;
}
export async function runUnifiedPilot(prior,timing,lifecycle,rows,slot,now,{read,write}){
 if(prior?.pilot===PILOT)return stepUnifiedPilot(prior,timing,lifecycle,rows,slot,now);
 if(!int(slot)||slot%M||!int(now)||now<slot||now>=slot+M||timing?.slot!==slot||lifecycle?.slot!==slot)return null;
 try{
  const existing=await read(LOCK,{access:'private'});
  if(existing?.stream)return failed(slot,'EXISTING_START_WITHOUT_CHECKPOINT');
  const s=createUnifiedPilot(slot);
  await write(LOCK,JSON.stringify({pilot:PILOT,startAt:s.startAt,endAt:s.endAt,capital:CAP,arms:ARMS,maxConcurrent:1}),{access:'private',allowOverwrite:false,addRandomSuffix:false,contentType:'application/json'});
  return stepUnifiedPilot(s,timing,lifecycle,rows,slot,now);
 }catch{return failed(slot,'START_LOCK_UNAVAILABLE');}
}
export function unifiedPilotView(s){
 if(s?.pilot!==PILOT)return null;
 const h=s.history??[],positions=s.positions??[],pending=s.pending??[],net=h.reduce((a,x)=>a+x.netBeforeFunding,0),stress=h.reduce((a,x)=>a+x.stressBeforeFunding,0);
 return {policy:PILOT,state:s.state,reason:s.reason??null,initial:CAP,startAt:s.startAt,endAt:s.endAt,slot:s.slot,balanceBeforeFunding:s.balance??null,equityBeforeFunding:s.equity??null,maxDrawdownBeforeFunding:s.maxDrawdown??null,trades:h.length,wins:h.filter(x=>x.netBeforeFunding>0).length,losses:h.filter(x=>x.netBeforeFunding<0).length,netBeforeFunding:s.balance==null?null:net,stressBeforeFunding:s.balance==null?null:stress,positions,pending,history:h,reasons:s.reasons??{},audit:s.audit??[],offered:s.offered,admitted:s.admitted,cycles:s.cycles,missingCycles:s.missingCycles,diagnosticMissing:s.diagnosticMissing,halt:s.halt??null,leverage:1,maxConcurrent:1,riskPerPosition:0.005,ordersSent:0,notTrade:true,automaticPromotion:false,fundingVerified:false,scope:'72h exploratory paper, all 31 markets scanned; frozen DELAY_0 baseline with positive target after estimated costs, no conflicting common decision; 1 position, X1, 0.5% planned risk, 4% daily realized loss and 10% drawdown halt, 30m bracket horizon; no profit evidence. SMART standalone and COMMON tracked separately. Model fills from closed minute candles, before funding.'};
}
