// Existing common decisions + existing SMART plan. Forward-only paired
// timer and sizing research. No independent wallet, fills, alerts or orders.
import {dynamicEntryPlan} from './dynamic-entry-plan.mjs';
import {evaluateExitPath} from './scenario-timing-exit.mjs';
import {memoryGroup} from '../memory-universe.mjs';
const M=60000,DAY=1440*M,H=30,POLICY='canonical-timing-v1',DELAYS=[0,5,10,15],CAP=250;
const pos=x=>Number.isFinite(x)&&x>0;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.l,b.c)&&b.l<=Math.min(b.o,b.h,b.c);
const inc=(o,k)=>o[k]=(o[k]??0)+1;
const blank=()=>({expected:0,missing:0,skipped:0,n:0,net:0,stress:0,baseline:0,paired:0,better:0,worse:0,days:[]});
export function researchRiskPlan(d,entry,stop,target,cost,capital=CAP){
 if(![1,-1].includes(d)||![entry,stop,target,capital].every(pos)||!Number.isFinite(cost)||cost<0||d*(entry-stop)<=0||d*(target-entry)<=0)return null;
 const riskBps=10000*d*(1-stop/entry)+cost,rewardBps=10000*d*(target/entry-1)-cost;
 const budget=capital*.005,notional=Math.min(capital/(1+cost/10000),budget*10000/riskBps);
 return {notional,budget,plannedRisk:notional*riskBps/10000,rewardBps,riskBps,netRR:rewardBps/riskBps,leverage:1,modelOnly:true};
}
// Structured refusal reasons; the existing entry eligibility remains unchanged.
export function explainTiming(p,row,slot,now){
 const fail=(reason,detail=null)=>({seed:null,reason,detail});
 if(!p||p.state!=='WAIT_ENTRY_CHECK')return fail('CANDIDATE_STATE');
 if(!Number.isSafeInteger(p.entryAt)||p.entryAt%M||p.entryAt<=now||p.firstSeenAt!==now)return fail('CANDIDATE_TIME');
 if(!row||row.symbol!==p.symbol||!Number.isSafeInteger(row.at)||row.at<slot||row.at>now)return fail('MARKET_SNAPSHOT_UNAVAILABLE');
 if(row.sessionPreference!=='IN_MODEL_SESSION')return fail('OUTSIDE_MODEL_SESSION');
 const group=memoryGroup(p.symbol),d=p.direction==='LONG'?1:p.direction==='SHORT'?-1:0,spread=row.book?.spreadBps;
 if(!group||!d)return fail('INVALID_GROUP_OR_SIDE');
 if(!Number.isFinite(spread)||spread<0||spread>20)return fail('SPREAD_OR_BOOK');
 if(p.commonState==='NOT_READY')return fail('COMMON_DECISION_REJECTED');
 const q=p.scenarioLinked?row.lifecycle?.scenario:dynamicEntryPlan(row,now);
 if(!q)return fail('PLAN_UNAVAILABLE');
 if(p.scenarioLinked&&(q.state!=='WAIT_ENTRY'||q.first!==p.entryAt))return fail('SMART_PLAN_TIME_OR_STATE',q.state??null);
 if(!p.scenarioLinked&&!['WAIT_TRIGGER','TRIGGER_OBSERVED'].includes(q.state))return fail('DYNAMIC_PLAN_NOT_READY',q.reason??q.state??null);
 if(q.direction!==p.direction)return fail('PLAN_DIRECTION_MISMATCH',q.direction??null);
 const level=q.entry,stop=q.stop,target=q.take2,take1=q.take1,cost=26+spread;
 if(![level,stop,target,take1].every(pos)||d*(level-stop)<=0||d*(take1-level)<=0||d*(target-take1)<=0)return fail('PLAN_LEVELS_INVALID');
 const plan=researchRiskPlan(d,level,stop,target,cost);
 return {seed:{id:p.id,symbol:p.symbol,key:group+'/'+p.direction,source:p.scenarioLinked?'SMART_LINKED':'COMMON',d,first:p.entryAt,observedAt:now,level,stop,target,take1,cost,plan,checkFrom:slot},reason:null,detail:null};
}
export function freezeTiming(p,row,slot,now){return explainTiming(p,row,slot,now).seed;}
export function compareCanonicalTiming(p,pre,bars){
 if(!p||![1,-1].includes(p.d)||!Number.isFinite(p.cost)||!Array.isArray(bars)||bars.length!==H||!bars.every((b,i)=>valid(b,p.first+i*M))||!Array.isArray(pre)||pre.length!==(p.first-p.checkFrom)/M||!pre.every((b,i)=>valid(b,p.checkFrom+i*M)))return null;
 const d=p.d;
 const stopHit=b=>d*((d===1?b.l:b.h)-p.stop)<=0;
 const firstHit=b=>d*((d===1?b.h:b.l)-p.take1)>=0;
 const before=b=>stopHit(b)||firstHit(b)||d*(b.c-p.level)<0;
 const skip=reason=>({skipped:true,reason});
 const invalid=pre.some(before);
 const run=delay=>{
  if(invalid||bars.slice(0,delay).some(b=>stopHit(b)||firstHit(b)))return skip('INVALIDATED_BEFORE_ENTRY');
  const entry=bars[delay].o;
  if(d*(entry-p.level)<0||d*(p.take1-entry)<=0)return skip('ENTRY_OUTSIDE_PLAN');
  const risk=researchRiskPlan(d,entry,p.stop,p.target,p.cost);
  if(!risk)return skip('RISK_INVALID');
  const v=evaluateExitPath(p,bars,delay);
  if(v?.status==='SKIPPED')return skip('BRACKET_INVALID');
  if(v?.status!=='MEASURED')return null;
  const netBps=v.netBps+26-p.cost;
  return {...v,netBps,stressBps:netBps-10,plannedRisk:risk.plannedRisk,notional:risk.notional,netRR:risk.netRR,estimatedUsd:risk.notional*netBps/10000,funding:'UNKNOWN'};
 };
 const result=Object.fromEntries(DELAYS.map(n=>['DELAY_'+n,run(n)]));
 let retest=skip('NO_RETEST');
 if(!invalid)for(let i=0;i<5;i++){
  const b=bars[i];if(stopHit(b)||firstHit(b))break;
  if(d*((d===1?b.l:b.h)-p.level)<=0&&d*(b.c-p.level)>=0){retest=run(i+2);break;}
 }
 result.RETEST_5=retest;
 return result;
}
const path=(map,t,n)=>{if(!Number.isSafeInteger(n)||n<0||n>40)return null;const a=Array.from({length:n},(_,i)=>map.get(t+i*M));return a.every((b,i)=>valid(b,t+i*M))?a:null;};
const phase=(s,t)=>t<s.since+7*DAY?'TRAIN':t<s.since+14*DAY?'HOLDOUT':'FORWARD';
export function stepCanonicalTiming(prior,lifecycle,rows,slot,now){
 if(prior?.policy===POLICY&&prior.slot>=slot)return prior;
 const s=prior?.policy===POLICY?structuredClone(prior):{policy:POLICY,since:slot,slot:slot-M,pending:[],cohorts:{},recent:[],reasons:{},seen:[],cycles:0,missingCycles:0};
 s.cycles++;s.missingCycles+=Math.max(0,(slot-s.slot)/M-1);s.slot=slot;
 const by=new Map();for(const r of rows??[])by.set(r.symbol,by.has(r.symbol)?null:r);
 const pending=[];
 for(const p of s.pending){
  if(slot<p.first+H*M){pending.push(p);continue;}
  const map=new Map();for(const b of by.get(p.symbol)?.closedBars??[])map.set(b.t,map.has(b.t)?null:b);
  const bars=path(map,p.first,H),pre=path(map,p.checkFrom,(p.first-p.checkFrom)/M);
  if((!bars||!pre)&&slot<p.first+(H+3)*M){pending.push(p);continue;}
  const result=compareCanonicalTiming(p,pre,bars),base=result?.DELAY_0;
  const key=p.phase+'/'+p.key+'/'+p.source,g=s.cohorts[key]??={};
  for(const arm of ['DELAY_0','DELAY_5','DELAY_10','DELAY_15','RETEST_5']){
   const z=g[arm]??=blank(),v=result?.[arm];z.expected++;
   if(!v){z.missing++;continue;}
   if(v.skipped)z.skipped++;else{z.n++;z.net+=v.netBps;z.stress+=v.stressBps;const day=Math.floor(p.first/DAY);if(!z.days.includes(day))z.days.push(day);}
   if(base){const a=v.skipped?0:v.netBps,b=base.skipped?0:base.netBps;z.paired++;z.baseline+=b;z.better+=Number(a>b+1e-8);z.worse+=Number(a<b-1e-8);}
  }
  s.recent.push({id:p.id,symbol:p.symbol,key,first:p.first,result});if(s.recent.length>12)s.recent.shift();
 }
 s.pending=pending;
 s.planRejections??=[];s.planRejectionCounts??={};
 for(const p of Object.values(lifecycle?.records??{})){
  if(p.firstSeenAt!==now||s.seen.includes(p.id))continue;
  s.seen.push(p.id);
  if(s.pending.length>=96){inc(s.reasons,'CAPACITY');continue;}
  const audit=explainTiming(p,by.get(p.symbol),slot,now),q=audit.seed;
  if(!q){inc(s.reasons,'NO_MATCHED_FRESH_PLAN');inc(s.planRejectionCounts,audit.reason);s.planRejections.push({id:p.id,symbol:p.symbol,direction:p.direction,entryAt:p.entryAt,at:now,reason:audit.reason,detail:audit.detail,sources:p.sources??[],commonState:p.commonState??null});if(s.planRejections.length>40)s.planRejections.shift();continue;}
  if(phase(s,q.first)!==phase(s,q.first+H*M)){inc(s.reasons,'PHASE_BOUNDARY');continue;}
  s.pending.push({...q,phase:phase(s,q.first)});
 }
 s.seen=s.seen.slice(-512);
 return s;
}
export function canonicalTimingView(s){
 if(s?.policy!==POLICY)return null;
 const cohorts=Object.entries(s.cohorts).map(([key,g])=>({key,arms:Object.entries(g).map(([arm,z])=>({arm,...z,meanNetBps:z.n?z.net/z.n:null,meanStressBps:z.n?z.stress/z.n:null,coverage:z.expected?(z.expected-z.missing)/z.expected:0,meanPairedLiftBps:z.paired?(z.net-z.baseline)/z.paired:null}))}));
 return {policy:POLICY,since:s.since,slot:s.slot,phase:phase(s,s.slot),pending:s.pending.length,cycles:s.cycles,missingCycles:s.missingCycles,reasons:s.reasons,planRejectionCounts:s.planRejectionCounts??{},planRejections:s.planRejections??[],cohorts,recent:s.recent,notTrade:true,ordersSent:0,automaticPromotion:false,notes:'New common IDs only; frozen existing SMART levels or aligned dynamic plan; group/side/source and chronological phase separated. Same 30m calendar end, delay 0/5/10/15 and 5m retest with next-future-minute entry; costs 26bps plus observed spread, +10bps stress, funding unknown. $250 sizing reference only, no capital ledger or executed fills.'};
}
