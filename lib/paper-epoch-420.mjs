import {BASE_POLICY426,policy426} from './managed-policy-426.mjs';
import {emit426} from './opportunity-ledger-426.mjs';
import {origin426} from './opportunity-provenance-426.mjs';
import {ARM422,gate422,manage422,rejected422,observe422} from './managed-422.mjs';
// #420: owner-authorized, isolated EUR-nominal PAPER epoch. No order APIs.
import {createHash} from 'node:crypto';
import {evaluateExitPath} from './scenario-timing-exit.mjs';
import {alignedReturns,pearsonPairs,portfolioOverlap} from './portfolio-evidence-342.mjs';
import {MEMORY_SYMBOLS,memoryGroup} from '../memory-universe.mjs';
const M=60000,DAY=1440*M,CAPITAL=1000,MARGIN=50,MAX_LEVERAGE=20;
export const PAPER420='weex-paper-epoch-420-v1';
const LOCK='market-memory/paper-420/old-ledger-and-start.json';
const opts={access:'private',allowOverwrite:false,addRandomSuffix:false,contentType:'application/json'};
const FLAGS={notTrade:true,ordersSent:0,automaticPromotion:false,changesLiveSignals:false,fundingVerified:false,actualFillsVerified:false,actualCostsVerified:false,liquidationVerified:false};
const num=Number.isFinite,stamp=x=>Number.isSafeInteger(x)&&x%M===0;
const positive=x=>num(x)&&x>0;
const sha=x=>createHash('sha256').update(x).digest('hex');
const tally=(s,r)=>s.reasons[r]=(s.reasons[r]??0)+1;
const side=p=>p.d===1?'LONG':'SHORT';
const validBar=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(positive)&&b.h>=Math.max(b.o,b.l,b.c)&&b.l<=Math.min(b.o,b.h,b.c);
function barsOf(row){const m=new Map();for(const b of row?.closedBars??[])m.set(b.t,m.has(b.t)?null:b);return m;}
function path(m,from,to){if(!stamp(from)||!stamp(to)||to<from||to-from>120*M)return null;const a=Array.from({length:(to-from)/M},(_,i)=>m.get(from+i*M));return a.every((b,i)=>validBar(b,from+i*M))?a:null;}
const hit=(p,b)=>p.d*((p.d===1?b.l:b.h)-p.stop)<=0||p.d*((p.d===1?b.h:b.l)-p.take1)>=0;
const empty=(start)=>({initial:CAPITAL,balance:CAPITAL,equity:CAPITAL,peak:CAPITAL,maxDrawdown:0,slot:start-M,startAt:start,positions:[],pending:[],history:[],seen:[],daily:{},reasons:{},cycles:0,missingCycles:0,offered:0,halt:null,state:'MODEL_RUNNING'});
export function create420(start,archive){if(!stamp(start)||!archive?.sha256)return null;return {policy:PAPER420,state:'MODEL_RUNNING',currency:'EUR',nominalCurrency:true,margin: MARGIN,maxLeverage:MAX_LEVERAGE,startAt:start,slot:start-M,archive,active:empty(start),control:empty(start),...FLAGS};}
function seedValid(p,r,slot,now){
 return p&&typeof p.id==='string'&&p.id.length>0&&p.id.length<=100&&MEMORY_SYMBOLS.includes(p.symbol)&&[1,-1].includes(p.d)&&stamp(p.first)&&p.first>now&&p.first<=slot+3*M&&p.checkFrom===slot&&p.observedAt===now&&[p.level,p.take1,p.stop,p.target].every(positive)&&p.d*(p.level-p.stop)>0&&p.d*(p.take1-p.level)>0&&p.d*(p.target-p.take1)>0&&num(p.cost)&&p.cost>=0&&r?.firstSeenAt===now&&r.state==='WAIT_ENTRY_CHECK'&&r.commonState!=='NOT_READY'&&r.direction===side(p)&&r.symbol===p.symbol&&r.entryAt===p.first&&p.key===memoryGroup(p.symbol)+'/'+side(p);
}
// Fixed EUR margin, leverage chosen BEFORE admission from stress risk; never
// increase the existing 0.1% individual/0.5% aggregate risk percentages.
export function size420(s,p,entry){
 if(!positive(entry)||p.d*(entry-p.stop)<=0||p.d*(p.take1-entry)<=0||p.d*(entry-p.level)<0)return null;
 const riskBps=10000*p.d*(1-p.stop/entry)+p.cost+10,rewardBps=10000*p.d*(p.target/entry-1)-p.cost;
 if(!positive(riskBps)||rewardBps<riskBps)return null;
 const riskReserved=s.positions.reduce((n,x)=>n+x.plannedRisk,0),moneyReserved=s.positions.reduce((n,x)=>n+x.reserved,0),left=Math.max(0,s.balance*.005-riskReserved),riskBudget=Math.min(s.balance*.001,left/2);
 for(let leverage=MAX_LEVERAGE;leverage>=1;leverage--){
  const notional=MARGIN*leverage,plannedRisk=notional*riskBps/10000,reserved=MARGIN+notional*(p.cost+10)/10000;
  if(plannedRisk<=riskBudget+1e-10&&reserved<=s.balance-moneyReserved&&riskBps<10000/leverage*.5)return {margin:MARGIN,leverage,notional,plannedRisk,reserved};
 }
 return null;
}
function stepLedger(prior,timing,lifecycle,rows,slot,now,control,upgrade=false,record426=null,managedPolicyId=BASE_POLICY426){
 if(prior.state!=='MODEL_RUNNING'||slot<=prior.slot||slot<prior.startAt)return prior;
 const s=structuredClone(prior),by=new Map();for(const r of rows??[])by.set(r.symbol,by.has(r.symbol)?null:r);
 const maps=new Map(),bars=symbol=>{if(!maps.has(symbol))maps.set(symbol,barsOf(by.get(symbol)));return maps.get(symbol);};
 if(upgrade){
  s.since422??=slot;
  s.base422??={trades:s.history.length,reasons:{...s.reasons},balance:s.balance};
  observe422(s,bars,slot);
 }
 const event=(decision,p,reason=null,details={})=>emit426(record426,'PAPER',decision,p,reason,details);
 const reject=(p,reason)=>{event('SKIP',p,reason);tally(s,reason);if(upgrade)rejected422(s,p,reason,slot);};
 s.cycles++;s.missingCycles+=Math.max(0,(slot-s.slot)/M-1);s.slot=slot;
 if(upgrade&&!policy426(managedPolicyId))s.halt??='UNKNOWN_POLICY';
 if(s.maxDrawdown>=CAPITAL*.10||s.balance<=CAPITAL*.90)s.halt??='TOTAL_DRAWDOWN';
 if((s.daily[Math.floor(slot/DAY)]??0)<=-CAPITAL*.04)s.halt??='DAILY_LOSS_STOP';
 if(timing?.slot===slot&&lifecycle?.slot===slot&&lifecycle?.observedAt===now)for(const p of timing.pending??[]){
  if(s.halt){if(p.observedAt===now)event('SKIP',p,'RISK_HALT');continue;}
  if(!seedValid(p,lifecycle.records?.[p.id],slot,now)){if(p.observedAt===now)event('SKIP',p,'SEED_INVALID');continue;}
  if(s.seen.includes(p.id)){event('REPEAT',p,'ALREADY_SEEN');continue;}
  s.offered++;s.seen.push(p.id);
  if(s.pending.length>=96){reject(p,'PENDING_CAPACITY');continue;}
  const at=upgrade?p.first:control?p.first:p.d===1?p.first+10*M:slot+M;
  if(at<=now||(!control&&p.d===-1&&p.first-at>M)){reject(p,'ENTRY_TIME_UNAVAILABLE');continue;}
  const frozen=upgrade?{...p,policyId:managedPolicyId}:p;
  event('PENDING',frozen,null,{scheduledAt:at});
  s.pending.push({...frozen,scheduledAt:at,horizon:upgrade?null:control||p.d===-1?30:120,arm:upgrade?ARM422:control?'BASE_30':p.d===1?'DELAY10_H120':'FIRST_OBSERVABLE_H30'});
 }
 s.seen=s.seen.slice(-2048);
 // Admission uses positions/reservations still open before closing this minute.
 const keep=[];
 for(const p of s.pending.sort((a,b)=>a.scheduledAt-b.scheduledAt||a.id.localeCompare(b.id))){
  if(s.halt){reject(p,'RISK_HALT');continue;}
  if(slot<=p.scheduledAt){keep.push(p);continue;}
  if(slot!==p.scheduledAt+M){reject(p,'MISSED_ENTRY_SLOT');continue;}
  const row=by.get(p.symbol);
  if(!row||!num(row.at)||row.at<slot||row.at>now||row.sessionPreference!=='IN_MODEL_SESSION'){reject(p,'ENTRY_MARKET_UNAVAILABLE');continue;}
  const map=bars(p.symbol),before=path(map,p.checkFrom,p.scheduledAt),b=map.get(p.scheduledAt);
  if(!before||!validBar(b,p.scheduledAt)){reject(p,'ENTRY_PATH_MISSING');continue;}
  const managed=p.arm===ARM422;
  if(managed&&before.some(x=>hit(p,x))){const x=before.find(x=>hit(p,x));reject(p,p.d*((p.d===1?x.l:x.h)-p.stop)<=0?'STOP_BEFORE_ENTRY':'TP1_BEFORE_ENTRY');continue;}
  if(!managed&&before.some(x=>hit(p,x)||x.t<Math.min(p.first,p.scheduledAt)&&p.d*(x.c-p.level)<0)){reject(p,'INVALIDATED_BEFORE_ENTRY');continue;}
  if(s.positions.some(x=>x.symbol===p.symbol)){reject(p,'SAME_SYMBOL');continue;}
  if(s.positions.length){const a=alignedReturns(row,p.scheduledAt),v=portfolioOverlap(p,s.positions,{pairs:s.positions.map(x=>({a:p.symbol,b:x.symbol,...pearsonPairs(a,alignedReturns(by.get(x.symbol),p.scheduledAt))}))});
   if(v.state!=='MEASURED'){reject(p,'CORRELATION_'+v.state);continue;}}
  const gate=managed?gate422(s,p,b.o,before,policy426(p.policyId??BASE_POLICY426)):null;
  if(gate?.reason){
   if(['REVERSAL_UNCONFIRMED','CHASE_ABOVE_8BPS','RETEST_UNCONFIRMED','RECLAIM_REQUIRED','LOW_WEIGHTED_NET_RR','TP1_BELOW_STRESS_COST'].includes(gate.reason)&&slot+M<=p.first+5*M&&!hit(p,b)){
    event('RETRY',p,gate.reason,{scheduledAt:slot+M});keep.push({...p,retry422:gate.reason,scheduledAt:slot+M});continue;
   }
   reject(p,gate.reason);continue;
  }
  const size=managed?gate.size:size420(s,p,b.o);if(!size){reject(p,'FIXED_MARGIN_OR_RISK_LIMIT');continue;}
  event('ENTER',p,null,{entryAt:p.scheduledAt,entryPrice:b.o,margin:size.margin,leverage:size.leverage,notional:size.notional,plannedRisk:size.plannedRisk});
  s.positions.push({...p,...size,entryAt:p.scheduledAt,entryPrice:b.o,mark:b.o,markNetBeforeFunding:-size.notional*p.cost/10000,funding:'UNKNOWN',liquidationModel:'UNVERIFIED'});
 }
 s.pending=keep;
 const open=[];
 for(const p of s.positions){
  const managed=p.arm===ARM422;
  const end=managed?slot:Math.min(slot,p.entryAt+p.horizon*M),a=path(bars(p.symbol),managed?p.processedAt:p.entryAt,end);
  if(!a?.length){p.missingSince??=slot;open.push(p);if(slot-p.missingSince>=3*M){s.halt='EXIT_PATH_MISSING';s.state='INCOMPLETE';}continue;}
  const spec=managed?policy426(p.policyId??BASE_POLICY426):null;
  if(managed&&!spec){open.push(p);s.halt='UNKNOWN_POSITION_POLICY';s.state='INCOMPLETE';continue;}
  const v=managed?manage422(p,a,spec):evaluateExitPath({...p,first:p.entryAt},a,0,'BRACKET',{horizon:p.horizon,costBps:p.cost});
  if(!v||v.status==='SKIPPED'||v.entry!==p.entryPrice){open.push(p);s.halt='EXECUTION_PATH_MISMATCH';s.state='INCOMPLETE';continue;}
  delete p.missingSince;const net=p.notional*v.netBps/10000;
  if(v.status==='MEASURED'){event('CLOSED',p,v.reason,{entryAt:p.entryAt,entryPrice:p.entryPrice,exitAt:v.exitAt,exitPrice:v.exit,partialAt:p.partialAt??null,netBeforeFunding:net,notional:p.notional,modeledFees:p.notional*p.cost/10000,funding:'UNKNOWN'});s.balance+=net;s.daily[Math.floor(v.exitAt/DAY)]=(s.daily[Math.floor(v.exitAt/DAY)]??0)+net;
   s.history.push({...origin426(p),...(managed?{policyId:p.policyId??BASE_POLICY426,mode:p.mode,plannedLevel:p.level,partialAt:p.partialAt??null,take1:p.take1,activeStop:p.activeStop,effectiveExitPrice:v.average}:{}),id:p.id,symbol:p.symbol,direction:side(p),arm:p.arm,horizon:p.horizon,entryAt:p.entryAt,exitAt:v.exitAt,entryPrice:p.entryPrice,exitPrice:v.exit,stop:p.stop,target:p.target,margin:p.margin,leverage:p.leverage,notional:p.notional,plannedRisk:p.plannedRisk,costBps:p.cost,netBeforeFunding:net,stressBeforeFunding:net-p.notional*.001,funding:'UNKNOWN',reason:v.reason});
  }else{p.mark=v.exit;p.markNetBeforeFunding=net;open.push(p);}
 }
 s.positions=open;s.equity=s.balance+open.reduce((n,p)=>n+p.markNetBeforeFunding,0);s.peak=Math.max(s.peak,s.equity);s.maxDrawdown=Math.max(s.maxDrawdown,s.peak-s.equity);
 if(s.maxDrawdown>=CAPITAL*.10||s.balance<=CAPITAL*.90)s.halt??='TOTAL_DRAWDOWN';
 if(s.history.length>=800)s.halt??='ARCHIVE_REQUIRED'; // preserve every closed row; no rolling deletion.
 if(s.halt){s.pending.forEach(p=>reject(p,'RISK_HALT'));s.pending=[];}
 return s;
}
function ledgerValid420(x){return x?.initial===CAPITAL&&num(x.balance)&&num(x.equity)&&Array.isArray(x.history)&&Array.isArray(x.positions)&&Array.isArray(x.pending)&&Array.isArray(x.seen)&&x.reasons&&x.daily&&stamp(x.slot)&&x.history.every(h=>num(h.netBeforeFunding)&&num(h.stressBeforeFunding)&&h.margin===MARGIN)&&new Set(x.history.map(h=>h.id)).size===x.history.length&&Math.abs(CAPITAL+x.history.reduce((s,h)=>s+h.netBeforeFunding,0)-x.balance)<1e-6&&x.positions.every(p=>p.margin===MARGIN&&num(p.markNetBeforeFunding)&&num(p.reserved)&&num(p.plannedRisk))&&Math.abs(x.balance+x.positions.reduce((s,p)=>s+p.markNetBeforeFunding,0)-x.equity)<1e-6;}
export function step420(prior,timing,lifecycle,rows,slot,now,upgrade=false,record426=null,managedPolicyId=BASE_POLICY426){
 if(prior?.policy!==PAPER420||prior.state!=='MODEL_RUNNING'||!stamp(slot)||!Number.isSafeInteger(now)||now<slot||now>=slot+M||slot<=prior.slot||!prior.active||!prior.control)return prior;
 if(!ledgerValid420(prior.active)||!ledgerValid420(prior.control))return {...prior,state:'BLOCKED_CORRUPT_LEDGER',reason:'LEDGER_RECONCILIATION_REQUIRED'};
 return {...prior,slot,active:stepLedger(prior.active,timing,lifecycle,rows,slot,now,false,upgrade,record426,managedPolicyId),control:stepLedger(prior.control,timing,lifecycle,rows,slot,now,true)};
}
const marker=(state,slot,reason)=>({policy:PAPER420,state,slot,reason,currency:'EUR',margin:MARGIN,initial:CAPITAL,...FLAGS});
const oldValid=p=>p?.pilot==='weex-unified-paper-347-v1'&&p.initial===250&&p.notTrade===true&&p.ordersSent===0&&Array.isArray(p.history)&&Array.isArray(p.pending)&&Array.isArray(p.positions)&&['FINISHED','MODEL_RUNNING'].includes(p.state)&&num(p.balance)&&Math.abs(250+p.history.reduce((n,x)=>n+x.netBeforeFunding,0)-p.balance)<1e-6;
// Drain legacy positions with their own frozen rules; cancel unfilled plans.
// Archive the entire flat legacy state before a new wallet can exist.
// Immutable lock is also the fail-closed barrier against accidental restarts.
export async function transition420(prior,old,timing,lifecycle,rows,slot,now,{read,write,drain,record426=null}){
 if(prior?.policy===PAPER420&&prior.active){return {old,paper:step420(prior,timing,lifecycle,rows,slot,now,true,record426)};}
 if(prior?.state==='BLOCKED_CHECKPOINT_LOST')return {old,paper:prior};
 if(!oldValid(old))return {old,paper:marker('WAITING_OLD_RECONCILIATION',slot,'OLD_LEDGER_UNVERIFIED')};
 let p=structuredClone(old);
 if(p.pending.length){p.audit??=[];p.reasons??={};for(const x of p.pending){tally(p,'EPOCH420_CANCELLED_UNFILLED');p.audit.push({id:x.id,symbol:x.symbol,direction:side(x),at:slot,state:'REJECTED',reason:'EPOCH420_CANCELLED_UNFILLED'});}p.audit=p.audit.slice(-80);p.pending=[];}
 if(p.positions.length){if(p.state==='MODEL_RUNNING')p=drain(p,rows,slot,now);if(p.positions.length||!oldValid(p))return {old:p,paper:marker('WAITING_OLD_RECONCILIATION',slot,p.halt??'DRAINING_EXISTING_POSITIONS')};}
 if(!oldValid(p)||p.positions.length||p.pending.length)return {old:p,paper:marker('WAITING_OLD_RECONCILIATION',slot,'OLD_LEDGER_UNVERIFIED')};
 p.state='FINISHED';p.archivedOnly420=true;p.archivedAt420=slot;p.slot=slot;
 try{
  const existing=await read(LOCK,{access:'private',useCache:false});
  if(existing!==null)return {old:p,paper:marker('BLOCKED_CHECKPOINT_LOST',slot,'EXISTING_EPOCH_LOCK_WITHOUT_STATE')};
  const raw=JSON.stringify({policy:PAPER420,startAt:slot+M,old:p,...FLAGS});
  if(Buffer.byteLength(raw)>2000000)throw Error('ARCHIVE_LIMIT');
  await write(LOCK,raw,opts);
  const copy=await read(LOCK,{access:'private',useCache:false});
  if(!copy?.stream||sha(await new Response(copy.stream).text())!==sha(raw))return {old:p,paper:marker('BLOCKED_CHECKPOINT_LOST',slot,'ARCHIVE_READBACK_UNVERIFIED')};
  const archive={state:'READBACK_VERIFIED',sha256:sha(raw),closed:p.history.length,balance:p.balance,currency:'USD',samePrivateStorage:true,independentBackup:false};
  return {old:p,paper:create420(slot+M,archive)};
 }catch{return {old:p,paper:marker('WAITING_ARCHIVE',slot,'OLD_LEDGER_ARCHIVE_UNAVAILABLE')};}
}
const sums=h=>({trades:h.length,wins:h.filter(x=>x.netBeforeFunding>0).length,losses:h.filter(x=>x.netBeforeFunding<0).length,net:h.reduce((n,x)=>n+x.netBeforeFunding,0),stress:h.reduce((n,x)=>n+x.stressBeforeFunding,0),fees:h.reduce((n,x)=>n+x.costBps*x.notional/10000,0)});
export function public420(p){
 if(p?.policy!==PAPER420)return null;
 const base={policy:PAPER420,state:p.state,reason:p.reason??null,slot:p.slot,startAt:p.startAt??null,currency:'EUR',initial:CAPITAL,margin:MARGIN,maxLeverage:MAX_LEVERAGE,nominalCurrency:true,archive:p.archive??null,...FLAGS};
 if(!p.active||p.state!=='MODEL_RUNNING')return base;
 const a=p.active,closed=a.history,byDirection=Object.fromEntries(['LONG','SHORT'].map(d=>[d,sums(closed.filter(x=>x.direction===d))]));
 return {...base,state:a.state,halt:a.halt,balance:a.balance,equity:a.equity,drawdown:a.maxDrawdown,cycles:a.cycles,missingCycles:a.missingCycles,positions:a.positions,pending:a.pending,history:closed,reasons:a.reasons,...sums(closed),byDirection,control:{...sums(p.control.history),state:p.control.state,halt:p.control.halt,byDirection:Object.fromEntries(['LONG','SHORT'].map(d=>[d,sums(p.control.history.filter(x=>x.direction===d))]))},managedResults:sums(closed.filter(h=>h.arm===ARM422)),managedSince:a.since422??null,baseline422:a.base422??null,rejections422:(a.rejected422??[]).slice(-100),evicted422:a.evicted422??0,hypotheses:a.since422?{LONG:ARM422,SHORT:ARM422}:{LONG:'DELAY10_H120',SHORT:'FIRST_OBSERVABLE_H30'},profitProven:false,independentValidation:false,fundingNote:'Unknown; modeled EUR nominal returns, no FX/account conversion; stress adds 10 bps.'};
}
