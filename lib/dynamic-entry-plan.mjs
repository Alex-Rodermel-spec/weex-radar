// Conditional 5m research plan. Frozen within each closed 5m anchor.
// Not a signal, probability, execution price, or calibrated entry timer.
import {aggregateClosed} from './memory-mtf.mjs';
import {evaluateExitPath,timingExitPaths} from './scenario-timing-exit.mjs';
import {addScenarioExitResearch,scenarioExitResearchView} from './scenario-exit-research.mjs';
const M=60000,F=5*M,COST=26;
const pos=x=>Number.isFinite(x)&&x>0;
const dir=x=>x===1||x===-1;
export function dynamicEntryPlan(row,now,{directionOverride=null,priceOnly=false}={}){
 const base={policy:'dynamic-entry-plan-v1',state:'UNAVAILABLE',notTrade:true,tradeReady:false,ordersSent:0};
 if(!row||!Number.isSafeInteger(row.at)||row.at>now||now-row.at>180000||!Number.isSafeInteger(row.live?.time)||row.live.time>row.at||row.at-row.live.time>=M)return {...base,reason:'STALE_OR_MISSING_DATA'};
 const at=row.live.time,anchor=Math.floor(at/F)*F,frames=row.mtf?.frames??{};
 const fresh=(n)=>frames[n]?.end===Math.floor(at/(n*M))*n*M?frames[n].dir:null;
 const five=fresh(5),fifteen=fresh(15),native=dir(five)?five:dir(fifteen)?fifteen:0,d=native&&dir(directionOverride)?directionOverride:native;
 if(!d)return {...base,state:'NO_DIRECTION',reason:'NO_CLOSED_5M_OR_15M_BIAS'};
 const bars=aggregateClosed(row.closedBars,1,5,at,4,{priceOnly});
 if(!bars)return {...base,reason:'MISSING_CLOSED_5M_BARS'};
 const last=bars.at(-1),range=bars.reduce((s,b)=>s+b.h-b.l,0)/bars.length;
 if(!pos(range))return {...base,reason:'NO_RANGE'};
 // Price trigger and invalidation are derived from already completed candles.
 const entry=d===1?last.h:last.l;
 const stop=d===1?Math.min(...bars.slice(-3).map(b=>b.l))-.1*range:Math.max(...bars.slice(-3).map(b=>b.h))+.1*range;
 const risk=d*(entry-stop),take1=entry+d*risk,take2=entry+d*2*risk;
 if(![entry,stop,take1,take2,risk].every(pos))return {...base,reason:'INVALID_PRICE_LEVELS'};
 const seen=Array.isArray(row.closedBars)?row.closedBars.filter(b=>b.t>=anchor&&b.t<at):[];
 if(seen.length!==(at-anchor)/M||seen.some((b,i)=>b.t!==anchor+i*M||![b.o,b.h,b.l,b.c].every(pos)||b.h<Math.max(b.o,b.c,b.l)||b.l>Math.min(b.o,b.c,b.h)))return {...base,reason:'MISSING_MINUTE_PATH'};
 let state='WAIT_TRIGGER',reason='WAIT_CLOSED_1M_CROSS',triggerAt=null;
 for(const b of seen){
  if(d*( (d===1?b.l:b.h)-stop)<=0){state='INVALIDATED';reason='STOP_TOUCHED_IN_OBSERVATION';break}
  if(state==='TRIGGER_OBSERVED'){
   if(d*((d===1?b.h:b.l)-take1)>=0){state='MOVE_ALREADY_EXTENDED';reason='FIRST_TARGET_TOUCHED';break}
   if(d*(b.c-entry)<0){state='RECLAIM_LOST';reason='CLOSED_BACK_INSIDE';break}
  }else if(d*(b.c-entry)>0){
   if(d*(b.o-entry)>0||d*((d===1?b.h:b.l)-take1)>=0){state='MOVE_ALREADY_EXTENDED';reason='GAP_OR_TARGET_IN_TRIGGER_BAR';break}
   state='TRIGGER_OBSERVED';reason='CLOSED_CROSS_NOT_EXECUTION';triggerAt=b.t+M;
  }
 }
 const cost=entry*COST/10000,netRR1=(risk-cost)/(risk+cost),netRR2=(2*risk-cost)/(risk+cost);
 const context={five,fifteen,higher:fresh(60),pressure:frames[5]?.buyShare??null,conflict:dir(five)&&dir(fifteen)&&five!==fifteen,session:row.sessionPreference??'UNKNOWN'};
 return {...base,state,reason,direction:d===1?'LONG':'SHORT',anchor,observedAt:row.at,expiresAt:anchor+F+M,nextCheckAt:at+M,triggerAt,entry,stop,take1,take2,netRR1,netRR2,costBps:COST,costWarning:netRR1<=0||netRR2<1,context,priceReference:last.c};
}

