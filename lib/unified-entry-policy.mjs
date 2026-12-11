// Independent frozen comparison of unified entry routes. Research-only
// controller: automatically selects/revokes a PAPER policy, never publishes
// to the owner topic, changes trading gates, deploys code or places orders.
import {consolidateMaster} from './master-quality.mjs';
import {MEMORY_GROUPS} from '../memory-universe.mjs';
const M=60000,DAY=1440*M,BLOCK=7*DAY,H=15,COST=26,STRESS=10;
export const POLICY='weex-unified-policy-v1';
export const ARMS=['D0','FIB_MASTER','STRUCTURE_FLOW','RETEST_FLOW','RECEIPT_FLOW','BALANCED','ALL_THREE','BALANCED_NEWS_CONTEXT'];
const KEYS=Object.keys(MEMORY_GROUPS).flatMap(g=>['LONG','SHORT'].map(d=>g+'_'+d));
const fresh=t=>({policy:POLICY,epoch:t,slot:t-M,stage:0,days:{},pending:[],lastInput:-1,lastAccepted:{},frozen:{},selected:{},decisions:{},preview:{},conflicts:0});
const phase=(s,t)=>Math.floor((t-s.epoch)/BLOCK);
const positive=x=>Number.isFinite(x)&&x>0;
export function unifiedRoutes(p){
 const a=p.arms??{},receipts=p.receipts??{},sources=p.receiptSources??[],safe=p.session===true&&!p.receiptConflict&&!p.newsConflict;
 const structure=safe&&a.STRUCTURE_PRESSURE===true&&a.FLOW===true;
 const retest=safe&&a.RETEST===true&&a.FLOW===true;
 const receipt=safe&&sources.length>0&&a.FLOW===true&&(sources.includes('RADAR')||a.RECEIPTS===true);
 const balanced=structure||retest||receipt;
 return {D0:true,FIB_MASTER:a.MASTER===true,STRUCTURE_FLOW:structure,RETEST_FLOW:retest,RECEIPT_FLOW:receipt,BALANCED:balanced,ALL_THREE:safe&&sources.includes('RADAR')&&receipts.FORECAST==='ALIGNED'&&receipts.FOLLOWER==='ALIGNED',BALANCED_NEWS_CONTEXT:balanced&&(p.discoveryIds?.length??0)>0};
}
const blank=()=>({expected:0,measured:0,arms:Object.fromEntries(ARMS.map(k=>[k,[0,0,0,0,0,0]]))}); // trades, net, stress, MAE sum, MAE max, positive
function bucket(s,p){return (s.days[Math.floor(p.first/DAY)+'_'+p.stage]??={})[p.key]??=blank();}
function score(p,row){
 const map=new Map();for(const b of row?.closedBars??[])map.set(b.t,map.has(b.t)?null:b);
 const a=Array.from({length:H},(_,i)=>map.get(p.first+i*M));
 if(!a.every((b,i)=>b?.t===p.first+i*M&&[b.o,b.h,b.l,b.c].every(positive)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h)))return null;
 const e=a[0].o,net=10000*p.d*(a.at(-1).c/e-1)-COST,mae=Math.max(0,...a.map(b=>-10000*p.d*((p.d===1?b.l:b.h)/e-1)));
 return [1,net,net-STRESS,mae,mae,Number(net>0)];
}
export function policyMetrics(s,key,stage,arm){
 let expected=0,measured=0,trades=0,net=0,stress=0,mae=0,maxMae=0,positive=0,base=0,baseMae=0,baseN=0,days=0,goodDays=0;
 for(const [k,d] of Object.entries(s.days)){if(!k.endsWith('_'+stage))continue;const b=d[key];if(!b)continue;const a=b.arms[arm],z=b.arms.D0;
 expected+=b.expected;measured+=b.measured;trades+=a[0];net+=a[1];stress+=a[2];mae+=a[3];maxMae=Math.max(maxMae,a[4]);positive+=a[5];base+=z[1];baseMae+=z[3];baseN+=z[0];
 if(a[0])days++;if(a[2]>0&&a[1]>z[1])goodDays++;}
 return {expected,measured,trades,coverage:expected?measured/expected:0,participation:measured?trades/measured:0,days,goodDays,meanNetBps:trades?net/trades:null,meanStressBps:trades?stress/trades:null,advantagePerAnchorBps:measured?(net-base)/measured:null,meanMaeBps:trades?mae/trades:null,baselineMaeBps:baseN?baseMae/baseN:null,maxMaeBps:maxMae,positivePct:trades?100*positive/trades:null};
}
export function qualifies(m,min){return m.trades>=min&&m.days>=3&&m.goodDays>=3&&m.coverage>=.9&&m.participation>=.2&&m.meanStressBps>0&&m.advantagePerAnchorBps>0&&m.meanMaeBps<=m.baselineMaeBps&&m.maxMaeBps<=300;}
export function advancePolicy(s,next,at){
 for(const key of KEYS){
  if(next===1){const ranked=ARMS.slice(1).map(arm=>({arm,...policyMetrics(s,key,0,arm)})).filter(m=>qualifies(m,100)).sort((a,b)=>b.advantagePerAnchorBps-a.advantagePerAnchorBps||a.arm.localeCompare(b.arm));
   s.frozen[key]=ranked[0]?.arm??null;s.decisions[key]={state:ranked.length?'FROZEN':'NO_TRAIN_WINNER',arm:s.frozen[key],at};}
  if(next===2){const arm=s.frozen[key],m=arm?policyMetrics(s,key,1,arm):null;const ok=m&&qualifies(m,60);s.selected[key]=ok?arm:null;s.decisions[key]={state:ok?'PAPER_POLICY_ACTIVE':'HOLDOUT_REJECTED',arm:ok?arm:null,at};}
  if(next===3){const arm=s.selected[key];s.selected[key]=null;s.decisions[key]={state:arm?'MONITOR_ENDED':'NO_ACTIVE_POLICY',arm:arm??null,at};}
 }
}
export function monitorPolicy(s,at){
 if(s.stage!==2)return;
 for(const key of KEYS){const arm=s.selected[key];if(!arm)continue;const m=policyMetrics(s,key,2,arm);
  if(m.maxMaeBps>300||(m.trades>=30&&m.days>=2&&(m.meanStressBps<=0||m.advantagePerAnchorBps<=0||m.coverage<.8))){s.selected[key]=null;s.decisions[key]={state:'PAPER_ROLLBACK',arm,at};for(const [symbol,p] of Object.entries(s.preview))if(p.key===key)delete s.preview[symbol];}
 }
}
export function stepUnifiedPolicy(prior,inputs,rows,slot,now){
 if(prior?.policy===POLICY&&prior.slot>=slot)return prior;
 let s=prior?.policy===POLICY?structuredClone(prior):fresh(slot),by=new Map(rows.map(r=>[r.symbol,r])),pending=[];
 for(const p of s.pending){
  if(slot<p.first+H*M){pending.push(p);continue;}
  const v=score(p,by.get(p.symbol));
  if(!v&&slot<p.first+(H+2)*M){pending.push(p);continue;}
  if(!v)continue;
  const b=bucket(s,p);b.measured++;
  for(const arm of ARMS)if(p.routes[arm]){const a=b.arms[arm];for(const i of [0,1,2,3,5])a[i]+=v[i];a[4]=Math.max(a[4],v[4]);}
 }
 s.pending=pending;
 const next=phase(s,slot);
 while(s.stage<Math.min(next,3)){s.stage++;advancePolicy(s,s.stage,slot);}
 if(next>=3){const previous=s.decisions;s=fresh(slot);s.previous=previous;}
 monitorPolicy(s,slot);
 for(const [symbol,p] of Object.entries(s.preview))if(now>p.expiresAt||!s.selected[p.key])delete s.preview[symbol];
 for(const input of (inputs??[]).filter(Boolean).sort((a,b)=>a.slot-b.slot)){
  if(!Number.isSafeInteger(input.slot)||input.slot<=s.lastInput||input.slot>slot||input.observedAt>now||slot-input.slot>2*M)continue;
  s.lastInput=input.slot;
  const {anchors,conflicts}=consolidateMaster(input);s.conflicts+=conflicts.length;
  for(const symbol of conflicts)delete s.preview[symbol];
  for(const p of anchors){
   if(!p.session||p.first<slot+M||phase(s,p.first)!==s.stage||phase(s,p.first+(H+2)*M)!==s.stage||p.observedAt-(s.lastAccepted[p.symbol]??-Infinity)<30*M||s.pending.some(x=>x.symbol===p.symbol))continue;
   const key=p.group+'_'+(p.d===1?'LONG':'SHORT');if(!KEYS.includes(key))continue;
   const routes=unifiedRoutes(p),x={symbol:p.symbol,d:p.d,first:p.first,key,stage:s.stage,routes};
   bucket(s,x).expected++;s.pending.push(x);s.lastAccepted[p.symbol]=p.observedAt;
   const arm=s.selected[key];
   if(arm&&routes[arm])s.preview[p.symbol]={symbol:p.symbol,key,direction:p.d===1?'LONG':'SHORT',arm,observedAt:p.observedAt,expiresAt:p.observedAt+2*M,state:'PAPER_ONLY',notTrade:true};
  }
 }
 s.slot=slot;return s;
}
export function unifiedPolicySummary(s,now){
 if(!s)return null;
 return {policy:POLICY,phase:['TRAIN','HOLDOUT','MONITOR'][s.stage],epoch:s.epoch,slot:s.slot,pending:s.pending.length,conflicts:s.conflicts,cohorts:KEYS.map(key=>({key,frozen:s.frozen[key]??null,selected:s.selected[key]??null,decision:s.decisions[key]?.state??null,arms:ARMS.map(arm=>({arm,...policyMetrics(s,key,s.stage,arm)}))})),preview:Object.values(s.preview).filter(p=>p.expiresAt>=now&&s.selected[p.key]===p.arm),automaticPaperSelection:true,automaticPaperRollback:true,livePromotion:false,changesLiveSignals:false,ordersSent:0,notTrade:true};
}
