// One USD paper ledger for a future, explicitly frozen unified experiment.
// Pure model only; deliberately not invoked by the production scheduler until
// historical validation and prospective release review pass. No exchange calls.
import {researchRiskPlan} from './canonical-timing.mjs';
import {sessionForMarket} from './mega-market-entry.mjs';
import {memoryGroup} from '../memory-universe.mjs';
import {replayPartial1R395,replayProfitExit} from './scenario-profit-capture.mjs';
import {compareScenarioExits} from './scenario-exit-research.mjs';
import {evaluateExitPath} from './scenario-timing-exit.mjs';
import {alignedReturns,pearsonPairs,portfolioOverlap} from './portfolio-evidence-342.mjs';
const M=60000,DAY=1440*M,CAP=250,H=30,POLICY='weex-unified-paper-v1';
const ARMS=new Set(['DELAY_0','DELAY_5','DELAY_10','DELAY_15','RETEST_5']);
const pos=x=>Number.isFinite(x)&&x>0;
const int=Number.isSafeInteger;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.l,b.c)&&b.l<=Math.min(b.o,b.h,b.c);
const inc=(o,k)=>o[k]=(o[k]??0)+1;
const cohort=p=>p.key+'/'+p.source;
const day=t=>Math.floor(t/DAY);
const mapOf=r=>{const m=new Map();for(const b of r?.closedBars??[])m.set(b.t,m.has(b.t)?null:b);return m;};
const path=(m,first,end,max=40)=>{if(!int(first)||!int(end)||end<first||end-first>max*M||(end-first)%M)return null;const a=Array.from({length:(end-first)/M},(_,i)=>m.get(first+i*M));return a.every((b,i)=>valid(b,first+i*M))?a:null;};
const side=p=>p.d===1?'LONG':'SHORT';
const dReclaimLost=(p,pre)=>!pre.length||p.d*(pre.at(-1).c-p.level)<0;
const stopHit=(p,b)=>p.d*((p.d===1?b.l:b.h)-p.stop)<=0;
const targetHit=(p,b)=>p.d*((p.d===1?b.h:b.l)-p.take1)>=0;
const validSeed=(p,now)=>p&&typeof p.id==='string'&&p.id.length>0&&p.id.length<=100&&typeof p.symbol==='string'&&[1,-1].includes(p.d)&&int(p.first)&&p.first%M===0&&p.first>now&&int(p.checkFrom)&&p.checkFrom%M===0&&p.checkFrom<=now&&p.first-p.checkFrom<=3*M&&p.observedAt===now&&[p.level,p.stop,p.take1,p.target].every(pos)&&p.d*(p.level-p.stop)>0&&p.d*(p.take1-p.level)>0&&p.d*(p.target-p.take1)>0&&Number.isFinite(p.cost)&&p.cost>=0;
export function createUnifiedPaper(startAt,arms,{maxConcurrent=1,leverage=1}={}){
 if(!int(startAt)||startAt%M||!int(maxConcurrent)||maxConcurrent<1||maxConcurrent>31||![1,20].includes(leverage)||!arms||!Object.keys(arms).length||Object.entries(arms).some(([k,a])=>! /^(CRYPTO|METALS|FX|EQUITY)\/(LONG|SHORT)\/(COMMON|SMART_LINKED)$/.test(k)||!ARMS.has(a)))return null;
 return {policy:POLICY,initial:CAP,balance:CAP,equity:CAP,peak:CAP,maxDrawdown:0,startAt,slot:startAt-M,state:'MODEL_RUNNING',arms:{...arms},maxConcurrent,leverage,pending:[],positions:[],history:[],seen:[],reasons:{},daily:{},cycles:0,missingCycles:0,ordersSent:0,notTrade:true};
}
function pairView(candidate,positions,rows,at){
 const a=alignedReturns(rows.get(candidate.symbol),at);
 return {pairs:positions.map(p=>({a:candidate.symbol,b:p.symbol,...pearsonPairs(a,alignedReturns(rows.get(p.symbol),at))}))};
}
const reject=(s,reason,p)=>{inc(s.reasons,reason);if(s.pilot&&p?.id){s.audit??=[];s.audit.push({id:p.id,symbol:p.symbol,direction:side(p),at:s.slot,state:'REJECTED',reason});s.audit=s.audit.slice(-80);}};
// Owner extensions are effective only after the independently gated flat-only switch.
const executionPolicy=s=>s.research?.policy396==='EXECUTION_CHALLENGE'&&!s.pilot||s.research?.policy396==='OWNER_EXECUTION_397'&&!!s.pilot&&/^EXEC(396|397|398)_/.test(s.adaptive?.active??'')&&Number.isSafeInteger(s.adaptive?.generation);
function entryAdmission(s,p,b,rows,at,context414=null){
 const d=p.d,entry=b.o;
 const betterRetest=executionPolicy(s)&&s.research?.allowBetterRetest396===true&&p.arm==='RETEST_5';
 if(!pos(entry)||(betterRetest?d*(entry-p.stop)<=0:d*(entry-p.level)<0)||d*(p.take1-entry)<=0)return 'ENTRY_OUTSIDE_PLAN';
 // Only the isolated, confirmed retest research may accept a modest better
 // opening price. A large adverse gap is still a broken reclaim, not a bargain.
 if(betterRetest&&10000*d*(entry/p.level-1)<-20)return 'RETEST_RECLAIM_GAP';
 let fill414=null;
 if(!s.pilot&&['AUDIT','ROOM','CONFIRMED'].includes(s.research?.guard414)){
  try{fill414=context414?.quality?.(p,b,rows.get(p.symbol),at,s.research)??null;}catch{/* isolated research only */}
  const why=fill414?.reason??(fill414?null:'QUALITY_CONTEXT_MISSING');
  const ev=fill414?.evidence?.state??'NOT_MEASURED',q=s.fillAudit414??={attempted:0,evidence:{},reasons:{},recent:[]};
  q.attempted++;inc(q.evidence,side(p)+'/'+ev);inc(q.reasons,why??'QUALITY_PASS');
  q.recent.push({id:p.id,symbol:p.symbol,direction:side(p),at,entry,level:p.level,evidence:ev,sourceAsOf:fill414?.evidence?.asOf??null,direct:fill414?.evidence?.direct??[],room:fill414?.room?.roomBps??null,barrier:fill414?.room?.barrier??null,stressRoomR:fill414?.stressRoomR??null,chaseBps:fill414?.chaseBps??null,reason:why});q.recent=q.recent.slice(-8);
  if(s.research.guard414!=='AUDIT'){
   if(why)return why;
   if(s.research.guard414==='CONFIRMED'&&ev!=='DIRECT_ALIGNED')return 'NO_DIRECT_CONFIRMATION_AT_FILL';
  }
 }
 if(s.pilot&&s.capacityMode?.policy==='owner-capacity-357-v1'&&!memoryGroup(p.symbol))return 'MARKET_NOT_CONFIGURED';
 if(s.positions.length>=s.maxConcurrent)return 'POSITION_LIMIT';
 if(s.positions.some(x=>x.symbol===p.symbol))return 'SAME_SYMBOL';
 if(s.positions.length){
  const corr=portfolioOverlap(p,s.positions,pairView(p,s.positions,rows,at));
  if(corr.state!=='MEASURED')return 'CORRELATION_'+corr.state;
 }
 const leverage=s.leverage??1;
 if(![1,20].includes(leverage))return 'LEVERAGE_INVALID';
 const r=researchRiskPlan(d,entry,p.stop,p.target,p.cost,s.balance,leverage);
 if(!r)return 'RISK_INVALID';
 // Conservative paper buffer only, NOT an exchange liquidation calculation.
 if(leverage>1&&r.riskBps>10000/leverage*.5)return 'LEVERAGE_STOP_BUFFER';
 if((s.pilot||s.research)&&r.rewardBps<=0)return 'TARGET_BELOW_COST';
 // Owner paper safety epoch only: do not confuse a positive target with
 // adequate reward relative to stop risk. Frozen shadow comparators unchanged.
 if((s.pilot&&s.entryQuality?.policy==='paper-entry-economics-361-v1'||s.research?.minNetRR===1)&&(!Number.isFinite(r.netRR)||r.netRR<1))return 'LOW_FILL_NET_RR';
 if(Number.isFinite(s.research?.maxChaseBps)&&10000*d*(entry/p.level-1)>s.research.maxChaseBps)return 'CHASE_LIMIT';
 if(s.research?.room&&Number.isFinite(p.room?.barrier)&&10000*d*(p.room.barrier/entry-1)<=p.cost)return 'ROOM_BELOW_COST_AT_FILL';
 const reserve=s.positions.reduce((n,x)=>n+x.reserved,0),reservedRisk=s.positions.reduce((n,x)=>n+x.plannedRisk,0),free=s.balance-reserve;
 const daily=s.daily[day(at)]??0;
 if(s.halt||daily<=-CAP*.04||s.balance<=0)return 'RISK_HALT';
 const remaining=Math.max(0,s.balance*.005-reservedRisk);
 const dynamic=s.pilot?s.capacityMode?.policy==='owner-capacity-357-v1':s.research?.dynamicCapacity===true;
 const budget=dynamic?Math.min(r.budget/5,remaining/2):(s.research||s.pilot)?Math.min(r.budget/s.maxConcurrent,remaining):Math.min(r.budget,Math.max(0,s.balance*.005*s.maxConcurrent-reservedRisk));
 const notional=Math.min(r.notional,free/(1/leverage+p.cost/10000),budget*10000/r.riskBps);
 if(!pos(notional)||notional<1)return 'CAPITAL_OR_RISK_LIMIT';
 const original=p.replan399&&!s.pilot?researchRiskPlan(d,entry,p.replan399.originalStop,p.replan399.originalTarget,p.cost,s.balance,leverage):null;
 const originalRejected399=!!original&&(original.rewardBps<=0||original.netRR<1);
 s.positions.push({...p,...(fill414?{fillQuality414:fill414}:{}),...(p.replan399&&!s.pilot?{originalRejected399}:{}),entryAt:at,entryPrice:entry,delay:(at-p.first)/M,notional,leverage,margin:notional/leverage,reserved:notional*(1/leverage+p.cost/10000),liquidationModel:leverage>1?'UNVERIFIED':'NOT_APPLICABLE',plannedRisk:notional*r.riskBps/10000,mark:entry,markNetBeforeFunding:-notional*p.cost/10000,funding:'UNKNOWN'});
 return null;
}
// Local research replay uses the same risk, correlation and sizing admission.
 // No route calls this export and it does not change the active kernel.