// Persistent prospective research lifecycle. The legacy dynamic plan remains the
// source of levels. No changes to MASTER qualification, production orders or alerts.
const LIFECYCLE='dynamic-lifecycle-v1',HOLD=30*M;
const closed=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
const touched=(d,b,s)=>d*((d===1?b.l:b.h)-s)<=0;
const reached=(d,b,s)=>d*((d===1?b.h:b.l)-s)>=0;
function pathFor(row,first,end){
 if(!Number.isSafeInteger(first)||!Number.isSafeInteger(end)||first>end||end-first>40*M||(end-first)%M)return null;
 const map=new Map();for(const b of row.closedBars??[]){if(map.has(b.t))map.set(b.t,null);else map.set(b.t,b)}
 const a=Array.from({length:(end-first)/M},(_,i)=>map.get(first+i*M));
 return a.every((b,i)=>closed(b,first+i*M))?a:null;
}
export function stepDynamicLifecycle(prior,row,now){
 const at=row.live?.time,old=prior?.policy===LIFECYCLE&&prior.symbol===row.symbol?prior:null;
 const base={policy:LIFECYCLE,symbol:row.symbol,observedAt:row.at,lastSlot:at,lastAnchor:old?.lastAnchor??null,scenario:old?.scenario?{...old.scenario}:null,stats:structuredClone(old?.stats??{seeded:0,triggered:0,entered:0,cancelled:0,missing:0,measured:0,arms:{}}),lastOutcome:old?.lastOutcome??null,exitResearch:structuredClone(old?.exitResearch??{since:now,cohorts:{},recent:[]}),notTrade:true,tradeReady:false,ordersSent:0};
 if(!Number.isSafeInteger(at)||at%M||!Number.isSafeInteger(row.at)||row.at>now||now-row.at>180000||!closed(row.closedBars?.at(-1),at-M))return {...base,available:false};
 if(old&&at<=old.lastSlot)return {...old,available:false};
 const result=(s)=>({...base,available:true,scenario:s});
 let s=base.scenario;
 const cancel=(reason,missing=false)=>{base.stats.cancelled++;if(missing)base.stats.missing++;return result({...s,state:'CANCELLED',reason,finishedAt:at})};
 const trigger=()=>{base.stats.triggered++;return result({...s,state:'WAIT_ENTRY',triggerObservedAt:now,checkFrom:at,first:Math.ceil(now/M)*M+M,reason:'CLOSED_TRIGGER_OBSERVED'});};
 if(s?.state==='WAIT_TRIGGER'){
  if(at!==old.lastSlot+M)return cancel('OBSERVATION_GAP',true);
  if(at>=s.expiresAt)return cancel('TRIGGER_EXPIRED');
  const b=row.closedBars.at(-1);
  if(touched(s.d,b,s.stop))return cancel('STOP_BEFORE_ENTRY');
  if(reached(s.d,b,s.take1)||s.d*(b.o-s.entry)>0)return cancel('MOVE_ALREADY_EXTENDED');
  if(s.d*(b.c-s.entry)>0)return trigger();
  return result(s);
 }
 if(s?.state==='WAIT_ENTRY'){
  const pre=pathFor(row,s.checkFrom,Math.min(at,s.first));
  if(!pre)return cancel('MISSING_PRE_ENTRY_PATH',true);
  if(pre.some(b=>touched(s.d,b,s.stop)||reached(s.d,b,s.take1)||s.d*(b.c-s.entry)<0))return cancel('PLAN_INVALID_BEFORE_FILL');
  if(at<=s.first)return result(s);
  const a=pathFor(row,s.first,Math.min(at,s.first+HOLD));
  if(!a?.length)return cancel('MISSING_ENTRY_BAR',true);
  if(s.d*(a[0].o-s.stop)<=0||s.d*(s.take1-a[0].o)<=0||s.d*(a[0].o-s.entry)<0)return cancel('ENTRY_OUTSIDE_PLAN');
  base.stats.entered++;
  s={...s,state:'ACTIVE',paperEntry:a[0].o,entryAt:s.first,reason:'PAPER_ENTRY_OBSERVED'};
 }
 if(s?.state==='ACTIVE'||s?.state==='EXIT'){
  const end=Math.min(at,s.first+HOLD),a=pathFor(row,s.first,end);
  if(!a?.length)return cancel('MISSING_EXIT_PATH',true);
  const seed={d:s.d,first:s.first,stop:s.stop,target:s.take2};
  const fixed=evaluateExitPath(seed,a),tp1=evaluateExitPath({...seed,target:s.take1},a);
  if(!fixed||fixed.status==='SKIPPED')return cancel('INVALID_PAPER_PATH',true);
  const milestone=tp1?.status==='MEASURED'&&tp1.reason==='TARGET';
  s={...s,state:fixed.status==='MEASURED'?'EXIT':'ACTIVE',tp1Reached:milestone,mark:fixed.exit,markNetBps:fixed.netBps,reason:fixed.status==='MEASURED'?fixed.reason:'TRACKING_PAPER_POSITION',exit:fixed.status==='MEASURED'?fixed.exit:null,exitAt:fixed.status==='MEASURED'?fixed.exitAt:null,netBps:fixed.status==='MEASURED'?fixed.netBps:null};
  // Keep the frozen cohort until all delay/exit arms share the same calendar end.
  if(end<s.first+HOLD)return result(s);
  const arms=timingExitPaths(seed,a);
  if(!arms)return cancel('MISSING_COMPARISON_PATH',true);
  base.stats.measured++;
  base.exitResearch=addScenarioExitResearch(base.exitResearch,seed,a,s,now);
  for(const x of arms){const k=x.delay+'_'+x.exitPolicy,z=base.stats.arms[k]??{anchors:0,entered:0,positive:0,sum:0};z.anchors++;if(x.status==='MEASURED'){z.entered++;if(x.netBps>0)z.positive++;z.sum+=x.netBps}base.stats.arms[k]=z}
  base.lastOutcome={anchor:s.anchor,direction:s.direction,paperEntry:s.paperEntry,entryAt:s.entryAt,exit:s.exit,exitAt:s.exitAt,reason:s.reason,netBps:s.netBps};
  return result({...s,state:'COMPLETE',finishedAt:at});
 }
 if(s&&['COMPLETE','CANCELLED'].includes(s.state)&&at<=s.finishedAt)return result(s);
 // No backfill: seed only from the current observed market snapshot.
 const p=dynamicEntryPlan(row,now);
 if(!['WAIT_TRIGGER','TRIGGER_OBSERVED'].includes(p.state)||p.anchor===base.lastAnchor||now>=p.expiresAt||now-row.at>10000)return result(s);
 base.lastAnchor=p.anchor;base.stats.seeded++;
 s={anchor:p.anchor,createdAt:now,state:'WAIT_TRIGGER',d:p.direction==='LONG'?1:-1,direction:p.direction,entry:p.entry,stop:p.stop,take1:p.take1,take2:p.take2,expiresAt:p.expiresAt,costWarning:p.costWarning,netRR1:p.netRR1,netRR2:p.netRR2,reason:'WAIT_CLOSED_1M_CROSS'};
 return p.state==='TRIGGER_OBSERVED'?trigger():result(s);
}
export function dynamicLifecycleView(l,row,now){
 if(l?.policy!==LIFECYCLE||l.symbol!==row.symbol||l.available!==true||l.observedAt!==row.at||row.at>now||now-row.at>180000)return null;
 const s=l.scenario,frames=Object.fromEntries([240,60,30,15,5,3,1].map(n=>[n,[-1,0,1].includes(row.mtf?.frames?.[n]?.dir)?row.mtf.frames[n].dir:null]));
 return {policy:LIFECYCLE,observedAt:l.observedAt,scenarioHoldMinutes:HOLD/M,exitResearch:scenarioExitResearchView(l.exitResearch),notTrade:true,tradeReady:false,ordersSent:0,state:s?.state??'NO_PLAN',scenario:s??null,nextCheckAt:row.live.time+M,frames,liveDirection:[-1,0,1].includes(row.mtf?.liveDirection)?row.mtf.liveDirection:null,regime:row.mtf?.regime??null,phase:row.scenario?.stage??null,flow:row.core?.acceleration?.state??null,stats:{...l.stats,arms:Object.fromEntries(Object.entries(l.stats.arms).map(([k,v])=>[k,{anchors:v.anchors,entered:v.entered,positive:v.positive,meanNetBps:v.entered?v.sum/v.entered:null}]))},lastOutcome:l.lastOutcome};
}

