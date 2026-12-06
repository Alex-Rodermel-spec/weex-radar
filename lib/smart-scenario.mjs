// Persistent, observational scenario state machine; not a trade signal.
import {scenarioAggregate,freezeScenario,scenarioPivots,doubleBreak} from './video-scenario-study.mjs';
const M=60000,TTL=180*M,COST=26;
const pos=x=>Number.isFinite(x)&&x>0;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c)&&Number.isFinite(b.v)&&b.v>=0&&Number.isFinite(b.b)&&b.b>=0&&b.b<=b.v;
const TERMINAL=['EXPIRED','INVALIDATED','BREAK_OBSERVED'];
const mode='smart-scenario-v1';
export function scenarioContext(fifteen,at){
 const h=scenarioAggregate(fifteen,15,240,at),s=freezeScenario(h,at);
 if(!s)return null;
 return {...s,asOf:Math.floor(at/(15*M))*15*M,impulseId:[s.d,s.origin,s.extreme,s.confirmedAt].join(':'),notTrade:true};
}
export function riskPlan(s,pattern,entry){
 if(!pos(entry)||!pos(s.extreme)||!pos(pattern.first)||!pos(pattern.second)||![1,-1].includes(s.d))return null;
 const d=s.d,stop=(d===1?Math.min(pattern.first,pattern.second):Math.max(pattern.first,pattern.second))*(1-d*.0005);
 const target=s.extreme,risk=d*(entry-stop),reward=d*(target-entry);
 if(!pos(risk)||!pos(reward))return null;
 return {reference:entry,stop,target,rr:reward/risk,netRR:(reward-entry*COST/10000)/(risk+entry*COST/10000),referenceNotFill:true};
}
export function stepScenario(previous,context,row,now){
 const at=row.live?.time,b=row.closedBars?.at(-1),symbol=row.symbol;
 const base={policy:mode,symbol,observedAt:now,slot:at,notTrade:true,tradeReady:false};
 const unavailable=reason=>({...base,stage:'UNAVAILABLE',reason,state:previous?.policy===mode&&previous.symbol===symbol?previous.state??null:null});
 if(!Number.isSafeInteger(at)||at%M||!Number.isSafeInteger(now)||Math.floor(now/M)*M!==at||!valid(b,at-M)||now-row.at>10000||row.at>now)return unavailable('STALE_OR_MISSING_BAR');
 const old=previous?.policy===mode&&previous.symbol===symbol?previous.state:null;
 if(old&&(!Number.isSafeInteger(old.createdAt)||!Number.isSafeInteger(old.lastSlot)||old.lastSlot>=at))return unavailable('INVALID_PREVIOUS_STATE');
 const ctx=context?.asOf===Math.floor(at/(15*M))*15*M&&[1,-1].includes(context.d)&&context.confirmedAt<=at&&pos(context.origin)&&pos(context.extreme)?context:null;
 const terminal=(s,stage,reason)=>({...base,stage,reason,state:{...s,lastSlot:at,stage}});
 if(old&&!TERMINAL.includes(old.stage)){
  if(at-old.createdAt>=TTL)return terminal(old,'EXPIRED','TIME_LIMIT');
  if(at-old.lastSlot!==M)return terminal(old,'INVALIDATED','OBSERVATION_GAP');
  if(old.d*(old.d===1?b.l-old.origin:b.h-old.origin)<=0)return terminal(old,'INVALIDATED','IMPULSE_ORIGIN_BROKEN');
  if(!ctx)return terminal(old,'INVALIDATED','HIGHER_CONTEXT_UNAVAILABLE');
  if(ctx.d!==old.d)return terminal(old,'INVALIDATED','HIGHER_DIRECTION_CHANGED');
 }
 let s=old;
 if(!s||TERMINAL.includes(s.stage)){
  if(!ctx)return unavailable('NO_CONFIRMED_4H_TREND');
  if(s?.impulseId===ctx.impulseId)return terminal(s,s.stage,'IMPULSE_ALREADY_CONSUMED');
  // Freeze zone before observing future touches, never use current bar retrospectively.
  const zones={};for(const k of ['fib','retest']){
   const z=ctx[k];if(!Array.isArray(z)||z.length!==2||!z.every(pos)||z[0]>z[1])return unavailable('INVALID_ZONE');
   zones[k]={bounds:z.slice(),approached:ctx.d===1?b.c>z[1]:b.c<z[0],touchAt:null};
  }
  s={impulseId:ctx.impulseId,d:ctx.d,origin:ctx.origin,extreme:ctx.extreme,createdAt:at,lastSlot:at,stage:'WAIT_PULLBACK',zones};
  return {...base,stage:s.stage,reason:'WAIT_ZONE_TOUCH',state:s};
 }
 s={...s,zones:Object.fromEntries(Object.entries(s.zones).map(([k,z])=>[k,{...z}])),lastSlot:at};
 const d=s.d,events=[];
 for(const [k,z] of Object.entries(s.zones)){
  if(!z.touchAt&&z.approached&&b.l<=z.bounds[1]&&b.h>=z.bounds[0]){z.touchAt=at;events.push(k+'_TOUCH')}
  if(!z.touchAt&&(d===1?b.c>z.bounds[1]:b.c<z.bounds[0]))z.approached=true;
 }
 // Only complete contiguous history; no pivot from future or partial candles.
 const touched=Object.entries(s.zones).filter(([,z])=>z.touchAt!==null),hits=[];
 for(const [zone,z] of touched)for(const n of [3,5,15]){
  if(at%(n*M))continue;
  const bars=scenarioAggregate(row.closedBars,1,n,at),pattern=doubleBreak(bars,n,at,z.touchAt,d);
  if(!pattern)continue;
  // Pattern must actually overlap frozen interest zone, rather than forming far away.
  const near=pattern.second>=z.bounds[0]*.998&&pattern.second<=z.bounds[1]*1.002;
  if(!near)continue;
  const reference=row.live.close,plan=riskPlan(s,pattern,reference);
  const pressure=pattern.pressure!==null&&(d===1?pattern.pressure>=55:pattern.pressure<=45);
  const book=d===1?row.book?.bidShare>=60:row.book?.bidShare<=40;
  const acceleration=row.core?.acceleration?.state===(d===1?'BUY_ACCELERATION':'SELL_ACCELERATION');
  hits.push({zone,minutes:n,pattern,plan,pressure,book,acceleration});
 }
 if(hits.length){
  s.stage='BREAK_OBSERVED';
  return {...base,stage:s.stage,reason:'STRUCTURE_BREAK_SHADOW',state:s,events,hits,expiresAt:now+60000};
 }
 s.stage=touched.length?'WAIT_STRUCTURE':'WAIT_PULLBACK';
 return {...base,stage:s.stage,reason:touched.length?'WAIT_CONFIRMED_DOUBLE_PIVOT_AND_BREAK':'WAIT_ZONE_TOUCH',state:s,events};
}

