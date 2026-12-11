// Fixed 72h PAPER-only pilot. Uses previously observed unified research anchors
// and future closed WEEX minute bars, no authenticated exchange or order API.
import {consolidateMaster} from './master-quality.mjs';
import {unifiedRoutes} from './unified-entry-policy.mjs';
const M=60000,DAY=1440*M,H=15,LEV=[2,5,10,20,50],CAP=50,MARGIN=5,RISK=.5,DAILY=2,TOTAL=5,MAX_DAILY=20;
export const AUTO_POLICY='weex-auto-trader-72h-v1';
// X50 uses a smaller paper stake so the same EUR risk budget leaves room for costs and a stop.
export const marginFor=leverage=>leverage===50?1.8:MARGIN;
const positive=x=>Number.isFinite(x)&&x>0;
const round=x=>Math.round(x*1e6)/1e6;
const seedPath='auto-trader-72h/v1/started.json';
const validBar=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(positive)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
export function createAutoTrial(slot){
 return {policy:AUTO_POLICY,startAt:slot,endAt:slot+3*DAY,slot:slot-M,state:'RUNNING',lastInput:-1,cycles:0,missingCycles:0,opportunities:0,conflicts:0,accounts:LEV.map(leverage=>({leverage,balance:CAP,peak:CAP,maxDrawdown:0,position:null,pending:null,history:[],days:{},skips:{},unresolved:0,halt:null}))};
}
const dayOf=(s,t)=>String(Math.max(0,Math.min(2,Math.floor((t-s.startAt)/DAY))));
const bucket=(a,day)=>a.days[day]??(a.days[day]={opened:0,closed:0,net:0});
const skip=(a,k)=>a.skips[k]=(a.skips[k]??0)+1;
const positionMargin=p=>positive(p.margin)?p.margin:MARGIN; // old saved positions retain their original stake
const netAt=(p,price)=>Math.max(-positionMargin(p),p.notional*(p.d*(price/p.entry-1)-p.cost));
export function riskPlan(leverage,spreadBps,remaining=RISK){
 if(!LEV.includes(leverage)||!Number.isFinite(spreadBps)||spreadBps<0||spreadBps>20||!positive(remaining))return null;
 const margin=marginFor(leverage),notional=margin*leverage,cost=Math.max(26,22+spreadBps)/10000;
 const budget=Math.min(RISK,remaining),stop=budget/notional-cost;
 // At least 10 bps market movement allowance; no zero-distance stop.
 if(stop<.001)return null;
 const liquidation=Math.max(.001,1/leverage-.005-cost);
 if(stop>=liquidation)return null;
 return {margin,notional,cost,budget,stop,take:1.5*budget/notional+cost,liquidation};
}
function stopReason(a,s,t){
 if(a.halt)return a.halt;
 if(a.balance<=CAP-TOTAL||a.balance<=a.peak-TOTAL)return 'TOTAL_LOSS_LIMIT';
 if(a.balance<marginFor(a.leverage))return 'INSUFFICIENT_BALANCE';
 const b=bucket(a,dayOf(s,t));if(b.net<=-DAILY)return 'DAILY_LOSS_LIMIT';
 if(b.opened>=MAX_DAILY)return 'DAILY_TRADE_LIMIT';
 return null;
}
function close(a,s,p,b,price,why){
 const net=round(why==='LIQUIDATION_PROXY'?-positionMargin(p):netAt(p,price)),t=b.t+M;
 a.balance=round(a.balance+net);a.peak=Math.max(a.peak,a.balance);a.maxDrawdown=Math.max(a.maxDrawdown,a.peak-a.balance);
 const d=bucket(a,dayOf(s,t));d.closed++;d.net=round(d.net+net);
 a.history.push({symbol:p.symbol,direction:p.d===1?'LONG':'SHORT',entryAt:p.first,exitAt:t,entryPrice:p.entry,exitPrice:price,netEur:net,reason:why,marginEur:positionMargin(p),notionalEur:p.notional,modeledCostEur:round(p.notional*p.cost),route:p.route,signalAt:p.observedAt});
 a.position=null;
 if(a.balance<=CAP-TOTAL||a.maxDrawdown>=TOTAL)a.halt='TOTAL_LOSS_LIMIT';
}
function processAccount(a,s,rows,slot){
 const p0=a.pending??a.position;if(!p0)return;
 const row=rows.get(p0.symbol),map=new Map();for(const b of row?.closedBars??[])map.set(b.t,map.has(b.t)?null:b);
 if(a.pending&&slot>=a.pending.first+M){
  const q=a.pending,b=map.get(q.first);
  if(!validBar(b,q.first)){
   if(slot>=q.first+3*M){a.pending=null;skip(a,'ENTRY_BAR_MISSING');}
   return;
  }
  if(slot>q.first+3*M||q.first>=s.endAt){a.pending=null;skip(a,'ENTRY_STALE');return;}
  a.position={...q,entry:b.o,next:q.first,stopPrice:b.o*(1-q.d*q.stop),takePrice:b.o*(1+q.d*q.take),liqPrice:b.o*(1-q.d*q.liquidation)};
  a.pending=null;bucket(a,dayOf(s,q.first)).opened++;
 }
 const p=a.position;if(!p)return;
 const last=Math.min(slot,p.first+H*M,s.endAt);
 for(let t=p.next;t<last;t+=M){
  const b=map.get(t);
  if(!validBar(b,t)){
   // No fictitious fills across gaps. Stop account and preserve unresolved exposure
   // after 3 minutes; may recover contiguous bars during grace period.
   if(slot>=t+3*M){a.unresolved++;a.halt='MISSING_EXIT_PATH';a.position=null;a.unresolvedPosition=p;}
   return;
  }
  const adverse=p.d===1?b.l:b.h,favorable=p.d===1?b.h:b.l;
  // Conservative candle model: liquidation proxy if extreme crosses it;
  // otherwise STOP before TAKE on ambiguous intrabar ordering, gap at open.
  if(p.d*(adverse-p.liqPrice)<=0){close(a,s,p,b,p.liqPrice,'LIQUIDATION_PROXY');return;}
  if(p.d*(adverse-p.stopPrice)<=0){close(a,s,p,b,p.d*(b.o-p.stopPrice)<0?b.o:p.stopPrice,'STOP');return;}
  if(p.d*(favorable-p.takePrice)>=0){close(a,s,p,b,p.takePrice,'TAKE');return;}
  if(t+M>=p.first+H*M||t+M>=s.endAt){close(a,s,p,b,b.c,'TIME');return;}
  p.next=t+M;p.lastMark=b.c;p.lastMarkAt=t+M;
 }
}
export function stepAutoTrial(prior,inputs,rows,slot,now){
 if(!prior||prior.policy!==AUTO_POLICY||prior.slot>=slot)return prior;
 const s=structuredClone(prior);if(['FINISHED','FINISHED_INCOMPLETE','CHECKPOINT_LOST'].includes(s.state))return s;
 if(!Number.isSafeInteger(s.x50MarginAdjustedAt))s.x50MarginAdjustedAt=slot;
 s.missingCycles+=Math.max(0,(slot-Math.max(s.slot,s.startAt-M))/M-1);s.cycles++;
 const by=new Map(rows.map(r=>[r.symbol,r]));
 for(const a of s.accounts)processAccount(a,s,by,slot);
 if(slot>=s.endAt){
  for(const a of s.accounts){if(a.pending){a.pending=null;skip(a,'PILOT_ENDED');}if(a.position&&slot>=s.endAt+3*M){a.unresolved++;a.unresolvedPosition=a.position;a.position=null;a.halt='MISSING_EXIT_PATH';}}
  s.state=s.accounts.some(a=>a.position)?'FINALIZING':s.accounts.some(a=>a.unresolved)?'FINISHED_INCOMPLETE':'FINISHED';s.slot=slot;return s;
 }
 for(const input of (inputs??[]).filter(Boolean).sort((a,b)=>a.slot-b.slot)){
  if(!Number.isSafeInteger(input.slot)||input.slot<=s.lastInput||input.slot<s.startAt||input.slot>slot||input.observedAt>now||slot-input.slot>2*M)continue;
  s.lastInput=input.slot;
  const {anchors,conflicts}=consolidateMaster(input);s.conflicts+=conflicts.length;
  const eligible=anchors.filter(p=>{
   const r=unifiedRoutes(p),row=by.get(p.symbol);
   return (r.BALANCED||r.ALL_THREE)&&p.first>=slot+M&&p.first>now&&p.first+H*M<=s.endAt&&row?.sessionPreference==='IN_MODEL_SESSION'&&Number.isFinite(row.book?.spreadBps)&&row.book.spreadBps<=20&&row.at<=now&&now-row.at<=M;
  }).sort((a,b)=>Number(unifiedRoutes(b).ALL_THREE)-Number(unifiedRoutes(a).ALL_THREE)||a.symbol.localeCompare(b.symbol));
  const p=eligible[0];if(!p)continue;
  s.opportunities++;
  for(const a of s.accounts){
   if(a.position||a.pending){skip(a,'BUSY');continue;}
   const blocked=stopReason(a,s,p.first);if(blocked){skip(a,blocked);continue;}
   const day=bucket(a,dayOf(s,p.first)),remaining=Math.min(RISK,DAILY+day.net,TOTAL+a.balance-CAP,TOTAL+a.balance-a.peak);
   const plan=riskPlan(a.leverage,by.get(p.symbol).book.spreadBps,remaining);
   if(!plan){skip(a,'COST_OR_STOP_RISK');continue;}
   a.pending={...plan,symbol:p.symbol,d:p.d,first:p.first,observedAt:p.observedAt,route:unifiedRoutes(p).ALL_THREE?'ALL_THREE':'BALANCED'};
  }
 }
 s.slot=slot;return s;
}
export async function runAutoTrial(prior,inputs,rows,slot,now,{read,write}){
 if(prior?.policy===AUTO_POLICY)return stepAutoTrial(prior,inputs,rows,slot,now);
 // Immutable start marker: a lost checkpoint must NEVER replenish accounts.
 try{
  const existing=await read(seedPath,{access:'private'});
  if(existing?.stream)return {policy:AUTO_POLICY,state:'CHECKPOINT_LOST',slot,notTrade:true};
  const s=createAutoTrial(slot);
  await write(seedPath,JSON.stringify({policy:AUTO_POLICY,startAt:s.startAt,endAt:s.endAt}),{access:'private',allowOverwrite:false,addRandomSuffix:false,contentType:'application/json'});
  return stepAutoTrial(s,inputs,rows,slot,now);
 }catch{return {policy:AUTO_POLICY,state:'CHECKPOINT_LOST',slot,notTrade:true};}
}
export function autoTrialSummary(s){
 if(!s)return null;
 const base={policy:AUTO_POLICY,state:s.state,startAt:s.startAt??null,endAt:s.endAt??null,slot:s.slot,notTrade:true,ordersSent:0,realOrders:false,signalPolicy:'BALANCED_OR_ALL_THREE',initialEur:CAP,marginEur:MARGIN,x50MarginEur:marginFor(50),x50MarginAdjustedAt:s.x50MarginAdjustedAt??null,maxRiskEur:RISK,dailyLossEur:DAILY,totalLossEur:TOTAL,maxDaily:MAX_DAILY,holdMinutes:H,cycles:s.cycles??0,missingCycles:s.missingCycles??0,opportunities:s.opportunities??0,conflicts:s.conflicts??0,model:'Minute OHLC; next-open entry; conservative intrabar exit; model 26+ bps costs; proxy liquidation; no funding, exchange size/mark-price or actual fills validation.'};
 return {...base,accounts:(s.accounts??[]).map(a=>({leverage:a.leverage,marginEur:marginFor(a.leverage),notionalEur:marginFor(a.leverage)*a.leverage,balance:round(a.balance),net:round(a.balance-CAP),maxDrawdown:round(a.maxDrawdown),trades:a.history.length,wins:a.history.filter(x=>x.netEur>0).length,losses:a.history.filter(x=>x.netEur<0).length,unresolved:a.unresolved,halt:a.halt,blocked:riskPlan(a.leverage,0)?null:'COST_OR_STOP_RISK',days:a.days,skips:a.skips,position:a.position?{symbol:a.position.symbol,direction:a.position.d===1?'LONG':'SHORT',marginEur:positionMargin(a.position),notionalEur:a.position.notional,entry:a.position.entry,entryAt:a.position.first,mark:a.position.lastMark??null,markAt:a.position.lastMarkAt??null}:null,pending:a.pending?{symbol:a.pending.symbol,direction:a.pending.d===1?'LONG':'SHORT',marginEur:positionMargin(a.pending),notionalEur:a.pending.notional,entryAt:a.pending.first}:null,history:a.history}))};
}
