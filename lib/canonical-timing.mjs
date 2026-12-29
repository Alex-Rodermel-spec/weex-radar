import {emit426} from './opportunity-ledger-426.mjs';
import {origin426} from './opportunity-provenance-426.mjs';
import {begin406,freeze406,advance406,view406} from './direction-entry-406.mjs';
import {begin405,freeze405,settle405,view405} from './canonical-economics-405.mjs';
import {begin404,observe404,freeze404,settle404,view404} from './volume-regime-404.mjs';
// Existing common decisions + existing SMART plan. Forward-only paired
// timer and sizing research. No independent wallet, fills, alerts or orders.
import {begin403,freeze403,trackRefusal403,settle403,observe403,audit403View} from './canonical-audit-403.mjs';
import {dynamicEntryPlan} from './dynamic-entry-plan.mjs';
import {evaluateExitPath} from './scenario-timing-exit.mjs';
import {memoryGroup} from '../memory-universe.mjs';
const M=60000,DAY=1440*M,H=30,POLICY='canonical-timing-v1',DELAYS=[0,5,10,15],CAP=250;
const pos=x=>Number.isFinite(x)&&x>0;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.l,b.c)&&b.l<=Math.min(b.o,b.h,b.c);
const inc=(o,k)=>o[k]=(o[k]??0)+1;
const blank=()=>({expected:0,missing:0,skipped:0,n:0,net:0,stress:0,baseline:0,paired:0,better:0,worse:0,days:[]});
export function researchRiskPlan(d,entry,stop,target,cost,capital=CAP,leverage=1){
 if(![1,-1].includes(d)||![1,20].includes(leverage)||![entry,stop,target,capital].every(pos)||!Number.isFinite(cost)||cost<0||d*(entry-stop)<=0||d*(target-entry)<=0)return null;
 const riskBps=10000*d*(1-stop/entry)+cost,rewardBps=10000*d*(target/entry-1)-cost;
 const budget=capital*.005,notional=Math.min(capital/(1/leverage+cost/10000),budget*10000/riskBps);
 return {notional,budget,plannedRisk:notional*riskBps/10000,rewardBps,riskBps,netRR:rewardBps/riskBps,leverage,modelOnly:true};
}
// Structured refusal reasons; the existing entry eligibility remains unchanged.
export function explainTiming(p,row,slot,now,{forceSignalDirection=false,priceOnly=false}={}){
 const fail=(reason,detail=null)=>({seed:null,reason,detail,...origin426(p)});
 if(!p||p.state!=='WAIT_ENTRY_CHECK')return fail('CANDIDATE_STATE');
 if(!Number.isSafeInteger(p.entryAt)||p.entryAt%M||p.entryAt<=now||p.firstSeenAt!==now)return fail('CANDIDATE_TIME');
 if(!row||row.symbol!==p.symbol||!Number.isSafeInteger(row.at)||row.at<slot||row.at>now)return fail('MARKET_SNAPSHOT_UNAVAILABLE');
 if(row.sessionPreference!=='IN_MODEL_SESSION')return fail('OUTSIDE_MODEL_SESSION');
 const group=memoryGroup(p.symbol),d=p.direction==='LONG'?1:p.direction==='SHORT'?-1:0,spread=row.book?.spreadBps;
 if(!group||!d)return fail('INVALID_GROUP_OR_SIDE');
 if(!Number.isFinite(spread)||spread<0||spread>20)return fail('SPREAD_OR_BOOK');
 if(p.commonState==='NOT_READY')return fail('COMMON_DECISION_REJECTED');
 const q=p.scenarioLinked?row.lifecycle?.scenario:dynamicEntryPlan(row,now,{directionOverride:forceSignalDirection?d:null,priceOnly});
 if(!q)return fail('PLAN_UNAVAILABLE');
 if(p.scenarioLinked&&(q.state!=='WAIT_ENTRY'||q.first!==p.entryAt))return fail('SMART_PLAN_TIME_OR_STATE',q.state??null);
 if(!p.scenarioLinked&&!['WAIT_TRIGGER','TRIGGER_OBSERVED'].includes(q.state))return fail('DYNAMIC_PLAN_NOT_READY',q.reason??q.state??null);
 if(q.direction!==p.direction)return fail('PLAN_DIRECTION_MISMATCH',q.direction??null);
 const level=q.entry,stop=q.stop,target=q.take2,take1=q.take1,cost=26+spread;
 if(![level,stop,target,take1].every(pos)||d*(level-stop)<=0||d*(take1-level)<=0||d*(target-take1)<=0)return fail('PLAN_LEVELS_INVALID');
 const plan=researchRiskPlan(d,level,stop,target,cost);
 return {seed:{id:p.id,...origin426(p),symbol:p.symbol,key:group+'/'+p.direction,spreadBps:spread,source:p.scenarioLinked?'SMART_LINKED':'COMMON',d,first:p.entryAt,observedAt:now,level,stop,target,take1,cost,plan,checkFrom:slot},reason:null,detail:null};
}
export function freezeTiming(p,row,slot,now){return explainTiming(p,row,slot,now).seed;}
// #398: first whole opening minute strictly AFTER the actual observation.
 // Preserve the original planned timestamp for audit. No backdated signal,
 // negative delay, mid-bar or unobserved quote.