// Frozen per-event forward evaluation, not optimized from results.
// Same execution reference and path for raw, pressure, book and acceleration arms.
// Intrabar ambiguity: stop first; gap fill modeled at open if worse than stop.
export function scenarioOutcomes(prior,current,now){
 const old=Array.isArray(prior?.pending)?prior.pending:[],pending=[],outcomes=[];
 const bars=new Map((current.closedBars??[]).map(b=>[b.t,b]));
 for(const p of old){
  if(p.symbol!==current.symbol||!p.plan||!Number.isSafeInteger(p.entryAt)||!Number.isSafeInteger(p.h)||![5,15,30].includes(p.h))continue;
  const end=p.entryAt+p.h*M;
  if(end>current.live.time){pending.push(p);continue}
  const a=Array.from({length:p.h},(_,i)=>bars.get(p.entryAt+i*M));
  if(!a.every((b,i)=>valid(b,p.entryAt+i*M))){outcomes.push({id:p.id,h:p.h,status:'MISSING_PATH'});continue}
  const entry=a[0].o,d=p.d,stop=p.plan.stop,target=p.plan.target;
  if(![1,-1].includes(d)||d*(entry-stop)<=0||d*(target-entry)<=0){outcomes.push({id:p.id,h:p.h,status:'ENTRY_OUTSIDE_PLAN'});continue}
  let exit=a.at(-1).c,reason='TIME';
  for(const b of a){
   if(d*( (d===1?b.l:b.h)-stop)<=0){exit=d*(b.o-stop)<0?b.o:stop;reason='STOP';break}
   if(d*( (d===1?b.h:b.l)-target)>=0){exit=target;reason='TARGET';break}
  }
  outcomes.push({id:p.id,h:p.h,zone:p.zone,minutes:p.minutes,entry,exit,reason,netBps:10000*d*(exit/entry-1)-COST,pressure:p.pressure,book:p.book,acceleration:p.acceleration,status:'MEASURED',notTrade:true});
 }
 for(const hit of current.scenario?.hits??[]){
  if(!hit.plan||hit.plan.netRR<=0||current.scenario.observedAt>now)continue;
  const entryAt=Math.ceil(current.scenario.observedAt/M)*M+M;
  for(const h of [5,15,30])pending.push({id:current.symbol+':'+current.scenario.state.impulseId+':'+hit.zone+':'+hit.minutes,h,symbol:current.symbol,entryAt,d:current.scenario.state.d,zone:hit.zone,minutes:hit.minutes,plan:hit.plan,pressure:hit.pressure,book:hit.book,acceleration:hit.acceleration});
 }
 return {pending:pending.slice(-36),outcomes,notTrade:true};
}
