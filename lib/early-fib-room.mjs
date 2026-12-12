// Prospective early/standard confirmation comparison, no orders or portfolio changes.
import {scenarioAggregate,scenarioPivots,localStructureDiagnosis} from './video-scenario-study.mjs';
const M=60000,H=15,POLICY='early-fib-room-v1',ARMS=['R2','R1','R1_FIB30','R1_FIB60','R1_FIB240','R1_NET_ROOM'];
const pos=x=>Number.isFinite(x)&&x>0;
const inc=(x,k)=>x[k]=(x[k]??0)+1;
const blank=()=>({expected:0,missing:0,unknown:0,measured:0,skipped:0,entered:0,wins:0,sum:0,stress:0,paired:0,lift:0});
export function fibDecision(z,d,slot){
 if(z?.slot!==slot||!['TOUCHED','WAIT_PULLBACK','INVALIDATED','EXPIRED'].includes(z.state)||![1,-1].includes(z.d))return null;
 return z.state==='TOUCHED'&&z.d===d&&Number.isSafeInteger(z.touchAt)&&z.touchAt<slot&&slot-z.touchAt<=15*M;
}
export function netRoom(p,entry){
 if(!pos(entry)||!pos(p.stop)||!pos(p.target)||!Number.isFinite(p.cost)||p.cost<0)return null;
 const risk=10000*p.d*(1-p.stop/entry),reward=10000*p.d*(p.target/entry-1);
 return risk>0&&reward>0&&reward-p.cost>=risk+p.cost;
}
export function earlyCandidates(row,slot,now){
 if(row?.sessionPreference!=='IN_MODEL_SESSION'||row.live?.time!==slot||!Number.isFinite(row.at)||row.at>now||now-row.at>30000||now<slot||now>=slot+M)return [];
 const spread=row.book?.spreadBps;if(!Number.isFinite(spread)||spread<0||spread>20)return [];
 const out=[];
 for(const n of [1,3,5]){
  if(slot%(n*M))continue;
  const bars=scenarioAggregate(row.closedBars??[],1,n,slot).slice(-60);
  for(const d of [1,-1]){
   const r1=localStructureDiagnosis(bars,n,slot,d,1).hit,r2=localStructureDiagnosis(bars,n,slot,d,2).hit;
   if(!r1&&!r2)continue;
   const close=bars.at(-1).c;
   // Freeze all price levels before the prospective fill. Never select targets from future bars.
   const pivots=scenarioPivots(bars,n,slot-n*M,1);
   const targetKind=d===1?'H':'L',stopKind=d===1?'L':'H';
   const targets=pivots.filter(p=>p.kind===targetKind&&d*(p.price-close)>0).map(p=>p.price);
   const target=targets.length?(d===1?Math.min(...targets):Math.max(...targets)):null;
   const stop=pivots.filter(p=>p.kind===stopKind&&d*(close-p.price)>0).at(-1)?.price??null;
   const arms={R2:!!r2,R1:!!r1};
   for(const tf of [30,60,240])arms['R1_FIB'+tf]=r1?fibDecision(row.fib?.[tf],d,slot):false;
   out.push({id:[row.symbol,n,d,slot].join('/'),symbol:row.symbol,key:[row.group??'UNKNOWN',n+'M',d===1?'LONG':'SHORT'].join('/'),d,n,slot,first:Math.ceil(now/M)*M+M,cost:26+spread,stop,target,arms,pivotKnownAt1:r1?.pivotKnownAt??null,pivotKnownAt2:r2?.pivotKnownAt??null,fibStates:Object.fromEntries([30,60,240].map(tf=>[tf,row.fib?.[tf]?.state??'UNAVAILABLE']))});
  }
 }
 return out;
}
function path(row,p){
 const m=new Map();for(const b of row?.closedBars??[])m.set(b.t,m.has(b.t)?null:b);
 const a=Array.from({length:H},(_,i)=>m.get(p.first+i*M));
 return a.every((b,i)=>b?.t===p.first+i*M&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h))?a:null;
}
export function stepEarlyComparison(prior,rows,slot,now){
 if(prior?.policy===POLICY&&prior.slot>=slot)return prior;
 const s=prior?.policy===POLICY?structuredClone(prior):{policy:POLICY,since:slot,slot:slot-M,cycles:0,missingCycles:0,overflow:0,pending:[],cohorts:{},fibStates:{},recent:[]};
 s.cycles++;s.missingCycles+=Math.max(0,(slot-s.slot)/M-1);s.slot=slot;
 const by=new Map(rows.map(r=>[r.symbol,r])),pending=[];
 for(const p of s.pending){
  if(slot<p.first+H*M){pending.push(p);continue;}
  const a=path(by.get(p.symbol),p);if(!a&&slot<p.first+(H+3)*M){pending.push(p);continue;}
  const e=a?.[0].o,net=a?10000*p.d*(a.at(-1).c/e-1)-p.cost:null;
  const arms={...p.arms,R1_NET_ROOM:p.arms.R1&&a?netRoom(p,e):p.arms.R1?null:false},group=s.cohorts[p.key]??={};
  for(const k of ARMS){
   const z=group[k]??=blank();z.expected++;
   if(!a){z.missing++;continue;}
   const q=arms[k];if(q===null){z.unknown++;continue;}
   z.measured++;if(q){z.entered++;z.wins+=Number(net>0);z.sum+=net;z.stress+=net-10;}else z.skipped++;
   z.paired++;z.lift+=(Number(q)-Number(arms.R2))*net;
  }
  s.recent.push({id:p.id,key:p.key,slot:p.slot,first:p.first,entry:e??null,stop:p.stop,target:p.target,netBps:net,arms,fibStates:p.fibStates,pivotKnownAt1:p.pivotKnownAt1,pivotKnownAt2:p.pivotKnownAt2});if(s.recent.length>12)s.recent.shift();
 }
 s.pending=pending;
 for(const r of rows)for(const p of earlyCandidates(r,slot,now)){
  if(s.pending.length>=192){s.overflow++;continue;}
  if(s.pending.some(x=>x.id===p.id)||s.recent.some(x=>x.id===p.id))continue;
  s.pending.push(p);for(const [tf,state] of Object.entries(p.fibStates))inc(s.fibStates,tf+'/'+state);
 }
 return s;
}
export function earlyComparisonView(s){
 if(s?.policy!==POLICY)return null;
 return {policy:POLICY,since:s.since,slot:s.slot,cycles:s.cycles,missingCycles:s.missingCycles,overflow:s.overflow,pending:s.pending.length,fibStates:s.fibStates,cohorts:Object.entries(s.cohorts).map(([key,z])=>({key,arms:Object.entries(z).map(([arm,a])=>({arm,...a,meanNetBps:a.entered?a.sum/a.entered:null,meanStressBps:a.entered?a.stress/a.entered:null,meanPerOpportunityBps:a.measured?a.sum/a.measured:null,meanPairedLiftBps:a.paired?a.lift/a.paired:null}))})),recent:s.recent,notTrade:true,automaticPromotion:false,ordersSent:0,notes:'New forward observations only. 1m/3m/5m right-one vs right-two causal pivots on the same union of trigger opportunities, separate direction/frame cohorts. Early does not guarantee earlier entry; both use a future modeled open and identical 15m close. Independent 30m/1h/4h fresh aligned touches, unknown distinct from skip. Net room requires frozen confirmed structural target and stop with net reward >= risk after 26bps plus spread at modeled open; fixed 15m outcome, not bracket execution. Extra 10bps stress. Overlapping opportunities may be correlated. No balances or alerts changed.'};
}