export function earlyEntrySeed398(p){
 if(!Number.isSafeInteger(p?.observedAt)||!Number.isSafeInteger(p.first)||!Number.isSafeInteger(p.checkFrom))return null;
 const first=(Math.floor(p.observedAt/M)+1)*M;
 if(first>p.first||first<=p.observedAt||p.checkFrom!==Math.floor(p.observedAt/M)*M||p.first-first>M)return null;
 return {...p,originalPlannedEntryAt:p.first,first};
}
export function compareCanonicalTiming(p,pre,bars,{betterRetest=false}={}){
 if(!p||![1,-1].includes(p.d)||!Number.isFinite(p.cost)||!Array.isArray(bars)||bars.length!==H||!bars.every((b,i)=>valid(b,p.first+i*M))||!Array.isArray(pre)||pre.length!==(p.first-p.checkFrom)/M||!pre.every((b,i)=>valid(b,p.checkFrom+i*M)))return null;
 const d=p.d;
 const stopHit=b=>d*((d===1?b.l:b.h)-p.stop)<=0;
 const firstHit=b=>d*((d===1?b.h:b.l)-p.take1)>=0;
 const before=b=>stopHit(b)||firstHit(b)||d*(b.c-p.level)<0;
 const skip=reason=>({skipped:true,reason});
 const invalid=pre.some(before);
 const run=(delay,retest=false)=>{
  if(invalid||bars.slice(0,delay).some(b=>stopHit(b)||firstHit(b)))return skip('INVALIDATED_BEFORE_ENTRY');
  const entry=bars[delay].o;
  const better=betterRetest&&retest;
  if((better?d*(entry-p.stop)<=0:d*(entry-p.level)<0)||d*(p.take1-entry)<=0)return skip('ENTRY_OUTSIDE_PLAN');
  if(better&&(10000*d*(entry/p.level-1)<-20||d*(bars[delay-1].c-p.level)<0))return skip('RETEST_RECLAIM_GAP_OR_LOST');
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
  if(d*((d===1?b.l:b.h)-p.level)<=0&&d*(b.c-p.level)>=0){retest=run(i+2,true);break;}
 }
 result.RETEST_5=retest;
 return result;
}
const path=(map,t,n)=>{if(!Number.isSafeInteger(n)||n<0||n>40)return null;const a=Array.from({length:n},(_,i)=>map.get(t+i*M));return a.every((b,i)=>valid(b,t+i*M))?a:null;};
// Baseline execution rehearsal uses only the frozen plan and candles closed
// by this cycle. Same entry and exit rules as DELAY_0, no portfolio debits.
export function baselineExecution(p,row,slot){
 const prior=p.execution;
 if(prior&&['MODEL_CLOSED','MODEL_SKIPPED'].includes(prior.state))return prior;
 const base={id:p.id,arm:'DELAY_0',state:'WAIT_ENTRY_CHECK',checkedAt:slot,plannedEntryAt:p.first,nextCheckAt:slot+M,modelOnly:true,portfolioAllocated:false,funding:'UNKNOWN'};
 if(!Number.isSafeInteger(slot)||slot%M||!Number.isSafeInteger(p.first)||!Number.isSafeInteger(p.checkFrom)||p.checkFrom>p.first||![1,-1].includes(p.d)||![p.level,p.stop,p.take1,p.target].every(pos)||!Number.isFinite(p.cost)||p.cost<0)return {...base,state:'MODEL_DATA_GAP',reason:'INVALID_FROZEN_PLAN'};
 if(slot<=p.first)return base;
 const map=new Map();for(const b of row?.closedBars??[])map.set(b.t,map.has(b.t)?null:b);
 const pre=path(map,p.checkFrom,(p.first-p.checkFrom)/M),end=Math.min(slot,p.first+H*M),bars=path(map,p.first,(end-p.first)/M);
 if(!pre||!bars?.length)return {...base,state:'MODEL_DATA_GAP',reason:'MISSING_CLOSED_PATH',lastKnown:prior?.state==='MODEL_ACTIVE'?{entryPrice:prior.entryPrice,mark:prior.mark,markNetBps:prior.markNetBps,checkedAt:prior.checkedAt}:prior?.lastKnown??null};
 const d=p.d;
 if(pre.some(b=>d*((d===1?b.l:b.h)-p.stop)<=0||d*((d===1?b.h:b.l)-p.take1)>=0||d*(b.c-p.level)<0))return {...base,state:'MODEL_SKIPPED',reason:'INVALIDATED_BEFORE_ENTRY',nextCheckAt:null};
 const entry=bars[0].o;
 if(d*(entry-p.level)<0||d*(p.take1-entry)<=0)return {...base,state:'MODEL_SKIPPED',reason:'ENTRY_OUTSIDE_PLAN',nextCheckAt:null};
 const risk=researchRiskPlan(d,entry,p.stop,p.target,p.cost);
 if(!risk)return {...base,state:'MODEL_SKIPPED',reason:'RISK_INVALID',nextCheckAt:null};
 const v=evaluateExitPath(p,bars,0);
 if(v?.status==='SKIPPED')return {...base,state:'MODEL_SKIPPED',reason:'BRACKET_INVALID',nextCheckAt:null};
 if(!v||!['ACTIVE','MEASURED'].includes(v.status))return {...base,state:'MODEL_DATA_GAP',reason:'INVALID_EXECUTION_PATH'};
 const netBps=v.netBps+26-p.cost;
 const detail={...base,entryAt:v.entryAt,entryPrice:v.entry,stop:p.stop,target:p.target,notionalReference:risk.notional,plannedRiskReference:risk.plannedRisk,costBps:p.cost};
 if(v.status==='MEASURED')return {...detail,state:'MODEL_CLOSED',exitAt:v.exitAt,exitPrice:v.exit,netBps,estimatedUsdReference:risk.notional*netBps/10000,reason:v.reason,nextCheckAt:null};
 return {...detail,state:'MODEL_ACTIVE',mark:v.exit,markNetBps:netBps};
}
// Single journal join; does not promote a SMART model or a rehearsal to a
// funded position. Every model retains its original canonical ID.
export function canonicalExecutionView(lifecycle,timing,gate,now,pilot=null){
 if(!lifecycle||!timing||lifecycle.slot!==timing.slot||!Number.isSafeInteger(lifecycle.observedAt)||lifecycle.observedAt>now)return null;
 const by=new Map();
 for(const p of timing.recent??[])if(p.execution)by.set(p.id,p.execution);
 for(const p of timing.pending??[])by.set(p.id,p.execution??{id:p.id,arm:'DELAY_0',state:'WAIT_ENTRY_CHECK',plannedEntryAt:p.first,modelOnly:true,portfolioAllocated:false});
 const rejected=new Map((timing.planRejections??[]).map(x=>[x.id,x]));
 const paper=new Map();for(const [state,a] of [['REJECTED',pilot?.audit],['PAPER_PENDING',pilot?.pending],['PAPER_OPEN',pilot?.positions],['PAPER_CLOSED',pilot?.history]])for(const x of a??[])paper.set(x.id,{state,reason:x.reason??null,entryAt:x.entryAt??null,entryPrice:x.entryPrice??null,exitAt:x.exitAt??null,exitPrice:x.exitPrice??null,netBeforeFunding:x.netBeforeFunding??x.markNetBeforeFunding??null});
 const records=Object.values(lifecycle.records??{}).map(p=>{
  const execution=by.get(p.id)??null,rejection=rejected.get(p.id);
  const smart=p.scenarioLinked?{state:p.state,entryAt:p.entryAt,entryPrice:p.entryPrice??null,stop:p.stop??null,tp1:p.tp1??null,target:p.tp2??null,mark:p.mark??null,markNetBps:p.state==='MODEL_ACTIVE'?p.markNetBps??null:null,exitAt:p.exitAt??null,exitPrice:p.exitPrice??null,netBps:p.netBps??null,reason:p.exitReason??null}:null;
  return {id:p.id,symbol:p.symbol,direction:p.direction,sources:p.sources??[],commonState:p.commonState??null,commonReasons:p.reasons??[],plannedEntryAt:p.entryAt,smart,execution,planRejection:rejection?{reason:rejection.reason,detail:rejection.detail}:null,portfolioState:'NOT_ALLOCATED',portfolioReason:gate?.state==='NOT_STARTED'?'UNIFIED_PORTFOLIO_NOT_STARTED':'NO_FUNDED_EXECUTION_RECORD',pilotExecution:paper.get(p.id)??null,modelOnly:true};
 }).sort((a,b)=>{const rank=x=>x.execution?.state==='MODEL_ACTIVE'||x.smart?.state==='MODEL_ACTIVE'?0:x.execution?.state==='WAIT_ENTRY_CHECK'||x.smart?.state==='WAIT_ENTRY_CHECK'?1:2;return rank(a)-rank(b)||b.plannedEntryAt-a.plannedEntryAt||a.id.localeCompare(b.id);});
 const counts={smartActive:records.filter(r=>r.smart?.state==='MODEL_ACTIVE').length,rehearsalActive:records.filter(r=>r.execution?.state==='MODEL_ACTIVE').length,rehearsalClosed:records.filter(r=>r.execution?.state==='MODEL_CLOSED').length,notAllocated:records.length};
 return {policy:'canonical-execution-journal-v1',state:now-lifecycle.observedAt>=2*M?'STALE':'OBSERVED',observedAt:lifecycle.observedAt,counts,records:records.slice(0,40),portfolioState:gate?.state??'UNKNOWN',pilotState:pilot?.state??null,notTrade:true,ordersSent:0,changesPortfolio:false};
}

