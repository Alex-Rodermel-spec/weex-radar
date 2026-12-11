// Bounded parallel research on authenticated, point-in-time MASTER anchors.
// No orders, live policy, extra network requests or publication side effects.
import {consolidateMaster} from './master-quality.mjs';
import {MEMORY_GROUPS} from '../memory-universe.mjs';
const M=60000,DAY=1440*M,BLOCK=7*DAY,H=15,PATH=30,COST=26,STRESS=10;
export const PRO_POLICY='weex-self-evolution-pro-v1';
export const PRO_ARMS=['D0','D1','D3','D5','D10','D15','PULLBACK','RETEST','RECEIPTS','ALL_THREE','NEWS','MASTER','MASTER_RETEST'];
const KEYS=Object.keys(MEMORY_GROUPS).flatMap(g=>['LONG','SHORT'].map(d=>g+'_'+d));
const pos=v=>Number.isFinite(v)&&v>0;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
const phase=(s,t)=>Math.floor((t-s.epoch)/BLOCK);
const fresh=slot=>({policy:PRO_POLICY,epoch:Math.floor(slot/DAY)*DAY,slot:slot-M,days:{},pending:[],lastInput:-1,lastAccepted:{},frozen:{},selected:{},decisions:{},phase:0,conflicts:0,skippedSession:0,late:0,notTrade:true});
const blank=()=>({expected:0,measured:0,newsKnown:0,newsUnknown:0,arms:PRO_ARMS.map(()=>[0,0,0,0,0])}); // count, net, stressed net, sum MAE, max MAE
function bucket(s,p){const day=String(Math.floor(p.first/DAY));return (s.days[day]??={})[p.key]??=blank();}
function completePath(r,p){const map=new Map();for(const b of r?.closedBars??[])map.set(b.t,map.has(b.t)?null:b);const a=Array.from({length:PATH},(_,i)=>map.get(p.first+i*M));return a.every((b,i)=>valid(b,p.first+i*M))?a:null;}
export function evaluatePro(p,bars){
 if(!Array.isArray(bars)||bars.length!==PATH||!bars.every((b,i)=>valid(b,p.first+i*M)))return null;
 const ref=bars[0].o;
 // Require an observed adverse move and a subsequent closed reclaim before
 // choosing the next minute's open. No search for the best future price.
 let dipped=false,pull=null;
 for(let i=0;i<15;i++){
  const b=bars[i],adverse=p.d===1?b.l:b.h;
  if(10000*p.d*(adverse/ref-1)<=-5)dipped=true;
  if(dipped&&p.d*(b.c-ref)>0){pull=i+1;break;}
 }
 const flags=p.arms??{},receipts=p.receipts??{};
 const delay={D0:0,D1:1,D3:3,D5:5,D10:10,D15:15,PULLBACK:pull,
 RETEST:flags.RETEST?0:null,RECEIPTS:flags.RECEIPTS?0:null,
 ALL_THREE:p.sources?.includes('RADAR')&&receipts.FORECAST==='ALIGNED'&&receipts.FOLLOWER==='ALIGNED'?0:null,
 NEWS:flags.NEWS_ALIGNED?0:null,MASTER:flags.MASTER?0:null,MASTER_RETEST:flags.MASTER_RETEST?0:null};
 return PRO_ARMS.map(k=>{
  const i=delay[k];if(i===null)return [0,0,0,0,0];
  const a=bars.slice(i,i+H),e=a[0].o,net=10000*p.d*(a.at(-1).c/e-1)-COST;
  const mae=Math.max(0,...a.map(b=>-10000*p.d*((p.d===1?b.l:b.h)/e-1)));
  return [1,net,net-STRESS,mae,mae];
 });
}
function totals(s,key,stage,arm){
 const j=PRO_ARMS.indexOf(arm),start=Math.floor(s.epoch/DAY)+stage*7;
 let expected=0,measured=0,trades=0,net=0,stress=0,mae=0,maxMae=0,base=0,baseMae=0,baseCount=0,positiveDays=0,newsKnown=0,newsUnknown=0;
 for(let i=0;i<7;i++){
  const b=s.days[start+i]?.[key];if(!b)continue;
  const a=b.arms[j],z=b.arms[0];expected+=b.expected;measured+=b.measured;newsKnown+=b.newsKnown;newsUnknown+=b.newsUnknown;
  trades+=a[0];net+=a[1];stress+=a[2];mae+=a[3];maxMae=Math.max(maxMae,a[4]);base+=z[1];baseMae+=z[3];baseCount+=z[0];
  if(a[2]>0&&a[1]>z[1])positiveDays++;
 }
 return {expected,measured,coverage:expected?measured/expected:0,trades,net,stress,advantage:net-base,meanMae:trades?mae/trades:null,baselineMae:baseCount?baseMae/baseCount:null,maxMae,positiveDays,newsKnown,newsUnknown};
}
const qualifies=m=>m.trades>=100&&m.coverage>=.9&&m.stress>0&&m.advantage>0&&m.positiveDays>=3&&m.meanMae!==null&&m.baselineMae!==null&&m.meanMae<=m.baselineMae&&m.maxMae<=300;
function advance(s,stage,at){
 for(const key of KEYS){
  if(stage===1){
   const ranked=PRO_ARMS.slice(1).map(arm=>({arm,...totals(s,key,0,arm)})).filter(qualifies).sort((a,b)=>b.advantage-a.advantage||a.arm.localeCompare(b.arm));
   s.frozen[key]=ranked[0]?.arm??null;s.decisions[key]={at,reason:ranked.length?'TRAIN_FROZEN':'NO_TRAIN_WINNER',arm:s.frozen[key]};
  }else if(stage===2){
   const arm=s.frozen[key],m=arm?totals(s,key,1,arm):null;s.selected[key]=m&&qualifies(m)?arm:'D0';s.decisions[key]={at,reason:s.selected[key]!=='D0'?'RESEARCH_SELECTED':'HOLDOUT_REJECTED',arm:s.selected[key],metrics:m};
  }else{
   const arm=s.selected[key]??'D0',m=totals(s,key,2,arm);s.decisions[key]={at,reason:arm!=='D0'&&qualifies(m)?'MONITOR_PASSED':arm!=='D0'?'RESEARCH_ROLLBACK':'NO_CHALLENGER',arm,metrics:m};
  }
 }
}
export function stepPro(prior,inputs,rows,slot,now){
 if(prior?.policy===PRO_POLICY&&prior.slot>=slot)return prior;
 let s=prior?.policy===PRO_POLICY?structuredClone(prior):fresh(slot);
 const by=new Map(rows.map(r=>[r.symbol,r])),pending=[];
 for(const p of s.pending){
  if(slot<p.first+PATH*M){pending.push(p);continue;}
  const a=completePath(by.get(p.symbol),p);
  if(!a&&slot<p.first+(PATH+2)*M){pending.push(p);continue;}
  if(!a)continue;
  const b=bucket(s,p),out=evaluatePro(p,a);b.measured++;
  for(let i=0;i<out.length;i++){const m=b.arms[i],v=out[i];for(let j=0;j<4;j++)m[j]+=v[j];m[4]=Math.max(m[4],v[4]);}
 }
 s.pending=pending;
 let next=phase(s,slot);
 while(s.phase<Math.min(next,3)){s.phase++;advance(s,s.phase,slot);}
 if(next>=3){const previous=s.decisions;s=fresh(slot);s.previous=previous;next=0;}
 for(const input of (inputs??[]).filter(Boolean).sort((a,b)=>a.slot-b.slot)){
  if(!Number.isSafeInteger(input.slot)||input.slot<=s.lastInput||input.slot>slot||input.observedAt>now||slot-input.slot>2*M)continue;
  s.lastInput=input.slot;
  const {anchors,conflicts}=consolidateMaster(input);s.conflicts+=conflicts.length;
  for(const p of anchors){
   if(!p.session){s.skippedSession++;continue;}
   if(p.first<slot+M){s.late++;continue;}
   if(phase(s,p.first)!==s.phase||phase(s,p.first+(PATH+2)*M)!==s.phase)continue;
   if(p.observedAt-(s.lastAccepted[p.symbol]??-Infinity)<PATH*M||s.pending.some(x=>x.symbol===p.symbol))continue;
   const key=p.group+'_'+(p.d===1?'LONG':'SHORT');if(!KEYS.includes(key))continue;
   const x={...p,key};const b=bucket(s,x);b.expected++;
   if(['EDITORIAL_ALIGNED','EDITORIAL_CONFLICT','MIXED'].includes(p.news))b.newsKnown++;else b.newsUnknown++;
   s.pending.push(x);s.lastAccepted[p.symbol]=p.observedAt;
  }
 }
 s.slot=slot;return s;
}
export function proSummary(s){
 if(!s)return null;
 return {policy:PRO_POLICY,slot:s.slot,epoch:s.epoch,phase:['TRAIN','HOLDOUT','MONITOR'][s.phase],pending:s.pending.length,conflicts:s.conflicts,late:s.late,skippedSession:s.skippedSession,cohorts:Object.fromEntries(KEYS.map(key=>[key,{selected:s.selected[key]??'D0',frozen:s.frozen[key]??null,metrics:Object.fromEntries(PRO_ARMS.map(arm=>[arm,totals(s,key,s.phase,arm)])),decision:s.decisions[key]??null}])),notTrade:true,changesLiveSignals:false,ordersSent:0};
}
