// #367 prospective paired market-profile research. No exchange requests,
// no wallet, no orders, no access to the active portfolio or its parameters.
import {MEMORY_SYMBOLS,memoryGroup} from '../memory-universe.mjs';
import {aggregateClosed} from './memory-mtf.mjs';
import {sessionForMarket} from './mega-market-entry.mjs';
const M=60000,DAY=1440*M,SPAN=7*DAY,MAX=256,WINDOW=240*M;
export const PROFILE_POLICY='market-profiles-367-v1';
const pos=x=>Number.isFinite(x)&&x>0,finite=Number.isFinite,int=Number.isSafeInteger;
const inc=(o,k)=>o[k]=(o[k]??0)+1;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
export const PROFILES=Object.freeze({
 CRYPTO:Object.freeze({spread:15,majorSpread:5,atrCost:1.3,context:'ALT_BTC_15M',marketHours:'24H'}),
 METALS:Object.freeze({spread:6,atrCost:1.3,context:'LONDON_NY_LIQUIDITY',marketHours:'08:00-17:00 UTC; XAUT 24H'}),
 FX:Object.freeze({spread:5,atrCost:1.3,context:'LONDON_NY_SESSION',marketHours:'existing model session'}),
 EQUITY:Object.freeze({spread:10,atrCost:1.3,context:'NY_SESSION_RELVOL',marketHours:'09:45-15:45 America/New_York',relVol:1.25})
});
export const PROFILE_ARMS=Object.freeze({
 BASE_30:{h:30},ATR_COST:{h:30,atr:true},SPREAD:{h:30,spread:true},
 SESSION_CONTEXT:{h:30,context:true},PROFILE_ALL:{h:30,atr:true,spread:true,context:true},
 D10:{h:30,delay:10},MAKER_RETEST:{h:60,maker:true},
 MAKER_FEE_SENSITIVITY:{h:60,maker:true,feeSaving:6},
 ATR_BRACKET_45:{h:45,bracket:2.2},ATR_BRACKET_60:{h:60,bracket:2.5},
 TIME_DECAY_60:{h:60,decay:true},H60:{h:60},H120:{h:120},H240:{h:240}
});
// Offline-only focused replay modes. Production calls omit the final argument.
const FOCUSED_ARMS=Object.freeze({
 ECONOMICS:Object.freeze({BASE_30:PROFILE_ARMS.BASE_30,ATR_COST:PROFILE_ARMS.ATR_COST}),
 HORIZON:Object.freeze({BASE_30:PROFILE_ARMS.BASE_30,ATR_COST:PROFILE_ARMS.ATR_COST,
 ATR_H60:Object.freeze({h:60,atr:true}),ATR_H120:Object.freeze({h:120,atr:true}),
 ATR_TIME_DECAY_60:Object.freeze({h:60,decay:true,atr:true}),
 ATR_MAKER_RETEST:Object.freeze({h:60,maker:true,atr:true})})
});
const KEYS=Object.keys(PROFILE_ARMS),GROUPS=Object.keys(PROFILES);
const COHORTS=GROUPS.flatMap(g=>['LONG','SHORT'].map(d=>g+'/'+d));
const phase=(s,t)=>t<s.since+SPAN?'TRAIN':t<s.since+2*SPAN?'HOLDOUT':'FORWARD';
const blank=()=>({expected:0,measured:0,skipped:0,missing:0,wins:0,net:0,stress:0,gains:0,losses:0,paired:0,pairedNet:0,pairedStress:0,days:[],reasons:{}});
const metrics=(keys=KEYS)=>Object.fromEntries(COHORTS.map(k=>[k,Object.fromEntries(keys.map(a=>[a,blank()]))]));
const ema=(a,n)=>a.slice(n).reduce((v,x)=>v+(x-v)*2/(n+1),a.slice(0,n).reduce((s,x)=>s+x,0)/n);
const stopHit=(d,b,s)=>d*((d===1?b.l:b.h)-s)<=0;
const takeHit=(d,b,g)=>d*((d===1?b.h:b.l)-g)>=0;
const nyClock=t=>Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(t).map(x=>[x.type,x.value]));
function session(symbol,group,t){
 if(group==='EQUITY'){const n=nyClock(t),m=60*Number(n.hour)+Number(n.minute);return !['Sat','Sun'].includes(n.weekday)&&m>=585&&m<945;}
 if(group==='METALS'&&symbol!=='XAUTUSDT'){const n=new Date(t);return n.getUTCDay()>0&&n.getUTCDay()<6&&n.getUTCHours()>=8&&n.getUTCHours()<17;}
 return sessionForMarket(group,t);
}
function btcDirection(row,slot){
 const end=Math.floor(slot/(15*M))*15*M,a=(row?.fifteen??[]).slice(-60);
 if(a.length<50||!a.every((b,i)=>valid(b,end-(a.length-i)*15*M)))return null;
 const c=a.map(b=>b.c),fast=ema(c,20),slow=ema(c,50),last=c.at(-1);
 return fast>slow&&last>fast?1:fast<slow&&last<fast?-1:0;
}
export function profileEvidence(q,row,btc,slot,btcDir=btcDirection(btc,slot)){
 const group=memoryGroup(q.symbol),p=PROFILES[group];
 if(!p||![1,-1].includes(q.d))return null;
 const five=aggregateClosed(row?.closedBars,1,5,slot,21);
 let atr=null,relVol=null;
 if(five){const tr=five.slice(1).map((b,i)=>Math.max(b.h-b.l,Math.abs(b.h-five[i].c),Math.abs(b.l-five[i].c)));
  atr=tr.slice(0,14).reduce((a,b)=>a+b,0)/14;
  for(const x of tr.slice(14))atr=(13*atr+x)/14;
  if(!pos(atr))atr=null;
  const avg=five.slice(0,-1).reduce((a,b)=>a+b.v,0)/20;
  if(pos(avg))relVol=five.at(-1).v/avg;
 }
 const spread=row?.book?.spreadBps,spreadMax=group==='CRYPTO'&&['BTCUSDT','ETHUSDT'].includes(q.symbol)?p.majorSpread:p.spread;
 let context='PASS';
 if(!session(q.symbol,group,q.first))context='PROFILE_SESSION';
 else if(group==='CRYPTO'&&!['BTCUSDT','ETHUSDT'].includes(q.symbol)){
  if(btcDir===null)context='BTC_CONTEXT_MISSING';else if(btcDir===-q.d)context='BTC_DIRECTION_CONFLICT';
 }else if(group==='EQUITY'){
  if(!finite(relVol))context='REL_VOL_MISSING';else if(relVol<p.relVol)context='LOW_REL_VOL';
 }
 return {group,atr,atrBps:atr===null?null:10000*atr/q.level,spread:finite(spread)&&spread>=0?spread:null,spreadMax,atrCost:p.atrCost,relVol,btcDir,context};
}
const terminal=a=>['DONE','SKIP','MISSING'].includes(a.state);
const skip=(a,reason)=>{a.state='SKIP';a.reason=reason;};
const missing=(a,reason)=>{a.state='MISSING';a.reason=reason;};
function newArm(p,spec){
 const a={state:'WAIT',scheduled:p.first+(spec.delay??0)*M};
 if(spec.maker){a.scheduled=null;a.orderAt=null;}
 const e=p.evidence;
 if(spec.atr&&e.atr===null){missing(a,'ATR_MISSING');return a;}
 if(spec.atr&&e.atrBps<e.atrCost*p.cost){skip(a,'LOW_ATR_VS_COST');return a;}
 if(spec.spread&&e.spread===null){missing(a,'SPREAD_MISSING');return a;}
 if(spec.spread&&e.spread>e.spreadMax){skip(a,'PROFILE_SPREAD');return a;}
 if(spec.context&&e.context!=='PASS'){(e.context.endsWith('_MISSING')?missing:skip)(a,e.context);return a;}
 if((spec.bracket||spec.decay)&&e.atr===null)missing(a,'ATR_MISSING');
 return a;
}
function finish(a,p,reason,at,exit){
 a.state='DONE';a.reason=reason;a.exitAt=at;a.net=10000*p.d*(exit/a.entry-1)-a.cost;
}
function admit(p,a,spec,entry,t){
 const d=p.d,atr=p.evidence.atr;
 if(!sessionForMarket(p.evidence.group,t)||spec.context&&!session(p.symbol,p.evidence.group,t)){skip(a,'PROFILE_SESSION');return false;}
 const stop=spec.bracket?entry-d*1.1*atr:p.stop,target=spec.bracket?entry+d*spec.bracket*atr:p.target;
 const cost=Math.max(0,p.cost-(spec.feeSaving??0));
 if(![entry,stop,target].every(pos)||d*(entry-stop)<=0||d*(target-entry)<=0){skip(a,'BRACKET_INVALID');return false;}
 const risk=10000*d*(1-stop/entry)+cost,reward=10000*d*(target/entry-1)-cost;
 if(reward<=0){skip(a,'TARGET_BELOW_COST');return false;}
 if(risk>250){skip(a,'LEVERAGE_STOP_BUFFER');return false;}
 if(reward/risk<1){skip(a,'LOW_FILL_NET_RR');return false;}
 Object.assign(a,{state:'OPEN',entry,entryAt:t,stop,target,cost,mfe:0,decayNext:false});
 return true;
}
// Incremental, closed-bar causal execution. BASE_30 is the local #361
// bracket/cost/RR comparator, not a reconstruction of actual portfolio PnL.
export function advanceProfileArm(p,a,spec,b){
 if(terminal(a))return;
 const d=p.d,t=b.t;
 if(a.state==='WAIT'){
  if(t<p.first){if(stopHit(d,b,p.stop)||takeHit(d,b,p.take1)||d*(b.c-p.level)<0)skip(a,'INVALIDATED_BEFORE_ENTRY');return;}
  if(spec.maker){
   if(t>=p.first+10*M){skip(a,'LIMIT_NOT_FILLED');return;}
   if(a.orderAt===null){
    if(stopHit(d,b,p.stop)||takeHit(d,b,p.take1)){skip(a,'INVALIDATED_BEFORE_ENTRY');return;}
    if(d*((d===1?b.l:b.h)-p.level)<=0&&d*(b.c-p.level)>=0)a.orderAt=t+M;
    return;
   }
   // Retest must already be closed. Resting fill proxy requires open strictly
   // away from limit and price strictly THROUGH level, never a mere touch.
   // No actual queue, maker classification, or account fee is observable.
   if(t<a.orderAt)return;
   if(d*(b.o-p.level)<=0){skip(a,'LIMIT_MARKETABLE_OR_GAP');return;}
   if(d*((d===1?b.l:b.h)-p.level)>=0){if(takeHit(d,b,p.take1))skip(a,'TARGET_BEFORE_LIMIT');return;}
   if(!admit(p,a,spec,p.level,t))return;
   if(stopHit(d,b,a.stop))finish(a,p,'STOP',t+M,a.stop);
   // Do not credit a target on ambiguous entry candle.
   return;
  }
  if(t<a.scheduled){if(stopHit(d,b,p.stop)||takeHit(d,b,p.take1))skip(a,'INVALIDATED_BEFORE_ENTRY');return;}
  if(t!==a.scheduled||d*(b.o-p.level)<0||d*(p.take1-b.o)<=0){skip(a,'ENTRY_OUTSIDE_PLAN');return;}
  if(spec.context&&!session(p.symbol,p.evidence.group,t)){skip(a,'PROFILE_SESSION');return;}
  if(!admit(p,a,spec,b.o,t))return;
 }
 if(d*(b.o-a.stop)<=0){finish(a,p,'STOP_GAP',t,b.o);return;}
 if(d*(a.target-b.o)<=0){finish(a,p,'TARGET',t,a.target);return;}
 if(a.decayNext){finish(a,p,'TIME_DECAY_NEXT_OPEN',t,b.o);return;}
 if(stopHit(d,b,a.stop)){finish(a,p,'STOP',t+M,a.stop);return;}
 if(takeHit(d,b,a.target)){finish(a,p,'TARGET',t+M,a.target);return;}
 if(t+M>=p.first+spec.h*M){finish(a,p,'TIME',t+M,b.c);return;}
 a.mfe=Math.max(a.mfe,d*((d===1?b.h:b.l)-a.entry));
 if(spec.decay&&t+M>=a.entryAt+spec.h*M/2&&a.mfe<.6*p.evidence.atr)a.decayNext=true;
}
function record(s,p,keys=KEYS){
 const g=s.cohorts[p.phase][p.key],base=p.arms.BASE_30;
 for(const k of keys){const a=p.arms[k],z=g[k];z.expected++;inc(z.reasons,a.reason??a.state);
  if(a.state==='MISSING')z.missing++;else if(a.state==='SKIP')z.skipped++;else if(a.state==='DONE'){
   z.measured++;z.wins+=Number(a.net>0);z.net+=a.net;z.stress+=a.net-10;z.gains+=Math.max(0,a.net);z.losses+=Math.max(0,-a.net);
   const day=Math.floor(a.entryAt/DAY);if(!z.days.includes(day)&&z.days.length<32)z.days.push(day);
  }
  if(['DONE','SKIP'].includes(a.state)&&['DONE','SKIP'].includes(base.state)){
   const v=a.state==='DONE'?a.net:0,b=base.state==='DONE'?base.net:0;
   z.paired++;z.pairedNet+=v-b;z.pairedStress+=(a.state==='DONE'?v-10:0)-(base.state==='DONE'?b-10:0);
  }
 }
 s.resolved++;
}
export function stepMarketProfiles(prior,timing,rows,slot,now,researchMode=null){
 if(researchMode!==null&&!Object.hasOwn(FOCUSED_ARMS,researchMode))throw Error('UNKNOWN_REPLAY_MODE');
 if(prior&&(prior.researchMode??null)!==researchMode)throw Error('REPLAY_MODE_MISMATCH');
 const specs=researchMode===null?PROFILE_ARMS:FOCUSED_ARMS[researchMode],keys=Object.keys(specs);
 if(!int(slot)||slot%M||!int(now)||now<slot||now>=slot+M||prior?.slot>=slot)return prior??null;
 if(prior?.policy===PROFILE_POLICY&&prior.state==='INCOMPLETE')return prior;
 const s=prior?.policy===PROFILE_POLICY?structuredClone(prior):{policy:PROFILE_POLICY,since:slot,slot:slot-M,universeSize:MEMORY_SYMBOLS.length,cycles:0,missingCycles:0,inputMissing:0,offered:0,resolved:0,capacityRefused:0,spacingRefused:0,boundaryRefused:0,pending:[],last:{},cohorts:{TRAIN:metrics(keys),HOLDOUT:metrics(keys),FORWARD:metrics(keys)}};
 if(researchMode!==null)s.researchMode=researchMode;
 s.cycles++;s.missingCycles+=Math.max(0,(slot-s.slot)/M-1);s.slot=slot;
 const by=new Map();for(const r of rows??[])by.set(r.symbol,by.has(r.symbol)?null:r);
 const maps=new Map();function bars(symbol){if(!maps.has(symbol)){const m=new Map();for(const b of by.get(symbol)?.closedBars??[])m.set(b.t,m.has(b.t)?null:b);maps.set(symbol,m);}return maps.get(symbol);}
 const pending=[];
 for(const p of s.pending){
  const map=bars(p.symbol),end=Math.min(slot,p.first+WINDOW);
  while(p.cursor<end&&!keys.every(k=>terminal(p.arms[k]))){
   const b=map.get(p.cursor);if(!valid(b,p.cursor)){
    if(slot-p.cursor<=3*M)break;
    for(const a of Object.values(p.arms))if(!terminal(a))missing(a,'MISSING_CLOSED_PATH');break;
   }
   for(const k of keys)advanceProfileArm(p,p.arms[k],specs[k],b);p.cursor+=M;
  }
  if(p.cursor>=p.first+WINDOW)for(const a of Object.values(p.arms))if(!terminal(a))missing(a,'UNRESOLVED_HORIZON');
  if(keys.every(k=>terminal(p.arms[k])))record(s,p,keys);else pending.push(p);
 }
 s.pending=pending;
 if(timing?.slot!==slot){s.inputMissing++;return s;}
 const btc=by.get('BTCUSDT'),btcDir=btcDirection(btc,slot);
 for(const q of [...(timing.pending??[])].sort((a,b)=>String(a.id).localeCompare(String(b.id)))){
  if(q.checkFrom!==slot||q.observedAt!==now||!MEMORY_SYMBOLS.includes(q.symbol)||![1,-1].includes(q.d)||![q.level,q.stop,q.take1,q.target].every(pos)||q.d*(q.level-q.stop)<=0||q.d*(q.take1-q.level)<=0||q.d*(q.target-q.take1)<=0||!finite(q.cost)||q.cost<0||!(q.plan?.rewardBps>0)||!int(q.first)||q.first%M||q.first<=slot||q.first>slot+3*M||typeof q.id!=='string')continue;
  if(s.pending.some(p=>p.id===q.id))continue;
  s.offered++;
  if(phase(s,q.first)!==phase(s,q.first+WINDOW)){s.boundaryRefused++;continue;}
  // Identical sampling for all arms; at most one anchor per symbol per 30m.
  if(q.first-(s.last[q.symbol]??-Infinity)<30*M){s.spacingRefused++;continue;}
  if(s.pending.length>=MAX){s.capacityRefused++;continue;}
  const {id,symbol,d,first,checkFrom,level,stop,take1,target,cost}=q;
  const evidence=profileEvidence(q,by.get(symbol),btc,slot,btcDir);
  const p={id,symbol,d,first,checkFrom,level,stop,take1,target,cost,cursor:checkFrom,phase:phase(s,first),key:evidence.group+'/'+(d===1?'LONG':'SHORT'),evidence};
  p.arms=Object.fromEntries(keys.map(k=>[k,newArm(p,specs[k])]));s.last[symbol]=first;s.pending.push(p);
 }
 return s;
}
export function marketProfilesView(s,now){
 if(s?.policy!==PROFILE_POLICY||s.researchMode)return null;
 if(s.state==='INCOMPLETE')return {policy:PROFILE_POLICY,state:s.state,reason:s.reason,slot:s.slot,notTrade:true,ordersSent:0,automaticPromotion:false};
 const pass=(z,min)=>z.measured>=min&&z.days.length>=3&&z.expected>0&&z.missing/z.expected<=.05&&z.paired/z.expected>=.95&&z.net>0&&z.stress>0&&z.pairedNet>0&&z.pairedStress>0&&z.losses>0&&z.gains/z.losses>=1.25;
 const complete=!s.archiveGapRecovery&&s.slot>=s.since+SPAN,holdout=complete&&s.slot>=s.since+2*SPAN;
 const candidates=Object.fromEntries(COHORTS.map(k=>{
  const c=s.cohorts.TRAIN[k],h=s.cohorts.HOLDOUT[k];
  const arm=complete?KEYS.filter(a=>a!=='BASE_30'&&!PROFILE_ARMS[a].maker&&pass(c[a],100)).sort((a,b)=>c[b].pairedStress-c[a].pairedStress||a.localeCompare(b))[0]??null:null;
  return [k,{arm,holdoutPassed:!!(arm&&holdout&&pass(h[arm],60)),paperActivation:false}];
 }));
 return {policy:PROFILE_POLICY,state:now-s.slot>=3*M?'STALE':'SHADOW',slot:s.slot,since:s.since,phase:phase(s,s.slot),archiveGapRecovery:s.archiveGapRecovery??null,previousEpoch379:s.previousEpoch379??null,cycles:s.cycles,missingCycles:s.missingCycles,inputMissing:s.inputMissing,offered:s.offered,resolved:s.resolved,pending:s.pending.length,capacityRefused:s.capacityRefused,spacingRefused:s.spacingRefused,boundaryRefused:s.boundaryRefused,profiles:PROFILES,cohorts:s.cohorts,candidates,automaticPromotion:false,changesPortfolio:false,notTrade:true,ordersSent:0,notes:'Paired per-opportunity model, not portfolio return or actual fills. Frozen observed spread and ATR, same 31 symbols, no requests. 30m per-symbol sampling; 7d TRAIN and HOLDOUT, independent descriptive forward. Maker strict penetration proxy, fee sensitivity -6bps unverified; neither Maker arm is eligible for promotion. Actual fees, liquidity queue, funding, liquidation, portfolio drawdown and full Optuna replay not verified. No active config writes.'};
}



export {session as profileSession};
