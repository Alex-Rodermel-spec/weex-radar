// #370 read-only actual-kernel parity and isolated sampled portfolio replay.
// No exchange requests, live state writes, or portfolio activation.
import {isDeepStrictEqual} from 'node:util';
import {PILOT,applyOwnerPaperMode,applyDynamicCapacity,applyEntryQuality,stepUnifiedPilot,stepAdaptivePilot} from './unified-paper-pilot-347.mjs';
import {createUnifiedPaper,researchFillAdmission370} from './mega-unified-paper.mjs';
import {ARMS_370,GROUPS_370,ENTRY_EXIT_370,stepEntryExit370} from './entry-exit-370.mjs';
const M=60000,DAY=1440*M,CAP=250,finite=Number.isFinite,int=Number.isSafeInteger;
const flags={notTrade:true,ordersSent:0,automaticPromotion:false,changesPortfolio:false};
export function pilotReplay370(previous,current){
 const p=previous?.unifiedPilot,a=current?.unifiedPilot,slot=current?.slot,now=current?.canonicalDecision?.observedAt;
 if(p?.pilot!==PILOT||a?.pilot!==PILOT||!int(slot)||previous.slot!==slot-M||p.slot!==previous.slot||a.slot!==slot||!Array.isArray(current.rows)||new Set(current.rows.map(r=>r.symbol)).size!==current.rows.length||!int(now)||now<slot||now>=slot+M||current.canonicalDecision?.slot!==slot)return {state:'SOURCE_UNAVAILABLE',...flags};
 try{
  let next=applyOwnerPaperMode(p,slot);next=applyDynamicCapacity(next,slot);next=applyEntryQuality(next,slot);
  next=next.adaptive||next.state==='FINISHED'?stepAdaptivePilot(next,current.canonicalTiming,current.canonicalLifecycle,current.rows,slot,now,previous.decisionDesk??null,previous.dynamicDesk??null):stepUnifiedPilot(next,current.canonicalTiming,current.canonicalLifecycle,current.rows,slot,now);
  return {state:isDeepStrictEqual(next,a)?'EXACT_PILOT_STATE_MATCH':'PILOT_STATE_MISMATCH',slot,...flags};
 }catch{return {state:'PILOT_REPLAY_ERROR',slot,...flags};}
}
// A rollover seed is only accepted after verifying its immutable predecessor.
export function entryExitSeedLineage384(current,predecessor){
 const a=current?.entryExit370,slot=current?.slot,lineage=a?.previousEpoch379;
 if(!lineage)return predecessor==null?{}:null;
 const p=predecessor?.entryExit370;
 if(predecessor?.slot!==slot-M||p?.policy!==ENTRY_EXIT_370||p.state==='INCOMPLETE'||p.slot!==slot-M||!int(p.since)||p.since>p.slot||!int(p.cycles)||!Array.isArray(p.pending)||!p.cohorts)return null;
 const changed=(p.universeSize??31)!==a.universeSize;
 if(!changed&&!p.archiveGapRecovery)return null;
 const expected={checkpointSlot:p.slot,since:p.since,gaps:p.archiveGapRecovery??null,unresolved:p.pending.length,universeSize:p.universeSize??31,reason:changed?'NEW_PROSPECTIVE_RESEARCH_AFTER_UNIVERSE_CHANGE':'NEW_PROSPECTIVE_RESEARCH_AFTER_ARCHIVE_GAP'};
 return isDeepStrictEqual(expected,lineage)?{previousEpoch379:expected}:null;
}
export function entryExitReplay370(previous,current,{seedPrevious=null}={}){
 const a=current?.entryExit370,slot=current?.slot,now=current?.canonicalDecision?.observedAt;
 // Live replay callers already supply the preceding archived batch.
 if(previous&&a?.since===slot&&a.cycles===1&&a.previousEpoch379&&seedPrevious===null){seedPrevious=previous;previous=null;}
 const p=previous?.entryExit370??null;
 if(a?.policy!==ENTRY_EXIT_370||a.state==='INCOMPLETE'||a.slot!==slot||!int(now)||now<slot||now>=slot+M||current.canonicalDecision?.slot!==slot||!Array.isArray(current.rows)||new Set(current.rows.map(r=>r.symbol)).size!==current.rows.length||current.canonicalTiming?.slot!==slot)return {state:'SOURCE_UNAVAILABLE',...flags};
 if(p&&(previous?.slot!==slot-M||p.slot!==slot-M))return {state:'SOURCE_GAP',...flags};
 if(!p&&(a.since!==slot||a.cycles!==1))return {state:'SEED_UNAVAILABLE',...flags};
 try{
  const next=stepEntryExit370(p,current.canonicalTiming,current.rows,slot,now);
  if(!p){
   const lineage=entryExitSeedLineage384(current,seedPrevious);
   if(lineage===null)return {state:'SEED_LINEAGE_UNVERIFIED',slot,...flags};
   Object.assign(next,lineage);
  }
  return {state:isDeepStrictEqual(next,a)?(p?'EXACT_STATE_MATCH':'EXACT_SEED_MATCH'):'STATE_MISMATCH',slot,...flags};
 }catch{return {state:'REPLAY_ERROR',slot,...flags};}
}
export function createPortfolio370(start,selection){
 if(!int(start)||start%M||!selection||Object.keys(selection).length!==GROUPS_370.length||GROUPS_370.some(g=>!Object.hasOwn(selection,g)||(selection[g]!==null&&(!Object.hasOwn(ARMS_370,selection[g])||ARMS_370[selection[g]].maker))))throw Error('INVALID_PORTFOLIO_SELECTION');
 const arms=Object.fromEntries(GROUPS_370.flatMap(g=>['COMMON','SMART_LINKED'].map(src=>[g+'/'+src,'DELAY_0'])));
 const s=createUnifiedPaper(start,arms,{maxConcurrent:31,leverage:20});
 return {...s,selection:{...selection},research:{dynamicCapacity:true,minNetRR:1},sourceGaps:0,offeredFills:0,admittedFills:0};
}
const inc=(o,k)=>o[k]=(o[k]??0)+1;
export function stepPortfolio370(prior,events,rows,slot,now){
 if(prior.state!=='MODEL_RUNNING')return prior;
 const s=structuredClone(prior),fail=reason=>{s.state='INCOMPLETE';s.halt??=reason;s.sourceGaps++;return s;};
 if(!int(slot)||slot!==s.slot+M||!int(now)||now<slot||now>=slot+M)return fail('NONCONTIGUOUS_PORTFOLIO_INPUT');
 s.slot=slot;s.cycles++;
 const by=new Map();for(const r of rows??[])by.set(r.symbol,by.has(r.symbol)?null:r);
 const selected=events.filter(x=>s.selection[x.anchor.key]===x.key),marks=new Map();
 for(const ev of selected){
  if(ev.bar.t!==slot-M||marks.has(ev.anchor.id))return fail('LATE_OR_DUPLICATE_MODEL_BAR');
  marks.set(ev.anchor.id,ev);
 }
 // Same minute allocation ordering: entries before releasing existing reserves.
 // Stable planned RR ordering, then ID. Never rank with the eventual result.
 const rr=p=>{const risk=10000*p.d*(1-p.stop/p.level)+p.cost;return (10000*p.d*(p.target/p.level-1)-p.cost)/risk;};
 const fills=selected.filter(ev=>ev.entered).sort((a,b)=>rr(b.anchor)-rr(a.anchor)||a.anchor.id.localeCompare(b.anchor.id));
 for(const ev of fills){
  const {anchor:p,arm:a,bar:b}=ev,row=by.get(p.symbol);s.offeredFills++;
  if(!row||!int(row.at)||row.at<slot||row.at>now||a.entryAt!==b.t||a.entry!==b.o||!finite(a.cost)||a.cost!==p.cost)return fail('FILL_SOURCE_UNAVAILABLE');
  if(s.halt){inc(s.reasons,'RISK_HALT');continue;}
  const err=researchFillAdmission370(s,p,b,by,b.t);
  if(err)inc(s.reasons,err);else s.admittedFills++;
 }
 const keep=[];
 for(const p of s.positions){
  const ev=marks.get(p.id);
  if(!ev||ev.anchor.symbol!==p.symbol||ev.arm.entryAt!==p.entryAt||ev.arm.entry!==p.entryPrice)return fail('ACTIVE_POSITION_PATH_MISSING');
  const a=ev.arm,b=ev.bar;
  if(a.state==='DONE'){
   if(!finite(a.net)||!int(a.exitAt)||a.exitAt<b.t||a.exitAt>slot)return fail('EXIT_SOURCE_UNAVAILABLE');
   const net=p.notional*a.net/10000;s.balance+=net;s.daily[Math.floor(a.exitAt/DAY)]=(s.daily[Math.floor(a.exitAt/DAY)]??0)+net;
   s.history.push({id:p.id,symbol:p.symbol,direction:p.d===1?'LONG':'SHORT',arm:ev.key,entryAt:p.entryAt,exitAt:a.exitAt,notional:p.notional,plannedRisk:p.plannedRisk,netBeforeFunding:net,stressBeforeFunding:net-p.notional*.001,reason:a.reason,costBps:p.cost});
  }else if(a.state==='OPEN'){
   p.mark=b.c;p.markNetBeforeFunding=p.notional*(p.d*(b.c/p.entryPrice-1)-p.cost/10000);keep.push(p);
  }else return fail('ACTIVE_POSITION_UNRESOLVED');
 }
 s.positions=keep;s.equity=s.balance+keep.reduce((n,p)=>n+p.markNetBeforeFunding,0);s.peak=Math.max(s.peak,s.equity);s.maxDrawdown=Math.max(s.maxDrawdown,s.peak-s.equity);
 if(s.maxDrawdown>=CAP*.10||s.balance<=CAP*.90)s.halt??='TOTAL_DRAWDOWN';
 return s;
}
export function portfolioSummary370(s){
 const h=s.history,gains=h.reduce((n,x)=>n+Math.max(0,x.netBeforeFunding),0),losses=h.reduce((n,x)=>n+Math.max(0,-x.netBeforeFunding),0);
 return {state:s.state,halt:s.halt??null,cycles:s.cycles,sourceGaps:s.sourceGaps,trades:h.length,days:new Set(h.map(x=>Math.floor(x.exitAt/DAY))).size,open:s.positions.length,offeredFills:s.offeredFills,admittedFills:s.admittedFills,net:s.balance-CAP,stress:h.reduce((n,x)=>n+x.stressBeforeFunding,0),pf:losses>0?gains/losses:null,drawdown:s.maxDrawdown,leverage:20,reasons:s.reasons,...flags,fundingVerified:false,actualCostsVerified:false};
}
export function comparePortfolios370(base,challenger,min=60){
 const eligible=x=>x?.state==='MODEL_RUNNING'&&!x.halt&&x.sourceGaps===0&&x.open===0;
 if(!eligible(base)||!eligible(challenger))return 'INCOMPLETE_PORTFOLIO';
 if(challenger.trades<min||challenger.days<3)return 'INSUFFICIENT_PORTFOLIO_SAMPLE';
 if(!(challenger.net>0&&challenger.stress>0&&finite(challenger.pf)&&challenger.pf>=1.25&&challenger.net>base.net&&challenger.stress>base.stress&&challenger.drawdown<=12.5&&challenger.drawdown<=Math.max(1,base.drawdown)))return 'PORTFOLIO_REJECTED';
 return 'RESEARCH_PORTFOLIO_PASS';
}
