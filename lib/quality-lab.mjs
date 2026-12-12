// #320: independent causal lab. No orders, alerts, portfolio or gate mutations.
import {consolidateMaster} from './master-quality.mjs';
import {entryReasons,riskPlan} from './auto-trader-72h.mjs';
import {spikeDirection,replayProtection} from './entry-exit-study.mjs';
const M=60000,H=15,POLICY='weex-quality-lab-v1',MAX=124;
const pos=x=>Number.isFinite(x)&&x>0,dir=d=>d===1||d===-1;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
const mapOf=r=>{const m=new Map();for(const b of r.closedBars??[])m.set(b.t,m.has(b.t)?null:b);return m;};
const path=(m,t,n)=>{const a=Array.from({length:n},(_,i)=>m?.get(t+i*M));return a.every((b,i)=>valid(b,t+i*M))?a:null;};
const safe=(r,now)=>r?.sessionPreference==='IN_MODEL_SESSION'&&Number.isFinite(r.at)&&r.at<=now&&now-r.at<=M&&Number.isFinite(r.book?.spreadBps)&&r.book.spreadBps>=0&&r.book.spreadBps<=20&&Number.isSafeInteger(r.live?.time)&&r.live.time<=now&&now-r.live.time<2*M;
const side=d=>d===1?'LONG':'SHORT';
const bps=(d,p,e)=>10000*d*(p/e-1);
const range=a=>Math.max(...a.map(b=>b.h))-Math.min(...a.map(b=>b.l));
export function marketContext(bars,d,costBps){
 if(!Array.isArray(bars)||bars.length!==20||!dir(d)||!Number.isFinite(costBps)||costBps<=0||!bars.every((b,i)=>valid(b,bars[0].t+i*M)))return null;
 const last=bars.at(-1),travel=bars.reduce((s,b,i)=>s+Math.abs(b.c-(i?bars[i-1].c:b.o)),0);
 const net=last.c-bars[0].o,eff=travel?Math.abs(net)/travel:0;
 const prior=bars.slice(0,15),recent=bars.slice(-5),oldMove=prior.at(-1).c-prior[0].o,newMove=last.c-recent[0].o;
 const segments=Array.from({length:4},(_,i)=>bars.slice(i*5,i*5+5));
 const atr=segments.reduce((s,a,i)=>{const hi=Math.max(...a.map(b=>b.h)),lo=Math.min(...a.map(b=>b.l)),prev=i?segments[i-1].at(-1).c:a[0].o;return s+Math.max(hi-lo,Math.abs(hi-prev),Math.abs(lo-prev));},0)/4;
 const regime=range(recent)<=.5*(range(segments[0])+range(segments[1])+range(segments[2]))/3?'COMPRESSION_PROXY':oldMove*newMove<0&&Math.abs(newMove)>=.5*Math.abs(oldMove)?'REVERSAL_PROXY':eff>=.55?d*net>0?'TREND_ALIGNED':'TREND_AGAINST':eff<=.25?'RANGE':'MIXED';
 return {regime,atrBps:10000*atr/last.c,ratio:10000*atr/last.c/costBps};
}
const blank=()=>({expected:0,measured:0,missing:0,skipped:0,entered:0,sum:0,stress:0,wins:0,paired:0,lift:0,better:0,worse:0});
function add(z,v,base){
 z.expected++;
 if(v===null){z.missing++;return;}
 z.measured++;
 if(v.skipped){z.skipped++;return;}
 z.entered++;z.sum+=v.netBps;z.stress+=v.netBps-10;z.wins+=Number(v.netBps>0);
 if(base&&!base.skipped){z.paired++;z.lift+=v.netBps-base.netBps;z.better+=Number(v.netBps>base.netBps+1e-8);z.worse+=Number(v.netBps<base.netBps-1e-8);}
}
const summary=z=>({expected:z.expected,measured:z.measured,missing:z.missing,skipped:z.skipped,entered:z.entered,meanNetBps:z.entered?z.sum/z.entered:null,meanStressBps:z.entered?z.stress/z.entered:null,positive:z.wins,paired:z.paired,meanLiftBps:z.paired?z.lift/z.paired:null,better:z.better,worse:z.worse});
const ARMS=['BASE','BE_5','BE_10','BE_15','BE_25','TRAIL_5','TRAIL_10','TRAIL_15','TRAIL_25','TIME_3','TIME_5','TIME_10','REVERSAL'];
function simulate(p,map,first,arm){
 const hold=arm.startsWith('TIME_')?Number(arm.split('_')[1]):H;
 const a=path(map,first,Math.max(H,hold));if(!a)return null;
 // Preserve scenario pre-entry invalidation, using only bars before the fill.
 if(p.trigger){
  const q=p.trigger,pre=path(map,q.checkFrom,(first-q.checkFrom)/M);
  if(!pre)return null;
  if(pre.some(b=>p.d*((p.d===1?b.l:b.h)-q.stop)<=0||p.d*((p.d===1?b.h:b.l)-q.take1)>=0||p.d*(b.c-q.entry)<0))return {skipped:true};
  if(p.d*(a[0].o-q.stop)<=0||p.d*(q.take1-a[0].o)<=0||p.d*(a[0].o-q.entry)<0)return {skipped:true};
 }
 const entry=a[0].o,base={...p.plan,d:p.d,first,entry,stopPrice:entry*(1-p.d*p.plan.stop),takePrice:entry*(1+p.d*p.plan.take),liqPrice:entry*(1-p.d*p.plan.liquidation)};
 // Common X10 risk-normalized bracket for all candidate sources. This is not
 // a replay of actual SMART SCENARIO exits or of capital-constrained accounts.
 const parts=arm.split('_'),activation=Number(parts[1])/10000;
 const options=arm.startsWith('TIME_')?{hold:Number(parts[1])}:arm==='REVERSAL'?{reversal:true}:arm==='BASE'?{}:{activation};
 const mode=arm.startsWith('BE_')?'BREAK_EVEN':arm.startsWith('TRAIL_')?'TRAIL_HALF':'BASE';
 const v=replayProtection(base,a,mode,options);
 return v?{netBps:10000*v.netEur/base.notional,reason:v.reason,entry,exitAt:v.exitAt}:null;
}
const fresh=slot=>({policy:POLICY,since:slot,slot:slot-M,lastInput:-1,cycles:0,missingCycles:0,pending:[],seen:{},cohorts:{},regimes:{},costs:{},timing:{},recent:[],overflow:0,invalid:0});
export function stepQualityLab(prior,inputs,rows,slot,now){
 if(prior?.policy===POLICY&&prior.slot>=slot)return prior;
 const s=prior?.policy===POLICY?structuredClone(prior):fresh(slot);
 const horizons=s.horizons??={since:slot,pending:[],cohorts:{},recent:[],overflow:0};
 s.cycles++;s.missingCycles+=Math.max(0,(slot-s.slot)/M-1);
 const by=new Map(rows.map(r=>[r.symbol,r])),maps=new Map(rows.map(r=>[r.symbol,mapOf(r)]));
 function seed(r,d,source,early,reference,trigger=null){
  if(!safe(r,now)||!dir(d)||!Number.isSafeInteger(early)||early%M||early<=now||!Number.isSafeInteger(reference)||reference%M||reference<early||reference-early>2*M)return;
  const key=[r.symbol,side(d),source].join('/');
  if(slot-(s.seen[key]??-Infinity)<30*M||s.pending.some(p=>p.key===key))return;
  const plan=riskPlan(10,r.book.spreadBps),past=path(maps.get(r.symbol),r.live.time-20*M,20),context=plan&&marketContext(past,d,plan.cost*10000);
  if(!context){s.invalid++;return;}
  if(s.pending.length>=MAX){s.overflow++;return;}
  s.seen[key]=slot;const candidate={key,symbol:r.symbol,d,group:r.group??'UNKNOWN',source,early,reference,trigger,plan,context};s.pending.push(candidate);
  // New-only cohort: preserve the existing 15m research and pilot history.
  if(horizons.pending.length<MAX*2)horizons.pending.push(candidate);else horizons.overflow++;
 }
 const next=(Math.floor(now/M)+1)*M;
 for(const r of rows){
  if(!safe(r,now))continue;
  const q=r.lifecycle?.scenario;
  // Freeze comparison at first observation of a newly confirmed closed trigger.
  if(q?.state==='WAIT_ENTRY'&&Number.isSafeInteger(q.triggerObservedAt)&&q.triggerObservedAt<=now&&now-q.triggerObservedAt<=M&&Number.isSafeInteger(q.checkFrom)&&q.checkFrom<=next&&q.checkFrom>=next-3*M&&[q.entry,q.stop,q.take1].every(pos)&&dir(q.d)&&q.d*(q.entry-q.stop)>0&&q.d*(q.take1-q.entry)>0)
   seed(r,q.d,'SCENARIO_TRIGGER',next,q.first,{checkFrom:q.checkFrom,entry:q.entry,stop:q.stop,take1:q.take1});
  const d=spikeDirection(maps.get(r.symbol),r.live.time);
  if(d)seed(r,d,'EARLY_IMPULSE',next,next+M);
 }
 for(const i of (inputs??[]).filter(Boolean).sort((a,b)=>a.slot-b.slot)){
  if(!Number.isSafeInteger(i.slot)||i.slot<=s.lastInput||i.slot<s.since||i.slot>slot||slot-i.slot>2*M||i.observedAt>now)continue;s.lastInput=i.slot;
  for(const p of consolidateMaster(i).anchors){
   const r=by.get(p.symbol);
   if(!safe(r,now)||entryReasons(p,r,slot,now,Number.MAX_SAFE_INTEGER).length)continue;
   seed(r,p.d,'STRICT_CANDIDATE',next,p.first);
  }
 }
 const pending=[];
 for(const p of s.pending){
  if(slot<p.reference+H*M){pending.push(p);continue;}
  const map=maps.get(p.symbol),base=simulate(p,map,p.early,'BASE'),ref=simulate(p,map,p.reference,'BASE');
  if((!base||!ref)&&slot<p.reference+(H+3)*M){pending.push(p);continue;}
  const k=[p.source,p.group,side(p.d)].join('/'),z=s.cohorts[k]??={};
  for(const arm of ARMS)add(z[arm]??=blank(),arm==='BASE'?base:simulate(p,map,p.early,arm),arm==='BASE'?null:base);
  const t=s.timing[k]??={early:blank(),reference:blank(),lead:0,paired:0};
  add(t.early,base,ref);add(t.reference,ref,null);
  if(base&&!base.skipped&&ref&&!ref.skipped){t.paired++;t.lead+=(p.reference-p.early)/M;}
  const g=[k,p.context.regime].join('/');add(s.regimes[g]??=blank(),base,null);
  // ATR is a volatility proxy, not a directional forecast. Report filtered
  // participation and per-trade results, not zero-risk skipped entries as wins.
  const costs=s.costs[k]??={all:blank(),atr1:blank(),atr2:blank(),excluded1:0,excluded2:0};
  add(costs.all,base,null);
  for(const [threshold,name,excluded] of [[1,'atr1','excluded1'],[2,'atr2','excluded2']]){if(p.context.ratio>=threshold)add(costs[name],base,null);else costs[excluded]++;}
  s.recent.push({symbol:p.symbol,direction:side(p.d),source:p.source,early:p.early,reference:p.reference,context:p.context,base,ref});if(s.recent.length>20)s.recent.shift();
 }s.pending=pending;
 const extendedPending=[];
 for(const p of horizons.pending){
  if(slot<p.early+30*M){extendedPending.push(p);continue;}
  const map=maps.get(p.symbol),complete=path(map,p.early,30);
  const outcomes=complete?['BASE','TIME_20','TIME_30'].map(arm=>simulate(p,map,p.early,arm)):[null,null,null];
  if(outcomes.some(v=>!v)&&slot<p.early+33*M){extendedPending.push(p);continue;}
  const matched=outcomes.every(Boolean),base=matched?outcomes[0]:null;
  const k=[p.source,p.group,side(p.d)].join('/');
  const labels=[k];if(p.context.ratio>=1)labels.push(k+'/ATR1');if(p.context.ratio>=2)labels.push(k+'/ATR2');
  for(const label of labels){const z=horizons.cohorts[label]??={};for(const [i,arm] of ['TIME_15','TIME_20','TIME_30'].entries())add(z[arm]??=blank(),matched?outcomes[i]:null,i===0?null:base);}
  horizons.recent.push({symbol:p.symbol,direction:side(p.d),source:p.source,entryAt:p.early,context:p.context,outcomes:matched?{TIME_15:outcomes[0],TIME_20:outcomes[1],TIME_30:outcomes[2]}:null});if(horizons.recent.length>20)horizons.recent.shift();
 }horizons.pending=extendedPending;s.slot=slot;return s;
}
export function qualityLabView(s){
 if(!s)return null;
 if(s.state==='UNAVAILABLE')return {policy:POLICY,state:s.state,reason:s.reason,slot:s.slot,notTrade:true,automaticPromotion:false};
 return {policy:POLICY,state:'COLLECTING',since:s.since,slot:s.slot,cycles:s.cycles,missingCycles:s.missingCycles,pending:s.pending.length,overflow:s.overflow,invalid:s.invalid,cohorts:Object.entries(s.cohorts).map(([key,z])=>({key,arms:Object.entries(z).map(([arm,v])=>({arm,...summary(v)}))})),timing:Object.entries(s.timing).map(([key,t])=>({key,early:summary(t.early),reference:summary(t.reference),meanLeadMinutes:t.paired?t.lead/t.paired:null})),regimes:Object.entries(s.regimes).map(([key,z])=>({key,...summary(z)})),costs:Object.entries(s.costs).map(([key,z])=>({key,all:summary(z.all),atr1:summary(z.atr1),atr2:summary(z.atr2),excluded1:z.excluded1,excluded2:z.excluded2})),recent:s.recent,horizons:s.horizons?{since:s.horizons.since,pending:s.horizons.pending.length,overflow:s.horizons.overflow,cohorts:Object.entries(s.horizons.cohorts).map(([key,z])=>({key,arms:Object.entries(z).map(([arm,v])=>({arm,...summary(v)}))})),recent:s.horizons.recent,notes:'New prospective paired 15/20/30m exits; identical entry and frozen bracket; complete 30m paths required for every arm; ATR1/2 are nested subsets, not independent. Research only.'}:null,notTrade:true,automaticPromotion:false,notes:'New prospective cohorts only; common X10 bracket, 15m own horizon, earlier vs delayed, closes-based protection 5/10/15/25 bps, fixed 3/5/10/15m and two adverse closes next open. ATR5m/cost proxy and regime labels are hypotheses. No actual order execution, no funding, no strategy changes.'};
}