export function researchFillAdmission370(s,p,b,rows,at){
 return entryAdmission(s,p,b,rows,at);
}
export function stepUnifiedPaper(prior,seeds,rows,slot,now,context414=null){
 if(prior?.policy!==POLICY||prior.state!=='MODEL_RUNNING'||!int(slot)||slot%M||slot<=prior.slot||slot<prior.startAt||!int(now)||now<slot||now>=slot+M)return prior;
 const s=structuredClone(prior),by=new Map();for(const r of rows??[])by.set(r.symbol,by.has(r.symbol)?null:r);
 const maps=new Map(),barsOf=symbol=>{if(!maps.has(symbol))maps.set(symbol,mapOf(by.get(symbol)));return maps.get(symbol);};
 s.cycles++;s.missingCycles+=Math.max(0,(slot-s.slot)/M-1);s.slot=slot;
 // A restored pilot checkpoint already at the existing loss threshold must
 // fail closed before processing any new entries, even if the latch is absent.
 if(s.pilot&&(s.maxDrawdown>=CAP*.10||s.peak-s.equity>=CAP*.10||s.balance<=CAP*.90))s.halt??='TOTAL_DRAWDOWN';
 // Freeze future entries when the common candidate is first observed.
 for(const p of seeds??[]){
  if(!validSeed(p,now)||s.seen.includes(p.id))continue;
  s.seen.push(p.id);const arm=s.arms[cohort(p)];
  if(!arm){reject(s,'NO_FROZEN_ARM',p);continue;}
  if(s.pending.length>=96){reject(s,'PENDING_CAPACITY',p);continue;}
  const delay=arm==='RETEST_5'?null:Number(arm.slice(6));
  s.pending.push({...p,arm,scheduledAt:delay===null?null:p.first+delay*M});
 }
 s.seen=s.seen.slice(-2048);
 // Use only equity, reservations and correlations known before the fill bar.
 // Existing positions reserve capital until their exit is processed below.
 const keep=[];
 for(const p of s.pending.sort((a,b)=>(a.scheduledAt??a.first)-(b.scheduledAt??b.first)||(s.research?.room?(b.room?.rank??0)-(a.room?.rank??0):(b.plan?.netRR??0)-(a.plan?.netRR??0))||a.id.localeCompare(b.id))){
  if(s.halt){reject(s,'RISK_HALT',p);continue;}
  const map=barsOf(p.symbol);
  if((s.pilot||s.research)&&p.scheduledAt!==null&&slot===p.scheduledAt+M){const row=by.get(p.symbol);if(!row||!int(row.at)||row.at<slot||row.at>now||!sessionForMarket(memoryGroup(p.symbol),p.scheduledAt)){reject(s,'ENTRY_MARKET_UNAVAILABLE',p);continue;}}
  if(p.scheduledAt===null){
   if(slot<=p.first){keep.push(p);continue;}
   if(slot>p.first+5*M){reject(s,'NO_RETEST',p);continue;}
   const q=path(map,p.checkFrom,slot);
   if(!q){reject(s,'RETEST_PATH_MISSING',p);continue;}
   const before=q.slice(0,(p.first-p.checkFrom)/M),after=q.slice(before.length);
   if(before.some(b=>stopHit(p,b)||targetHit(p,b)||p.d*(b.c-p.level)<0)||after.some(b=>stopHit(p,b)||targetHit(p,b))){reject(s,'INVALIDATED_BEFORE_ENTRY',p);continue;}
   const b=after.at(-1);
   if(b&&p.d*((p.d===1?b.l:b.h)-p.level)<=0&&p.d*(b.c-p.level)>=0)p.scheduledAt=slot+M;
   if(p.scheduledAt===null&&slot===p.first+5*M){reject(s,'NO_RETEST',p);continue;}
   keep.push(p);continue;
  }
  if(slot<=p.scheduledAt){keep.push(p);continue;}
  if(slot!==p.scheduledAt+M){reject(s,'MISSED_ENTRY_SLOT',p);continue;}
  const pre=path(map,p.checkFrom,p.scheduledAt),b=map.get(p.scheduledAt);
  if(!pre||!valid(b,p.scheduledAt)){reject(s,'ENTRY_PATH_MISSING',p);continue;}
  if(pre.some((x,i)=>stopHit(p,x)||targetHit(p,x)||i<(p.first-p.checkFrom)/M&&p.d*(x.c-p.level)<0)){reject(s,'INVALIDATED_BEFORE_ENTRY',p);continue;}
  if(executionPolicy(s)&&s.research.allowBetterRetest396&&p.arm==='RETEST_5'&&dReclaimLost(p,pre)){reject(s,'RETEST_RECLAIM_LOST');continue;}
  const error=entryAdmission(s,p,b,by,p.scheduledAt,context414);
  if(error)reject(s,error,p);
 }
 s.pending=keep;
 const active=[];
 for(const p of s.positions){
  // Explicit opt-in research or independently qualified owner configuration.
  // Every old/unselected arm retains frozen planned-entry H30 semantics.
  const h=executionPolicy(s)&&[30,60,120].includes(s.research?.horizon396)?s.research.horizon396:null;
  const first=h?p.entryAt:p.first,delay=h?0:p.delay;
  const end=Math.min(slot,first+(h??H)*M),a=path(barsOf(p.symbol),first,end,h??40);
  if(!a||a.length<=delay){
   p.missingSince??=slot;active.push(p);
   if(slot-p.missingSince>=3*M){s.halt='EXIT_PATH_MISSING';s.state='INCOMPLETE';}
   continue;
  }
  delete p.missingSince;
  const policy=s.research?.exitPolicy??'BRACKET',seed={...p,first};
  let v;
  if(h&&policy==='PARTIAL_1R')v=replayPartial1R395(seed,a,{horizon:h,allowActive:true});
  else if(h&&policy==='TRAILING')v=replayProfitExit(seed,a,'TRAILING',{horizon:h,allowActive:true});
  else if(h&&policy==='STRUCTURE_MANAGED'){
   const q=compareScenarioExits(seed,a,{horizon:h,costBps:p.cost,allowActive:true,onlyArm:'STRUCTURE_MANAGED'});
   if(q?.arms?.STRUCTURE_MANAGED)v={entry:q.baseline.entry,...q.arms.STRUCTURE_MANAGED};
  }else v=h?evaluateExitPath(seed,a,0,policy,{horizon:h,costBps:p.cost}):evaluateExitPath(p,a,p.delay,policy);
  if(v&&h&&!v.status)v={...v,status:'MEASURED'};
  if(!v||v.status==='SKIPPED'||v.entry!==p.entryPrice){s.halt='EXECUTION_PATH_MISMATCH';s.state='INCOMPLETE';active.push(p);continue;}
  const netBps=h?v.netBps:v.netBps+26-p.cost,net=p.notional*netBps/10000;
  if(v.status==='MEASURED'){
   s.balance+=net;s.daily[day(v.exitAt)]=(s.daily[day(v.exitAt)]??0)+net;
   s.history.push({id:p.id,symbol:p.symbol,direction:side(p),arm:p.arm,entryAt:p.entryAt,exitAt:v.exitAt,entryPrice:p.entryPrice,plannedLevel:p.level,plannedEntryAt:p.first,...(Number.isSafeInteger(p.originalPlannedEntryAt)?{originalPlannedEntryAt:p.originalPlannedEntryAt}:{}),observedAt:p.observedAt,exitPrice:v.exit,stop:p.stop,target:p.target,notional:p.notional,leverage:p.leverage??1,margin:p.margin??p.notional,liquidationModel:p.liquidationModel??'NOT_APPLICABLE',plannedRisk:p.plannedRisk,costBps:p.cost,netBeforeFunding:net,stressBeforeFunding:net-p.notional*.001,funding:'UNKNOWN',reason:v.reason,...(p.fillQuality414&&!s.pilot?{fillQuality414:p.fillQuality414}:{}),...(p.originalRejected399?{originalRejected399:true}:{}),...(h?{executionPolicy397:policy,executionHorizon:h,partialTaken:v.partialTaken??false,...(v.partialTaken?{partialAt:v.partialAt,partialPrice:v.partialPrice,partialFraction:v.partialFraction,effectiveExitPrice:v.effectiveExitPrice}:{})}:{})});
  }else{p.mark=v.exit;p.markNetBeforeFunding=net;if(h&&v.partialTaken)p.partial={at:v.partialAt,price:v.partialPrice,fraction:v.partialFraction};active.push(p);}
 }
 s.positions=active;s.equity=s.balance+active.reduce((a,p)=>a+p.markNetBeforeFunding,0);s.peak=Math.max(s.peak,s.equity);s.maxDrawdown=Math.max(s.maxDrawdown,s.peak-s.equity);
 if(s.maxDrawdown>=CAP*.10||s.balance<=CAP*.90)s.halt??='TOTAL_DRAWDOWN';
 if(s.history.length>=1000){s.halt??='HISTORY_LIMIT';}
 // Do not leave executable pending plans behind when the pilot halts, including
 // INCOMPLETE (which cannot run the next cycle). Existing positions/history
 // remain reserved until their modeled exit is known; no fabricated liquidation.
 if(s.pilot&&s.halt&&s.pending.length){for(const p of s.pending)reject(s,'RISK_HALT',p);s.pending=[];}
 return s;
}
// Read-only selection review: training chooses; holdout may only accept that
// exact arm. A positive review still cannot authorize a production portfolio.
export function unifiedPaperReview(timing,legacy){
 const cohorts=timing?.cohorts??{},reports=[];
 const qualifies=(m,min)=>!!m&&m.n>=min&&m.days?.length>=3&&m.expected>0&&(m.expected-m.missing)/m.expected>=.90&&m.n/Math.max(1,m.expected-m.missing)>=.20&&m.net>0&&m.stress>0&&m.paired>0&&m.net-m.baseline>0;
 if(timing&&timing.slot>=timing.since+7*DAY)for(const [key,g] of Object.entries(cohorts)){
  if(!key.startsWith('TRAIN/'))continue;
  const name=key.slice(6),winner=Object.entries(g).filter(([a,m])=>ARMS.has(a)&&qualifies(m,100)).sort((a,b)=>(b[1].net-b[1].baseline)/b[1].paired-(a[1].net-a[1].baseline)/a[1].paired||a[0].localeCompare(b[0]))[0];
  const arm=winner?.[0]??null;
  const holdoutComplete=timing.slot>=timing.since+14*DAY,passed=arm&&holdoutComplete&&qualifies(cohorts['HOLDOUT/'+name]?.[arm],60);
  reports.push({cohort:name,arm,state:!arm?'NO_TRAIN_WINNER':!holdoutComplete?'HOLDOUT_PENDING':passed?'REVIEW_ONLY':'HOLDOUT_REJECTED'});
 }
 return {policy:POLICY,state:'NOT_STARTED',initialReference:CAP,ordersSent:0,notTrade:true,automaticPromotion:false,reports,reasons:['HISTORICAL_UNIFIED_REPLAY_NOT_VERIFIED','FORWARD_VALIDATION_NOT_VERIFIED','FUNDING_NOT_VERIFIED',...(legacy?.state==='RUNNING'?['LEGACY_EXPERIMENT_RUNNING']:[])],notes:'Model kernel available for historical replay; no new live or paper ledger created. Training and holdout are separate; report cannot authorize activation.'};
}

