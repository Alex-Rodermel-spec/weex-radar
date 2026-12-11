// #315: all eligible candidates + capital-constrained parallel paper portfolio.
// Fork existing five paper accounts, never replenish. No real orders or alerts.
import {consolidateMaster} from './master-quality.mjs';
import {entryReasons,riskPlan} from './auto-trader-72h.mjs';
import {unifiedRoutes} from './unified-entry-policy.mjs';
import {replayProtection} from './entry-exit-study.mjs';
import {MEMORY_SYMBOLS} from '../memory-universe.mjs';
const M=60000,DAY=1440*M,H=15,LEV=[2,5,10,20,50],ARMS=['BASE','BREAK_EVEN','TRAIL_HALF'],POLICY='weex-all-signals-v1',SEED='all-signals/v1/started.json';
const pos=x=>Number.isFinite(x)&&x>0,round=x=>Math.round(x*1e6)/1e6;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
const side=d=>d===1?'LONG':'SHORT',id=p=>p.symbol+'/'+p.first+'/'+side(p.d);
function mapBars(r){const m=new Map();for(const b of r?.closedBars??[])m.set(b.t,m.has(b.t)?null:b);return m;}
const day=(s,t)=>String(Math.max(0,Math.min(2,Math.floor((t-s.startAt)/DAY))));
const daily=(s,a,t)=>a.days[day(s,t)]??=( {opened:0,closed:0,net:0} );
const blank=()=>({n:0,net:0,netBps:0,stress:0,wins:0,missing:0,paired:0,pairedLift:0,better:0,worse:0});
const stat=(s,p,arm)=>s.stats[p.leverage+'/'+arm]??=blank();
const push=(a,v)=>{a.push(v);if(a.length>30)a.shift();};
const count=(o,k)=>o[k]=(o[k]??0)+1;
function makePlan(p,leverage,spread,remaining=.5){const r=riskPlan(leverage,spread,remaining);return r?{...r,symbol:p.symbol,d:p.d,first:p.first,observedAt:p.observedAt,leverage,route:unifiedRoutes(p).ALL_THREE?'ALL_THREE':'BALANCED'}:null;}
function freezeEntry(p,entry){Object.assign(p,{entry,stopPrice:entry*(1-p.d*p.stop),takePrice:entry*(1+p.d*p.take),liqPrice:entry*(1-p.d*p.liquidation)});}
function evaluate(p,map,slot,arm){
 // Entry may only be recognized during the existing 3-minute grace.
 if(slot<p.first+M)return {state:'PENDING'};
 if(!pos(p.entry)){
  const b=map?.get(p.first);
  if(!valid(b,p.first)||slot>p.first+3*M)return {state:slot>=p.first+3*M?'ENTRY_MISSING':'PENDING'};
  freezeEntry(p,b.o);
 }
 const bars=[];let gap=null;
 for(let t=p.first;t<Math.min(slot,p.first+H*M);t+=M){const b=map?.get(t);if(!valid(b,t)){gap=t;break;}bars.push(b);}
 const result=replayProtection(p,bars,arm);
 if(result)return {state:'CLOSED',...result,netEur:round(result.netEur)};
 if(gap!==null&&slot>=gap+3*M)return {state:'EXIT_MISSING'};
 const b=bars.at(-1);
 return {state:'OPEN',mark:b?.c??null,markAt:b?b.t+M:null};
}
function reserve(a){const xs=[...Object.values(a.active),...Object.values(a.unresolved)];return {margin:xs.reduce((n,p)=>n+p.margin,0),risk:xs.reduce((n,p)=>n+p.budget,0),count:xs.length};}
export function forkPortfolio(trial,slot){
 if(trial?.state!=='RUNNING'||trial.accounts?.length!==5||!Number.isSafeInteger(trial.startAt)||!Number.isSafeInteger(trial.endAt)||slot>=trial.endAt)return null;
 const s={policy:POLICY,since:slot,startAt:trial.startAt,endAt:trial.endAt,slot:slot-M,lastInput:-1,cycles:0,missingCycles:0,eligible:0,rejected:0,conflicts:0,duplicates:0,admitted:0,filled:0,finished:0,missing:0,riskUnavailable:0,research:{},lastSymbol:{},stats:{},groups:{},recent:[],peakConcurrent:0,peakNotionalEur:0,peakPlannedRiskEur:0,accounts:[]};
 for(const a of trial.accounts){
  if(!LEV.includes(a.leverage)||!Number.isFinite(a.balance)||!Number.isFinite(a.peak))return null;
  const x={leverage:a.leverage,balance:a.balance,carryBalance:a.balance,peak:a.peak,maxDrawdown:a.maxDrawdown??0,days:structuredClone(a.days??{}),carryTrades:a.history?.length??0,closed:0,wins:0,losses:0,active:{},unresolved:{},skips:{},halt:a.halt??null,recent:[]};
  for(const p of [a.position,a.pending].filter(Boolean)){const q={...structuredClone(p),leverage:a.leverage,entered:!!p.entry};x.active[id(q)]=q;}
  if(a.unresolvedPosition){const q={...structuredClone(a.unresolvedPosition),leverage:a.leverage};x.unresolved[id(q)]=q;}
  if((a.unresolved??0)>0&&!a.unresolvedPosition)x.halt='PRIOR_UNRESOLVED';
  s.accounts.push(x);
 }
 return s;
}
function closeAccount(s,a,p,v,k){
 a.balance=round(a.balance+v.netEur);a.peak=Math.max(a.peak,a.balance);a.maxDrawdown=Math.max(a.maxDrawdown,a.peak-a.balance);
 const d=daily(s,a,v.exitAt);d.closed++;d.net=round(d.net+v.netEur);
 a.closed++;a.wins+=Number(v.netEur>0);a.losses+=Number(v.netEur<0);
 push(a.recent,{symbol:p.symbol,direction:side(p.d),first:p.first,entry:p.entry,exitAt:v.exitAt,reason:v.reason,netEur:v.netEur,notional:p.notional});
 delete a.active[k];if(a.balance<=45||a.peak-a.balance>=5)a.halt='TOTAL_LOSS_LIMIT';
}
function processPortfolio(s,maps,slot){
 for(const a of s.accounts)for(const [k,p] of Object.entries(a.active)){
  const v=evaluate(p,maps.get(p.symbol),slot,'BASE');
  if(pos(p.entry)&&!p.entered){p.entered=true;daily(s,a,p.first).opened++;}
  if(v.state==='CLOSED')closeAccount(s,a,p,v,k);
  else if(v.state==='ENTRY_MISSING'){delete a.active[k];count(a.skips,v.state);}
  else if(v.state==='EXIT_MISSING'){a.unresolved[k]=p;delete a.active[k];a.halt='MISSING_EXIT_PATH';count(a.skips,v.state);}
  else if(v.state==='OPEN'){p.lastMark=v.mark;p.lastMarkAt=v.markAt;}
 }
}
function allocate(s,a,p,row){
 if(a.halt){count(a.skips,a.halt);return;}
 if(Object.values(a.active).some(x=>x.symbol===p.symbol)||Object.values(a.unresolved).some(x=>x.symbol===p.symbol)){count(a.skips,'SYMBOL_ALREADY_ACTIVE');return;}
 const r=reserve(a),d=daily(s,a,p.first);
 if(d.opened+Object.values(a.active).filter(x=>!x.entered&&day(s,x.first)===day(s,p.first)).length>=20){count(a.skips,'DAILY_TRADE_LIMIT');return;}
 const remaining=Math.min(.5,2+d.net-r.risk,5+a.balance-50-r.risk,5+a.balance-a.peak-r.risk);
 const q=makePlan(p,a.leverage,row.book.spreadBps,remaining);
 if(!q){count(a.skips,'RISK_OR_COST_LIMIT');return;}
 const opened=Object.values(a.active).filter(x=>x.entered);
 if(opened.some(x=>!pos(x.lastMark)||!Number.isFinite(x.lastMarkAt)||s.slot+M-x.lastMarkAt>3*M)){count(a.skips,'STALE_OPEN_MARK');return;}
 const unrealized=opened.reduce((n,x)=>n+Math.max(-x.margin,x.notional*(x.d*(x.lastMark/x.entry-1)-x.cost)),0);
 if(Math.min(a.balance,a.balance+unrealized)-r.margin+1e-8<q.margin){count(a.skips,'FREE_MARGIN');return;}
 q.entered=false;a.active[id(q)]=q;
}
function processResearch(s,maps,slot){
 for(const [k,g] of Object.entries(s.research)){
  const map=maps.get(g.symbol),group=s.groups[g.group+'/'+side(g.d)];
  if(slot<g.first+M)continue;
  if(!g.entry){
   const b=map?.get(g.first);
   if(!valid(b,g.first)||slot>g.first+3*M){
    if(slot<g.first+3*M)continue;
    s.missing++;group.missing++;for(const p of g.plans)for(const arm of ARMS)stat(s,p,arm).missing++;delete s.research[k];continue;
   }
   g.entry=b.o;s.filled++;group.filled++;for(const p of g.plans)freezeEntry(p,b.o);
  }
  for(const p of g.plans)for(const arm of ARMS){
   if(p.outcomes[arm])continue;const v=evaluate(p,map,slot,arm);
   if(v.state==='CLOSED'||v.state==='EXIT_MISSING')p.outcomes[arm]=v;
  }
  if(!g.plans.every(p=>ARMS.every(a=>p.outcomes[a])))continue;
  let incomplete=false;
  for(const p of g.plans)for(const arm of ARMS){
   const v=p.outcomes[arm],z=stat(s,p,arm),base=p.outcomes.BASE;
   if(v.state!=='CLOSED'){z.missing++;incomplete=true;continue;}
   z.n++;z.net+=v.netEur;z.netBps+=10000*v.netEur/p.notional;z.stress+=v.netEur-p.notional*.001;z.wins+=Number(v.netEur>0);
   if(arm!=='BASE'&&base.state==='CLOSED'){z.paired++;z.pairedLift+=v.netEur-base.netEur;z.better+=Number(v.netEur>base.netEur+1e-6);z.worse+=Number(v.netEur<base.netEur-1e-6);}
  }
  if(incomplete){s.missing++;group.missing++;}else{s.finished++;group.finished++;}
  const x=g.plans.find(p=>p.leverage===20)??g.plans[0];
  push(s.recent,{symbol:g.symbol,direction:side(g.d),first:g.first,entry:g.entry,leverage:x.leverage,outcomes:Object.fromEntries(ARMS.map(a=>[a,x.outcomes[a]]))});
  delete s.research[k];
 }
}
export function stepAllSignals(prior,trial,inputs,rows,slot,now){
 if(prior?.state==='CHECKPOINT_LOST'||prior?.slot>=slot)return prior;
 const s=prior?.policy===POLICY?structuredClone(prior):forkPortfolio(trial,slot);
 if(!s)return null;
 s.cycles++;s.missingCycles+=Math.max(0,(slot-s.slot)/M-1);
 const by=new Map(rows.map(r=>[r.symbol,r])),maps=new Map(rows.map(r=>[r.symbol,mapBars(r)]));
 processPortfolio(s,maps,slot);processResearch(s,maps,slot);
 for(const input of (inputs??[]).filter(Boolean).sort((a,b)=>a.slot-b.slot)){
  if(slot>=s.endAt||!Number.isSafeInteger(input.slot)||input.slot<=s.lastInput||input.slot<s.since||input.slot>slot||input.observedAt>now||slot-input.slot>2*M)continue;s.lastInput=input.slot;
  const {anchors,conflicts}=consolidateMaster(input);s.conflicts+=conflicts.length;
  // Same ranking only for deterministic capital allocation; no top-N limit.
  const sorted=anchors.sort((a,b)=>Number(unifiedRoutes(b).ALL_THREE)-Number(unifiedRoutes(a).ALL_THREE)||a.symbol.localeCompare(b.symbol));
  for(const p of sorted){
   const row=by.get(p.symbol),reasons=entryReasons(p,row,slot,now,s.endAt);
   if(reasons.length||row.book.spreadBps<0){s.rejected++;continue;}s.eligible++;
   // Same-market overlapping repeats are one opportunity, not independent samples.
   if(p.first<(s.lastSymbol[p.symbol]??0)||Object.values(s.research).some(g=>g.symbol===p.symbol)){s.duplicates++;continue;}
   const plans=LEV.map(lev=>makePlan(p,lev,row.book.spreadBps)).filter(Boolean).map(q=>({...q,outcomes:{}}));
   if(!plans.length){s.riskUnavailable++;continue;}
   s.lastSymbol[p.symbol]=p.first+H*M;
   const g={symbol:p.symbol,group:p.group,d:p.d,first:p.first,plans};s.research[id(g)]=g;s.admitted++;
   (s.groups[g.group+'/'+side(g.d)]??={admitted:0,filled:0,finished:0,missing:0}).admitted++;
   for(const a of s.accounts)allocate(s,a,p,row);
  }
 }
 const active=Object.values(s.research).length;s.peakConcurrent=Math.max(s.peakConcurrent,active);
 const ps=s.accounts.flatMap(a=>Object.values(a.active));s.peakNotionalEur=Math.max(s.peakNotionalEur,ps.reduce((n,p)=>n+p.notional,0));s.peakPlannedRiskEur=Math.max(s.peakPlannedRiskEur,ps.reduce((n,p)=>n+p.budget,0));
 s.slot=slot;s.state=slot<s.endAt?'RUNNING':active||ps.length?'FINALIZING':s.accounts.some(a=>Object.keys(a.unresolved).length)||s.missing?'FINISHED_INCOMPLETE':'FINISHED';return s;
}
export async function runAllSignals(prior,trial,inputs,rows,slot,now,{read,write}){
 if(prior?.policy===POLICY)return stepAllSignals(prior,trial,inputs,rows,slot,now);
 const s=forkPortfolio(trial,slot);if(!s)return null;
 // One immutable marker, no replenishment or silent restart after a lost state.
 try{const b=await read(SEED,{access:'private'});if(b?.stream)return {policy:POLICY,state:'CHECKPOINT_LOST',slot};
  await write(SEED,JSON.stringify({policy:POLICY,since:slot,startAt:s.startAt,endAt:s.endAt}),{access:'private',allowOverwrite:false,addRandomSuffix:false,contentType:'application/json'});
  return stepAllSignals(s,trial,inputs,rows,slot,now);
 }catch{return {policy:POLICY,state:'CHECKPOINT_LOST',slot};}
}
export function allSignalsView(s,now){
 if(!s)return null;
 if(s.state==='CHECKPOINT_LOST')return {policy:POLICY,state:s.state,slot:s.slot,notTrade:true,ordersSent:0};
 const accounts=s.accounts.map(a=>{
  const r=reserve(a),positions=Object.values(a.active).map(p=>{const fresh=pos(p.lastMark)&&Number.isFinite(p.lastMarkAt)&&now-p.lastMarkAt<=3*M&&p.lastMarkAt<=now;return {symbol:p.symbol,direction:side(p.d),entryAt:p.first,entry:p.entry??null,margin:p.margin,notional:p.notional,plannedRisk:p.budget,mark:fresh?p.lastMark:null,markAt:p.lastMarkAt??null,netEur:pos(p.entry)&&fresh?Math.max(-p.margin,p.notional*(p.d*(p.lastMark/p.entry-1)-p.cost)):null,state:p.entered?'OPEN':'PENDING'};});
  const unknown=Object.keys(a.unresolved).length>0||a.halt==='PRIOR_UNRESOLVED'||positions.some(p=>p.state==='OPEN'&&p.netEur===null);
  const pnl=unknown?null:positions.reduce((n,p)=>n+(p.netEur??0),0),equity=pnl===null?null:a.balance+pnl;
  return {leverage:a.leverage,carryBalance:a.carryBalance,balance:a.balance,net:a.balance-50,closed:a.carryTrades+a.closed,newClosed:a.closed,wins:a.wins,losses:a.losses,reservedMargin:r.margin,reservedRisk:r.risk,freeMargin:equity===null?null:Math.max(0,Math.min(a.balance,equity)-r.margin),unrealized:pnl,equity,halt:a.halt,unresolved:Object.keys(a.unresolved).length,positions,skips:a.skips,recent:a.recent};
 });
 const sum=k=>accounts.some(a=>a[k]===null)?null:accounts.reduce((n,a)=>n+a[k],0);
 return {policy:POLICY,state:s.state,since:s.since,startAt:s.startAt,endAt:s.endAt,slot:s.slot,notTrade:true,ordersSent:0,initialEur:250,carryEur:sum('carryBalance'),balance:sum('balance'),net:sum('balance')-250,equity:sum('equity'),unrealized:sum('unrealized'),reservedMargin:sum('reservedMargin'),freeMargin:sum('freeMargin'),reservedRisk:sum('reservedRisk'),accounts,cycles:s.cycles,missingCycles:s.missingCycles,research:{eligible:s.eligible,rejected:s.rejected,conflicts:s.conflicts,duplicates:s.duplicates,admitted:s.admitted,filled:s.filled,finished:s.finished,missing:s.missing,riskUnavailable:s.riskUnavailable,pending:Object.values(s.research).length,peakConcurrent:s.peakConcurrent,groups:s.groups,stats:Object.entries(s.stats).map(([key,z])=>({key,...z,meanNetBps:z.n?z.netBps/z.n:null})),recent:s.recent,active:Object.values(s.research).map(g=>({symbol:g.symbol,direction:side(g.d),first:g.first,entry:g.entry??null}))},peakNotionalEur:s.peakNotionalEur,peakPlannedRiskEur:s.peakPlannedRiskEur,notes:'Alternative fork of original five 50 EUR accounts, carries realized balance and exposure; never add balances together. All eligible non-overlapping symbols studied independently without portfolio limits; research totals are not portfolio profit. Portfolio keeps margin and planned daily/total risk limits and original bracket; gap/liquidation may exceed budget. No actual fees, funding or fills. Protection variants research only.'};
}