const phase=(s,t)=>t<s.since+7*DAY?'TRAIN':t<s.since+14*DAY?'HOLDOUT':'FORWARD';
export function stepCanonicalTiming(prior,lifecycle,rows,slot,now,previousPilot=null,options=null){
 if(prior?.policy===POLICY&&prior.slot>=slot)return prior;
 const s=prior?.policy===POLICY?structuredClone(prior):{policy:POLICY,since:slot,slot:slot-M,pending:[],cohorts:{},recent:[],reasons:{},seen:[],cycles:0,missingCycles:0};
 s.cycles++;s.missingCycles+=Math.max(0,(slot-s.slot)/M-1);s.slot=slot;
 const by=new Map();for(const r of rows??[])by.set(r.symbol,by.has(r.symbol)?null:r);
 const audit403=options?.enable403?begin403(s.audit403,slot):null;
 if(audit403)s.audit403=audit403;
 const safe403=f=>{if(audit403)try{f();}catch{audit403.errors++;}};
 const audit404=options?.enable404?begin404(s.audit404,slot):null;
 if(audit404)s.audit404=audit404;
 const safe404=f=>{if(audit404)try{f();}catch{audit404.errors++;}};
 safe404(()=>observe404(audit404,by,slot));
 const audit405=options?.enable405?begin405(s.audit405,slot):null;
 if(audit405){s.audit405=audit405;audit405.slot=slot;}
 const safe405=f=>{if(audit405)try{f();}catch{audit405.errors++;}};
 const audit406=options?.enable406?begin406(s.audit406,slot):null;
 if(audit406)s.audit406=audit406;
 const safe406=f=>{if(audit406)try{f();}catch{audit406.errors++;}};
 safe406(()=>advance406(audit406,by,slot,{compare:compareCanonicalTiming,early:earlyEntrySeed398}));
 const decisionBy=new Map((options?.decision?.decisions??[]).map(d=>[d.symbol,d]));
 const independent=s.independent??={since:slot,eligible:0,measured:0,wins:0,losses:0,flat:0,skipped:0,missing:0,netBps:0,blocked:{},recent:[]};
 const auditBy=new Map((previousPilot?.audit??[]).map(x=>[x.id,x.reason]));
 const pending=[];
 for(const p of s.pending){
  const refusal=auditBy.get(p.id);if(['POSITION_LIMIT','SAME_SYMBOL','CAPITAL_OR_RISK_LIMIT','CORRELATION_UNKNOWN','CORRELATION_CONCENTRATED'].includes(refusal))p.portfolioRefusal=refusal;
  safe403(()=>trackRefusal403(audit403,p.id,refusal));
  p.execution=baselineExecution(p,by.get(p.symbol),slot);
  if(slot<p.first+H*M){pending.push(p);continue;}
  const map=new Map();for(const b of by.get(p.symbol)?.closedBars??[])map.set(b.t,map.has(b.t)?null:b);
  const bars=path(map,p.first,H),pre=path(map,p.checkFrom,(p.first-p.checkFrom)/M);
  if((!bars||!pre)&&slot<p.first+(H+3)*M){pending.push(p);continue;}
  const result=compareCanonicalTiming(p,pre,bars),base=result?.DELAY_0;
  safe403(()=>settle403(audit403,p,result));
  safe404(()=>settle404(audit404,p,result,bars));
  safe405(()=>settle405(audit405,p,result,bars));
  if(p.plan?.rewardBps>0){const z=independent;z.eligible++;const blocked=p.portfolioRefusal?(z.blocked[p.portfolioRefusal]??={measured:0,wins:0,losses:0,flat:0,skipped:0,missing:0,netBps:0}):null;for(const x of [z,blocked].filter(Boolean)){if(!base)x.missing++;else if(base.skipped)x.skipped++;else{x.measured++;x.wins+=Number(base.netBps>0);x.losses+=Number(base.netBps<0);x.flat+=Number(base.netBps===0);x.netBps+=base.netBps;}}z.recent.push({id:p.id,symbol:p.symbol,direction:p.d===1?'LONG':'SHORT',plannedEntryAt:p.first,entryAt:base?.entryAt??null,exitAt:base?.exitAt??null,netBps:base?.skipped?null:base?.netBps??null,reason:base?.reason??(base?'MEASURED':'MISSING_PATH'),portfolioRefusal:p.portfolioRefusal??null});z.recent=z.recent.slice(-12);}
  const key=p.phase+'/'+p.key+'/'+p.source,g=s.cohorts[key]??={};
  for(const arm of ['DELAY_0','DELAY_5','DELAY_10','DELAY_15','RETEST_5']){
   const z=g[arm]??=blank(),v=result?.[arm];z.expected++;
   if(!v){z.missing++;continue;}
   if(v.skipped)z.skipped++;else{z.n++;z.net+=v.netBps;z.stress+=v.stressBps;const day=Math.floor(p.first/DAY);if(!z.days.includes(day))z.days.push(day);}
   if(base){const a=v.skipped?0:v.netBps,b=base.skipped?0:base.netBps;z.paired++;z.baseline+=b;z.better+=Number(a>b+1e-8);z.worse+=Number(a<b-1e-8);}
  }
  s.recent.push({id:p.id,...origin426(p),symbol:p.symbol,key,first:p.first,result,execution:p.execution});if(s.recent.length>12)s.recent.shift();
 }
 s.pending=pending;
 s.planRejections??=[];s.planRejectionCounts??={};
 for(const p of Object.values(lifecycle?.records??{})){
  if(p.firstSeenAt!==now)continue;
  const emit=(decision,plan,reason=null)=>emit426(options?.record426,'TIMING',decision,plan,reason);
  if(s.seen.includes(p.id)){emit('REPEAT',p,'ALREADY_SEEN');continue;}
  s.seen.push(p.id);
  if(!audit406&&s.pending.length>=96){emit('SKIP',p,'CAPACITY');inc(s.reasons,'CAPACITY');continue;}
  const audit=explainTiming(p,by.get(p.symbol),slot,now),q=audit.seed;
  safe406(()=>freeze406(audit406,p,by.get(p.symbol),decisionBy.get(p.symbol),audit,slot,now,explainTiming));
  if(s.pending.length>=96){emit('SKIP',q??p,'CAPACITY');inc(s.reasons,'CAPACITY');continue;}
  if(!q){emit('SKIP',p,audit.reason);inc(s.reasons,'NO_MATCHED_FRESH_PLAN');inc(s.planRejectionCounts,audit.reason);s.planRejections.push({id:p.id,symbol:p.symbol,direction:p.direction,entryAt:p.entryAt,at:now,reason:audit.reason,detail:audit.detail,...origin426(p),commonState:p.commonState??null});if(s.planRejections.length>40)s.planRejections.shift();continue;}
  if(phase(s,q.first)!==phase(s,q.first+H*M)){emit('SKIP',q,'PHASE_BOUNDARY');inc(s.reasons,'PHASE_BOUNDARY');continue;}
  emit('PLAN_READY',q);
  safe403(()=>freeze403(audit403,q,p,by.get(q.symbol),by.get("BTCUSDT"),slot,now,options.news,decisionBy.get(q.symbol)));
  safe404(()=>freeze404(audit404,q,slot));
  safe405(()=>freeze405(audit405,q,audit404?.markets[q.symbol],slot));
  s.pending.push({...q,phase:phase(s,q.first),execution:baselineExecution(q,by.get(p.symbol),slot)});
 }
 safe403(()=>observe403(audit403,by,options.decision,lifecycle,slot,now));
 s.seen=s.seen.slice(-512);
 return s;
}
export function canonicalTimingView(s){
 if(s?.policy!==POLICY)return null;
 const cohorts=Object.entries(s.cohorts).map(([key,g])=>({key,arms:Object.entries(g).map(([arm,z])=>({arm,...z,meanNetBps:z.n?z.net/z.n:null,meanStressBps:z.n?z.stress/z.n:null,coverage:z.expected?(z.expected-z.missing)/z.expected:0,meanPairedLiftBps:z.paired?(z.net-z.baseline)/z.paired:null}))}));
 return {policy:POLICY,...(s.audit403?{audit403:audit403View(s.audit403)}:{}),...(s.audit404?{audit404:view404(s.audit404)}:{}),...(s.audit405?{audit405:view405(s.audit405)}:{}),...(s.audit406?{audit406:view406(s.audit406)}:{}),since:s.since,slot:s.slot,phase:phase(s,s.slot),pending:s.pending.length,independent:s.independent?{...s.independent,pending:s.pending.filter(p=>p.plan?.rewardBps>0).length,capacityRefused:s.reasons.CAPACITY??0,notTrade:true,portfolioAllocated:false,funding:'UNKNOWN'}:null,cycles:s.cycles,missingCycles:s.missingCycles,reasons:s.reasons,planRejectionCounts:s.planRejectionCounts??{},planRejections:s.planRejections??[],cohorts,recent:s.recent,notTrade:true,ordersSent:0,automaticPromotion:false,notes:'New common IDs only; frozen existing SMART levels or aligned dynamic plan; group/side/source and chronological phase separated. Same 30m calendar end, delay 0/5/10/15 and 5m retest with next-future-minute entry; costs 26bps plus observed spread, +10bps stress, funding unknown. $250 sizing reference only, no capital ledger or executed fills.'};
}

