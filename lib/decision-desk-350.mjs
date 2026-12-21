// Common prospective comparison: same canonical seeds, same risk budget,
// no accounts/orders/notifications and no changes to frozen owner pilot #347 until independent owner gate.
import {createUnifiedPaper,stepUnifiedPaper} from './mega-unified-paper.mjs';
import {researchRiskPlan,earlyEntrySeed398} from './canonical-timing.mjs';
import {MEMORY_SYMBOLS,memoryGroup} from '../memory-universe.mjs';
import {CANDIDATE_SPECS,validateCandidatePlan378} from './dynamic-candidates-378.mjs';
import {beginDirectional416,directionalSeeds416,directionalTrades416,finishDirectional416,monitorDirectional416,directionalView416} from './directional-review-416.mjs';
const M=60000,DAY=1440*M,POLICY='decision-desk-350-v1',SPAN=7*DAY;
const finite=Number.isFinite,pos=x=>finite(x)&&x>0,int=Number.isSafeInteger;
const specs=Object.freeze({BASE_1:{count:1,timer:'DELAY_0'},BASE_3:{count:3,timer:'DELAY_0'},ROOM_3:{count:3,timer:'DELAY_0',room:true},RETEST_3:{count:3,timer:'RETEST_5',room:true},REVERSAL_3:{count:3,timer:'DELAY_0',room:true,exitPolicy:'REVERSAL'},BASE_1_X20:{count:1,timer:'DELAY_0',leverage:20},BASE_3_X20:{count:3,timer:'DELAY_0',leverage:20},BASE_5_X20:{count:5,timer:'DELAY_0',leverage:20},BASE_10_X20:{count:10,timer:'DELAY_0',leverage:20},DYNAMIC_X20:{count:31,timer:'DELAY_0',leverage:20,dynamicCapacity:true,shadowOnly:true}});
const arms=timer=>Object.fromEntries(['CRYPTO','METALS','FX','EQUITY'].flatMap(g=>['LONG','SHORT'].flatMap(d=>['COMMON','SMART_LINKED'].map(src=>[g+'/'+d+'/'+src,timer]))));
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
export function entryRoom(p,row,slot,{structure399=false}={}){
 const base={state:'UNKNOWN',barrier:null,roomBps:null,rank:null};
 if(![1,-1].includes(p?.d)||!pos(p.level)||!pos(p.stop)||!pos(p.target)||!finite(p.cost)||!int(slot))return base;
 const end=Math.floor(slot/(5*M))*5*M,map=new Map();
 for(const b of row?.closedBars??[])map.set(b.t,map.has(b.t)?null:b);
 const a=[];
 for(let t=end-180*M;t<end;t+=5*M){const b=Array.from({length:5},(_,i)=>map.get(t+i*M));if(!b.every((x,i)=>valid(x,t+i*M)))return base;a.push({h:Math.max(...b.map(x=>x.h)),l:Math.min(...b.map(x=>x.l)),c:b.at(-1).c});}
 const d=p.d,k=d===1?'h':'l',levels=[];
 // A pivot is known only after two following, already closed 5m bars.
 for(let i=2;i<a.length-2;i++){const x=a[i][k],neighbors=[a[i-2],a[i-1],a[i+1],a[i+2]].map(b=>b[k]);if(neighbors.every(y=>d*(x-y)>=0)&&neighbors.some(y=>d*(x-y)>0)&&d*(x-p.level)>=0)levels.push(x);}
 const barrier=levels.length?(d===1?Math.min(...levels):Math.max(...levels)):null;
 const targetRoom=10000*d*(p.target/p.level-1),room=barrier===null?targetRoom:Math.min(targetRoom,10000*d*(barrier/p.level-1));
 const risk=10000*d*(1-p.stop/p.level)+p.cost;
 if(!pos(risk)||!pos(targetRoom))return base;
 const out={state:room<=p.cost?'BLOCKED':barrier===null?'NO_OBSERVED_BARRIER':room<targetRoom?'LIMITED':'CLEAR',barrier,roomBps:room,netRoomBps:room-p.cost,rank:Math.max(0,(room-p.cost)/risk),asOf:end};
 if(structure399){
  // ATR12 is calculated on complete 5m bars; opposite pivot must already have two closed confirmation bars.
  const atr=a.slice(-12).reduce((sum,b,i)=>{const prev=a[a.length-13+i].c;return sum+Math.max(b.h-b.l,Math.abs(b.h-prev),Math.abs(b.l-prev));},0)/12;
  const opposite=d===1?'l':'h',pivots=[];
  for(let i=2;i<a.length-2;i++){
   const x=a[i][opposite],neighbors=[a[i-2],a[i-1],a[i+1],a[i+2]].map(b=>b[opposite]);
   if(d*(p.level-x)>0&&neighbors.every(y=>d*(x-y)<=0)&&neighbors.some(y=>d*(x-y)<0))pivots.push(x);
  }
  out.structure399={atr,oppositePivot:pivots.length?(d===1?Math.max(...pivots):Math.min(...pivots)):null,asOf:end};
 }
 return out;
}
// #414: causal execution-price quality. The existing confirmed 5m pivot
// routine is reused at the modeled open, not at an earlier proposed price.
const RECEIPT414=['RADAR','FORECAST','FOLLOWER'];
const CONFLICT414=['DIRECTION_CONFLICT','RECEIPT_ALIGNMENT_CONFLICT','RECEIPT_ID_CONFLICT','ENTRY_TIME_CONFLICT'];
export function receiptSnapshot414(decision,slot,now){
 if(decision?.slot!==slot||decision.observedAt!==now||!Array.isArray(decision.decisions)||!int(now)||now<slot||now>=slot+M)return null;
 const markets={};
 for(const d of decision.decisions){
  if(!MEMORY_SYMBOLS.includes(d.symbol))continue;
  if(Object.hasOwn(markets,d.symbol)){markets[d.symbol]=null;continue;}
  markets[d.symbol]={state:d.state,direction:d.direction,observedAt:d.observedAt,validCount:d.validCount??0,direct:(d.directReceiptSources??[]).filter(k=>RECEIPT414.includes(k)),reasons:(d.reasons??[]).filter(k=>CONFLICT414.includes(k)),earlyProvenance:(d.sources??[]).some(k=>k==='EARLY'||k==='EARLY_WEDGE')};
 }
 return {slot,observedAt:now,markets};
}
export function fillQuality414(p,entry,row,at,snapshot,{historical=false,minRoomR=.5,maxChaseBps=8}={}){
 const evidence={state:'MISSING_CONTEXT',direct:[],earlyProvenance:false,asOf:null};
 if(historical)evidence.state='HISTORICAL_RECEIPTS_UNAVAILABLE';
 else if(snapshot?.slot===at-M&&int(snapshot.observedAt)&&snapshot.observedAt>=at-M&&snapshot.observedAt<at&&snapshot.markets?.[p.symbol]){
  const d=snapshot.markets[p.symbol],direction=p.d===1?'LONG':'SHORT';
  evidence.asOf=snapshot.observedAt;
  evidence.earlyProvenance=d.earlyProvenance===true;
  // No receipt is not a contrary vote; declarations alone are not direct receipts.
  const fresh=int(d.observedAt)&&d.observedAt>=at-2*M&&d.observedAt<=snapshot.observedAt;
  if(fresh&&(d.reasons?.length||d.validCount>0&&d.direction&&d.direction!==direction))evidence.state='CONFLICT';
  else if(fresh&&d.state==='CANDIDATE_WATCH'&&d.direction===direction&&d.validCount>0&&d.direct?.length){evidence.state='DIRECT_ALIGNED';evidence.direct=[...new Set(d.direct.filter(k=>RECEIPT414.includes(k)))];if(!evidence.direct.length)evidence.state='NO_DIRECT_CONFIRMATION';}
  else evidence.state='NO_DIRECT_CONFIRMATION';
 }
 const room=entryRoom({...p,level:entry},row,at);
 const risk=pos(entry)?10000*p.d*(1-p.stop/entry)+p.cost+10:null;
 const roomR=room.state!=='UNKNOWN'&&pos(risk)?(room.roomBps-p.cost-10)/risk:null;
 const chaseBps=pos(entry)&&pos(p.level)?10000*p.d*(entry/p.level-1):null;
 const reason=evidence.state==='CONFLICT'?'RECEIPT_CONFLICT_AT_FILL':evidence.state==='MISSING_CONTEXT'?'RECEIPT_CONTEXT_MISSING':room.state==='UNKNOWN'||!finite(roomR)?'STRUCTURE_ROOM_UNKNOWN_AT_FILL':room.roomBps<=p.cost+10?'ROOM_BELOW_STRESS_COST_AT_FILL':roomR<minRoomR?'ROOM_BELOW_REQUIRED_R_AT_FILL':chaseBps>maxChaseBps?'CHASE_LIMIT':null;
 return {evidence,room,stressRoomR:roomR,chaseBps,reason};
}
// Frozen observation-time bracket alternative, never a hindsight extension.
 // Six 5m ATR is a fixed research cap, not a price forecast. A known barrier
 // limits the target. No fictitious S/R when no confirmed level exists.
export function replanStructure399(p,room,{tighten=false}={}){
 const q=room?.structure399,d=p?.d,atr=q?.atr;
 if(![1,-1].includes(d)||!pos(atr)||!int(q.asOf)||!int(p.checkFrom)||q.asOf>p.checkFrom||p.checkFrom-q.asOf>=5*M||![p.level,p.take1,p.stop,p.target].every(pos))return null;
 const distance=finite(room.barrier)?Math.min(6*atr,d*(room.barrier-p.level)):6*atr;
 const target=p.level+d*distance;
 let stop=p.stop;
 // Keep the original stop unless the confirmed pivot gives a tighter
 // protective level at least one ATR away. Never increase original price risk.
 if(tighten&&pos(q.oppositePivot)){
  const candidate=q.oppositePivot-d*.1*atr;
  if(pos(candidate)&&d*(p.level-candidate)>=atr&&d*(candidate-stop)>0)stop=candidate;
 }
 // Original first-target invalidation remains frozen; do not enter an
 // already extended move by moving the admission milestone further away.
 if(!pos(target)||d*(target-p.take1)<=0||d*(p.level-stop)<=0)return null;
 const plan=researchRiskPlan(d,p.level,stop,target,p.cost);
 if(!plan||!(plan.rewardBps>0))return null;
 return {...p,stop,target,plan,replan399:{originalStop:p.stop,originalTarget:p.target,atr,barrier:room.barrier??null,oppositePivot:q.oppositePivot??null,asOf:q.asOf,stopTightened:stop!==p.stop}};
}
const stats=()=>({trades:0,net:0,stress:0,wins:0,days:[],last:[]});
function createArm(slot,spec){return {ledger:{...createUnifiedPaper(slot,arms(spec.timer),{maxConcurrent:spec.count,leverage:spec.leverage??1}),research:{room:!!spec.room,exitPolicy:spec.exitPolicy??'BRACKET',...(spec.dynamicCapacity?{dynamicCapacity:true}:{})}},stats:stats(),eligible:0,roomBlocked:0,roomUnknown:0};}
const summary=a=>({state:a.ledger.state,startAt:a.ledger.startAt,maxConcurrent:a.ledger.maxConcurrent,leverage:a.ledger.leverage??1,cycles:a.ledger.cycles,missing:a.ledger.missingCycles,positions:a.ledger.positions.length,pending:a.ledger.pending.length,halt:a.ledger.halt??null,net:a.stats.net,stress:a.stats.stress,trades:a.stats.trades,wins:a.stats.wins,days:a.stats.days.length,drawdown:a.ledger.maxDrawdown,eligible:a.eligible,roomBlocked:a.roomBlocked,roomUnknown:a.roomUnknown,last:a.stats.last,reasons:a.ledger.reasons});
const qualifies=(x,base,min)=>x&&base&&x.state==='MODEL_RUNNING'&&!x.halt&&base.state==='MODEL_RUNNING'&&!base.halt&&x.trades>=min&&x.days>=3&&x.net>0&&x.stress>0&&x.net>base.net&&x.stress>base.stress&&x.drawdown<=25&&x.missing/Math.max(1,x.cycles+x.missing)<=.05&&base.missing/Math.max(1,base.cycles+base.missing)<=.05;
function pack(a){const l=a.ledger;for(const h of l.history){const q=a.stats;q.trades++;q.net+=h.netBeforeFunding;q.stress+=h.stressBeforeFunding;q.wins+=Number(h.netBeforeFunding>0);const day=Math.floor(h.exitAt/DAY);if(!q.days.includes(day))q.days.push(day);q.last.push({id:h.id,symbol:h.symbol,direction:h.direction,entryAt:h.entryAt,exitAt:h.exitAt,net:h.netBeforeFunding,reason:h.reason});q.last=q.last.slice(-6);}l.history=[];l.seen=l.seen.slice(-256);for(const d of Object.keys(l.daily))if(Number(d)<Math.floor(l.slot/DAY)-2)delete l.daily[d];}
const BASE='BASE_1';
const govern=(s)=>s.governance??={active:BASE,status:'BASELINE',activatedAt:null,events:[],epoch:1};
function event(s,slot,status,active,reason){
 const g=govern(s);g.active=active;g.status=status;g.activatedAt=active===BASE?null:slot;
 g.events.push({at:slot,status,active,reason,epoch:g.epoch});g.events=g.events.slice(-16);
}
function phaseReset(s,slot,phase){
 s.phase=phase;s.phaseCycles=0;s.phaseInputMissing=0;s.phaseStart=slot;s.phaseEnd=slot+SPAN;
 s.arms=Object.fromEntries(Object.entries(specs).map(([k,v])=>[k,createArm(slot,v)]));
}
function monitor(s,slot){
 const g=govern(s);if(g.active===BASE)return;
 const a=s.arms[g.active],b=s.arms[BASE];
 if(!a||!b){event(s,slot,'ROLLED_BACK',BASE,'MISSING_COMPARATOR');return;}
 const x=summary(a),y=summary(b);
 const bad=x.state!=='MODEL_RUNNING'||x.halt||y.state!=='MODEL_RUNNING'||y.halt||
  x.drawdown>=12.5||x.net<=-2.5||
  x.trades>=20&&x.stress-y.stress<=-2.5||
  (s.phaseCycles??0)>=60&&((s.phaseInputMissing??0)/(s.phaseCycles??1)>.05||x.missing/Math.max(1,x.cycles+x.missing)>.05||y.missing/Math.max(1,y.cycles+y.missing)>.05);
 if(bad)event(s,slot,'ROLLED_BACK',BASE,'FORWARD_DETERIORATION_OR_COVERAGE');
}
function finishPhase(s,slot){
 const results=Object.fromEntries(Object.entries(s.arms).map(([k,a])=>[k,summary(a)]));
 const g=govern(s);
 const sameWindow=Object.values(s.arms).every(a=>a.ledger.startAt===s.phaseStart);
 if(!sameWindow){s.preExpansionReview={phase:s.phase,start:s.phaseStart,end:slot,results};s.nomination=null;event(s,slot,'BASELINE',BASE,'COMPARISON_WINDOW_EXPANDED');phaseReset(s,slot,'TRAIN');return;}
 const complete=slot===s.phaseEnd&&(s.phaseCycles??0)>=SPAN/M*.95&&(s.phaseInputMissing??0)/Math.max(1,s.phaseCycles??0)<=.05&&Object.values(s.arms).every(a=>a.ledger.positions.length===0&&a.ledger.pending.length===0&&a.ledger.state==='MODEL_RUNNING'&&!a.ledger.halt);
 if(s.phase==='TRAIN'){
  s.train=results;s.nomination=complete?Object.keys(specs).filter(k=>k!=='BASE_1'&&!specs[k].shadowOnly&&qualifies(results[k],results.BASE_1,100)).sort((a,b)=>results[b].stress-results[a].stress||a.localeCompare(b))[0]??null:null;
  phaseReset(s,slot,'HOLDOUT');
 }else if(s.phase==='HOLDOUT'){
  s.holdout=results;
  const passed=complete&&s.nomination&&qualifies(results[s.nomination],results.BASE_1,60);
  s.review=passed?'PAPER_QUALIFIED':s.nomination?'HOLDOUT_REJECTED':'NO_TRAIN_WINNER';
  if(passed){event(s,slot,'PAPER_SELECTED',s.nomination,'TRAIN_AND_HOLDOUT_PASSED');phaseReset(s,slot,'MONITOR');}
  else {if(g.active!==BASE)event(s,slot,'ROLLED_BACK',BASE,'HOLDOUT_NOT_QUALIFIED');else event(s,slot,'BASELINE',BASE,s.review);g.epoch++;s.nomination=null;phaseReset(s,slot,'TRAIN');}
 }else if(s.phase==='MONITOR'){
  s.monitorResult=results;
  if(g.active!==BASE&&(!complete||!qualifies(results[g.active],results.BASE_1,20)))event(s,slot,'ROLLED_BACK',BASE,'MONITOR_NOT_QUALIFIED');
  else if(g.active!==BASE){g.status='PAPER_SELECTED';g.events.push({at:slot,status:'MONITOR_PASSED',active:g.active,epoch:g.epoch});g.events=g.events.slice(-16);}
  g.epoch++;s.nomination=null;phaseReset(s,slot,'TRAIN');
 }
}
export function stepDecisionDesk(prior,timing,lifecycle,rows,slot,now){
 if(!int(slot)||slot%M||!int(now)||now<slot||now>=slot+M||prior?.slot>=slot)return prior??null;
 const s=prior?.policy===POLICY?structuredClone(prior):{policy:POLICY,phase:'TRAIN',since:slot,phaseStart:slot,phaseEnd:slot+SPAN,slot:slot-M,cycles:0,missingCycles:0,nomination:null,arms:Object.fromEntries(Object.entries(specs).map(([k,v])=>[k,createArm(slot,v)])),recent:[]};
 if(s.phase==='INCOMPLETE')return s;
 govern(s);
 // New arms start prospectively. Existing results and pending positions remain.
 for(const [k,spec] of Object.entries(specs))if(!s.arms[k])s.arms[k]=createArm(slot,spec);
 if(s.phase==='COMPLETE'){event(s,slot,'BASELINE',BASE,'LEGACY_REVIEW_RESTART');phaseReset(s,slot,'TRAIN');}
 s.cycles++;s.missingCycles+=Math.max(0,(slot-s.slot)/M-1);s.slot=slot;
 if(slot>=s.phaseEnd)finishPhase(s,slot);
 s.phaseCycles=(s.phaseCycles??0)+1;
 s.lastInputFresh=timing?.slot===slot&&lifecycle?.slot===slot&&lifecycle.observedAt===now;
 if(!s.lastInputFresh)s.phaseInputMissing=(s.phaseInputMissing??0)+1;
 const by=new Map(rows.map(r=>[r.symbol,r])),seeds=[];
 if(slot+34*M<s.phaseEnd&&timing?.slot===slot&&lifecycle?.slot===slot&&lifecycle.observedAt===now)for(const p of timing.pending??[]){
  if(p.checkFrom!==slot||p.observedAt!==now||!MEMORY_SYMBOLS.includes(p.symbol))continue;
  const r=lifecycle.records?.[p.id],d=p.d===1?'LONG':'SHORT';
  if(!r||r.firstSeenAt!==now||r.state!=='WAIT_ENTRY_CHECK'||r.commonState==='NOT_READY'||r.direction!==d||r.symbol!==p.symbol||r.entryAt!==p.first||p.key!==memoryGroup(p.symbol)+'/'+d)continue;
  const plan=researchRiskPlan(p.d,p.level,p.stop,p.target,p.cost);if(!plan||plan.rewardBps<=0)continue;
  const room=entryRoom(p,by.get(p.symbol),slot);
  const {id,symbol,key,source,first,checkFrom,observedAt,level,stop,take1,target,cost}=p;
  seeds.push({id,symbol,key,source,first,checkFrom,observedAt,level,stop,take1,target,cost,d:p.d,plan,room});
  s.recent.push({id,symbol,direction:d,at:slot,room,netRR:plan.netRR});
 }
 s.recent=s.recent.slice(-25);
 for(const [k,a] of Object.entries(s.arms)){
  const spec=specs[k],selected=seeds.filter(p=>{if(!spec.room)return true;if(p.room.state==='UNKNOWN'){a.roomUnknown++;return false;}if(p.room.state==='BLOCKED'){a.roomBlocked++;return false;}return true;});
  a.eligible+=selected.length;a.ledger=stepUnifiedPaper(a.ledger,selected,rows,slot,now);pack(a);
 }
 monitor(s,slot);
 return s;
}
// A decision must be committed in the preceding minute, never taken from
// the current cycle's outcomes. Research failure means pause, not fresh entry.
export function paperResearchPolicy(s,slot){
 if(s?.policy!==POLICY||s.slot!==slot-M||s.lastInputFresh!==true||!['TRAIN','HOLDOUT','MONITOR'].includes(s.phase))return null;
 const g=s.governance,active=g?.active??BASE;
 if(!specs[active]||specs[active].shadowOnly||active!==BASE&&(g.status!=='PAPER_SELECTED'||!int(g.activatedAt)||g.activatedAt>=slot))return null;
 const spec=specs[active],base=s.arms?.BASE_1?.ledger,chosen=s.arms?.[active]?.ledger;
 if(!base||!chosen||base.state!=='MODEL_RUNNING'||base.halt||chosen.state!=='MODEL_RUNNING'||chosen.halt)return null;
 return {name:active,generation:g?.activatedAt??null,count:spec.count,leverage:spec.leverage??1,arms:arms(spec.timer),room:!!spec.room,exitPolicy:spec.exitPolicy??'BRACKET'};
}
export function baselinePaperPolicy(){return {name:BASE,generation:null,count:1,leverage:1,arms:arms('DELAY_0'),room:false,exitPolicy:'BRACKET'};}
export function decisionDeskView(s){
 if(s?.policy!==POLICY)return null;
 return {policy:POLICY,state:s.phase,slot:s.slot,since:s.since,phaseEnd:s.phaseEnd,cycles:s.cycles,missingCycles:s.missingCycles,phaseInputMissing:s.phaseInputMissing??0,reason:s.reason??null,nomination:s.nomination,review:s.review??null,governance:s.governance??{active:'BASE_1',status:'BASELINE',epoch:1,events:[]},arms:Object.fromEntries(Object.entries(s.arms??{}).map(([k,a])=>[k,summary(a)])),train:s.train??null,holdout:s.holdout??null,monitorResult:s.monitorResult??null,preExpansionReview:s.preExpansionReview??null,recent:s.recent,notTrade:true,ordersSent:0,changesPortfolio:false,automaticPromotion:false,automaticPaperSelection:true,riskBudgetPct:.5,notes:'Same prospective candidate stream and $250 research reference. TRAIN 7d, HOLDOUT 7d, MONITOR 7d, repeat. Min 100/60/20 closed, 3 dates, positive net/stress vs BASE_1, coverage and loss checks. Selected policy may be used only in paper continuation after immutable #347 ends. No real orders or notification changes. Funding and exchange liquidation model unknown. X20 arms are margin simulations; common-window comparison required. DYNAMIC_X20 is shadow-only, one position per symbol, remaining risk allocation capped at 0.5%, no auto-promotion.'};
}
export function marketDesk(batch,now){
 const slot=batch?.slot,stale=!int(slot)||!int(batch?.completedAt)||batch.completedAt>now||now-batch.completedAt>180000;
 const by=new Map((batch?.rows??[]).map(r=>[r.symbol,r])),partial=new Map((batch?.partialMarkets??[]).map(r=>[r.symbol,r])),missing=new Map((batch?.missing??[]).map(r=>[r.symbol,r.reason])),decisions=new Map((batch?.canonicalDecision?.decisions??[]).map(r=>[r.symbol,r])),p=batch?.unifiedPilot,desk=batch?.decisionDesk;
 const items=MEMORY_SYMBOLS.map(symbol=>{
  const r=by.get(symbol),q=partial.get(symbol),d=decisions.get(symbol),open=(p?.positions??[]).find(x=>x.symbol===symbol),pending=(p?.pending??[]).filter(x=>x.symbol===symbol).sort((a,b)=>(a.scheduledAt??a.first)-(b.scheduledAt??b.first))[0],recent=(p?.audit??[]).filter(x=>x.symbol===symbol).at(-1),room=(desk?.recent??[]).filter(x=>x.symbol===symbol).at(-1);
  const coverage=stale?'STALE':r?'FULL':q?'PRICE_ONLY':'NO_DATA';
  const bias=r?.mtf?.frames?.[5]?.dir,watch=r?.mtf?.decision,dir=open?(open.d===1?'LONG':'SHORT'):pending?(pending.d===1?'LONG':'SHORT'):coverage==='FULL'?(d?.direction??(watch==='LONG_WATCH'?'LONG':watch==='SHORT_WATCH'?'SHORT':bias===1?'LONG':bias===-1?'SHORT':null)):null;
  const state=open?'PAPER_OPEN':pending?'PAPER_PENDING':coverage!=='FULL'?coverage:r.sessionPreference==='OUTSIDE_MODEL_SESSION'?'OUTSIDE_MODEL_SESSION':d?.state==='CANDIDATE_WATCH'||['LONG_WATCH','SHORT_WATCH'].includes(watch)?'WATCH':'NO_ENTRY';
  return {symbol,group:memoryGroup(symbol),coverage,state,direction:dir,price:r?.closedBars?.at(-1)?.c??q?.close??null,priceType:r?'CLOSED_1M':q?'PRICE_ONLY':null,lastClosedAt:r?.closedBars?.at(-1)?.t===slot-M?slot:null,nextCheckAt:stale?null:slot+M,entryAt:open?.entryAt??pending?.scheduledAt??null,net:open?.markNetBeforeFunding??null,reason:coverage==='FULL'?(state==='NO_ENTRY'?d?.reasons?.[0]??r.mtf?.reason??null:null):missing.get(symbol)??coverage,lastRejection:recent?{reason:recent.reason,at:recent.at}:null,room:room?{...room.room,at:room.at}:null};
 });
 return {policy:'market-desk-350-v1',state:stale?'STALE':'OBSERVED',slot,items,notTrade:true,ordersSent:0};
}

/* Same engine and 0.5% aggregate planned risk as the owner's #361.
   Separate comparison epoch; never promotes a fixed-count or single-trade study. */
export const DYNAMIC_POLICY='dynamic-paper-selection-363-v1';
const DBASE='DYN_RR1',DS=Object.freeze({
 DYN_RR1:{timer:'DELAY_0'},
 DYN_CHASE8:{timer:'DELAY_0',maxChaseBps:8},
 DYN_DELAY5:{timer:'DELAY_5'},
 DYN_ROOM:{timer:'DELAY_0',room:true},
 DYN_REVERSAL:{timer:'DELAY_0',exitPolicy:'REVERSAL'}
});
const dynamicArm=(slot,spec)=>({ledger:{...createUnifiedPaper(slot,arms(spec.timer),{maxConcurrent:spec.count??MEMORY_SYMBOLS.length,leverage:20}),research:{dynamicCapacity:true,minNetRR:1,room:!!spec.room,exitPolicy:spec.exitPolicy??'BRACKET',...(spec.maxChaseBps===undefined?{}:{maxChaseBps:spec.maxChaseBps})}},stats:{...stats(),gains:0,losses:0},eligible:0,roomBlocked:0,roomUnknown:0});
function dynamicSummary(a){const q=summary(a),g=a.stats.gains,l=a.stats.losses;return {...q,gains:g,losses:l,pf:l>0?g/l:null};}
function dynamicPack(a){for(const h of a.ledger.history){if(h.netBeforeFunding>0)a.stats.gains+=h.netBeforeFunding;else a.stats.losses-=h.netBeforeFunding;}pack(a);}
// Freeze at the beginning of a new prospective TRAIN epoch. A nomination
// can never alter an existing TRAIN/HOLDOUT/MONITOR cohort or its comparator.
function dynSpecs(s){
 const plan=validateCandidatePlan378(s.candidatePlan,s.candidateEpochStartedAt);
 return {...DS,...(s.capacityResearch408?{DYN_CAP3:{timer:'DELAY_0',count:3}}:{}),...Object.fromEntries((plan?.ids??[]).map(id=>[id,CANDIDATE_SPECS[id]]))};
}
function dynReset(s,slot,phase){
 if(phase==='TRAIN'){
  // Add only at a natural fresh TRAIN boundary; never alter a frozen cohort.
  if(s.arms)s.capacityResearch408=true;
  const offline=validateCandidatePlan378(s.queuedOptunaPlan,slot);
  s.candidatePlan=offline??validateCandidatePlan378(s.queuedCandidatePlan,slot);
  if(offline){s.usedOptunaSources=[...(s.usedOptunaSources??[]),offline.sourceSha256].slice(-8);s.queuedOptunaPlan=null;}
  s.candidateEpochStartedAt=s.candidatePlan?slot:null;
  s.candidateEvidence=null;
 }
 s.phase=phase;s.phaseStart=slot;s.phaseEnd=slot+SPAN;s.phaseCycles=0;s.phaseMissing=0;
 s.arms=Object.fromEntries(Object.entries(dynSpecs(s)).map(([k,v])=>[k,dynamicArm(slot,v)]));
}
function candidateWindows378(s,slot){
 const e=s.candidateEvidence,p=validateCandidatePlan378(s.candidatePlan,s.candidateEpochStartedAt);
 return !!p&&p.ids.includes(s.active)&&e?.trainStart===s.candidateEpochStartedAt&&e.trainEnd===e.trainStart+SPAN&&e.holdoutStart===e.trainEnd&&e.holdoutEnd===e.holdoutStart+SPAN&&e.holdoutEnd===s.phaseStart&&s.activatedAt===e.holdoutEnd&&s.activatedAt<slot;
}
function dynEvent(s,slot,status,active,reason){s.active=active;s.status=status;s.activatedAt=active===DBASE?null:slot;s.events.push({at:slot,status,active,reason});s.events=s.events.slice(-24);}
function dynPass(x,b,n){return qualifies(x,b,n)&&b.trades>=n&&b.days>=3&&finite(x.pf)&&x.pf>=1.25&&x.drawdown<=12.5&&x.drawdown<=Math.max(1,b.drawdown);}
const dynArmComplete=(s,k)=>{const a=s.arms[k];return a?.ledger.startAt===s.phaseStart&&a.ledger.state==='MODEL_RUNNING'&&!a.ledger.halt&&!a.ledger.positions.length&&!a.ledger.pending.length;};
// A failed extra hypothesis does not invalidate the original comparators.
function dynComplete(s,slot){const expected=Object.keys(dynSpecs(s));return slot===s.phaseEnd&&s.phaseCycles>=SPAN/M*.95&&s.phaseMissing/Math.max(1,s.phaseCycles)<=.05&&Object.keys(s.arms).length===expected.length&&Object.keys(DS).every(k=>dynArmComplete(s,k));}
function dynCandidatePass(s,k,x,b,min){
 return dynPass(x,b,min)&&(!(Object.hasOwn(CANDIDATE_SPECS,k)||k==='DYN_CAP3')||(dynArmComplete(s,k)&&b.trades>=min&&b.days>=3));
}
function finishDynamic(s,slot){
 const r=Object.fromEntries(Object.entries(s.arms).map(([k,a])=>[k,dynamicSummary(a)])),complete=dynComplete(s,slot);
 if(s.phase==='TRAIN'){
  s.train=r;s.nomination=complete?Object.keys(dynSpecs(s)).filter(k=>k!==DBASE&&dynCandidatePass(s,k,r[k],r[DBASE],100)).sort((a,b)=>r[b].stress-r[a].stress||a.localeCompare(b))[0]??null:null;
  if(s.candidatePlan)s.candidateEvidence=complete?{trainStart:s.phaseStart,trainEnd:slot}:null;
  s.review=s.nomination?'HOLDOUT_PENDING':complete?'NO_TRAIN_WINNER':'TRAIN_INCOMPLETE';
  // No nominee means there is no independent hypothesis to validate. Retain
  // the completed TRAIN snapshot, keep the control, and start the next frozen
  // candidate epoch immediately instead of consuming seven idle HOLDOUT days.
  if(s.nomination)dynReset(s,slot,'HOLDOUT');
  else{dynEvent(s,slot,'BASELINE',DBASE,s.review);dynReset(s,slot,'TRAIN');}
 }else if(s.phase==='HOLDOUT'){
  s.holdout=r;const passed=complete&&s.nomination&&dynCandidatePass(s,s.nomination,r[s.nomination],r[DBASE],60);
  if(passed){
   if(s.candidatePlan&&s.candidateEvidence)s.candidateEvidence={...s.candidateEvidence,holdoutStart:s.phaseStart,holdoutEnd:slot};
   s.review='PAPER_QUALIFIED';dynEvent(s,slot,'PAPER_SELECTED',s.nomination,'TRAIN_AND_HOLDOUT_PASSED');dynReset(s,slot,'MONITOR');
  }
  else{s.review=complete?(s.nomination?'HOLDOUT_REJECTED':'NO_TRAIN_WINNER'):'HOLDOUT_INCOMPLETE';dynEvent(s,slot,'BASELINE',DBASE,s.review);s.nomination=null;dynReset(s,slot,'TRAIN');}
 }else{
  s.monitor=r;s.review=complete&&s.active!==DBASE&&dynCandidatePass(s,s.active,r[s.active],r[DBASE],20)?'MONITOR_PASSED':'MONITOR_NOT_QUALIFIED';
  // Every generation expires after its monitoring window. Requalify from new data.
  dynEvent(s,slot,'BASELINE',DBASE,s.review);s.nomination=null;dynReset(s,slot,'TRAIN');
 }
}
// #396: a bounded, sample-driven prospective comparison inside the existing
// desk. Fixed independent paper reference, with a separate stronger owner gate.
export const EXECUTION396='execution-challenge-396-v1';
export const EXECUTION_ARMS396=Object.freeze({
 BASE_30:Object.freeze({timer:'DELAY_0'}),
 HOLD_120:Object.freeze({timer:'DELAY_0',horizon396:120}),
 RETEST_30:Object.freeze({timer:'RETEST_5',horizon396:30,allowBetterRetest396:true,maxChaseBps:8}),
 RETEST_PROTECT_120:Object.freeze({timer:'RETEST_5',horizon396:120,allowBetterRetest396:true,maxChaseBps:8,exitPolicy:'PROTECT_1R'})
});
export const EXECUTION397='execution-management-397-v1';
// Keep owner-style direct entry fixed to isolate the effect of exit management.
// Retest is already tested by the separate #396 epoch.
const managed={timer:'DELAY_0',horizon396:120};
export const EXECUTION_ARMS397=Object.freeze({
 BASE_30:EXECUTION_ARMS396.BASE_30,
 HOLD_BRACKET_120:Object.freeze({...managed}),
 PARTIAL_120:Object.freeze({...managed,exitPolicy:'PARTIAL_1R'}),
 TRAIL_120:Object.freeze({...managed,exitPolicy:'TRAILING'}),
 STRUCTURE_120:Object.freeze({...managed,exitPolicy:'STRUCTURE_MANAGED'})
});
// #398: historical Optuna nominated this exact fixed combination in both
// directions; NOT a pass. Same prospective engine and matched control.
export const EXECUTION398='execution-entry-398-v1';
export const EXECUTION_ARMS398=Object.freeze({
 BASE_30:EXECUTION_ARMS396.BASE_30,
 EARLY_CHASE8_H30:Object.freeze({timer:'DELAY_0',horizon396:30,maxChaseBps:8,early:true})
});
export const EXECUTION399='execution-structure-399-v1';
export const EXECUTION_ARMS399=Object.freeze({BASE_30:EXECUTION_ARMS396.BASE_30,HOLD_BRACKET_120:EXECUTION_ARMS397.HOLD_BRACKET_120,STRUCTURE_TP_120:Object.freeze({...managed,replan399:'TP'}),STRUCTURE_TPSL_120:Object.freeze({...managed,replan399:'TPSL'})});
// New epoch only: same existing matched portfolio/retest/exit kernel. No
// mutation to #396–399, no owner promotion until a separate reviewed bridge.
export const EXECUTION414='execution-quality-414-v1';
export const EXECUTION_ARMS414=Object.freeze({
 BASE_30:Object.freeze({timer:'DELAY_0',guard414:'AUDIT'}),
 ROOM_DIRECT_H30:Object.freeze({timer:'DELAY_0',horizon396:30,maxChaseBps:8,guard414:'ROOM'}),
 ROOM_COST_DIRECT_H30:Object.freeze({timer:'DELAY_0',horizon396:30,maxChaseBps:20,minRoomR414:0,guard414:'ROOM'}),
 CONFIRMED_ROOM_COST_H30:Object.freeze({timer:'DELAY_0',horizon396:30,maxChaseBps:20,minRoomR414:0,guard414:'CONFIRMED'}),
 ROOM_COST_RETEST_H30:Object.freeze({timer:'RETEST_5',horizon396:30,allowBetterRetest396:true,maxChaseBps:8,minRoomR414:0,guard414:'ROOM'}),
 ROOM_COST_RETEST_MANAGED_H120:Object.freeze({timer:'RETEST_5',horizon396:120,allowBetterRetest396:true,maxChaseBps:8,minRoomR414:0,exitPolicy:'STRUCTURE_MANAGED',guard414:'ROOM'})
});
const EBASE='BASE_30',EMIN={TRAIN:30,HOLDOUT:20,MONITOR:20},EMIN397={TRAIN:100,HOLDOUT:60,MONITOR:20};
const executionSpecs=s=>s.policy===EXECUTION414?EXECUTION_ARMS414:s.policy===EXECUTION399?EXECUTION_ARMS399:s.policy===EXECUTION398?EXECUTION_ARMS398:s.policy===EXECUTION397?EXECUTION_ARMS397:EXECUTION_ARMS396;
const executionMin=s=>s.policy===EXECUTION396?EMIN:EMIN397;
function executionArm396(slot,spec){
 const a=dynamicArm(slot,spec);
 if(spec.horizon396)Object.assign(a.ledger.research,{policy396:'EXECUTION_CHALLENGE',horizon396:spec.horizon396,allowBetterRetest396:spec.allowBetterRetest396===true});
 a.bySide={};if(spec.guard414){a.ledger.research.guard414=spec.guard414;a.ledger.research.minRoomR414=spec.minRoomR414??.5;a.byEvidence414={};}if(spec.replan399)a.replanned={eligible:0,unavailable:0,originalRejected:0,wins:0,net:0,stress:0};return a;
}
function executionReset396(s,slot,phase){
 s.phase=phase;s.phaseStart=slot;s.phaseCycles=0;s.phaseMissing=0;s.opportunities=0;s.draining=false;
 s.arms=Object.fromEntries(Object.entries(executionSpecs(s)).map(([k,v])=>[k,executionArm396(slot,v)]));
}
const executionSnapshot396=s=>Object.fromEntries(Object.entries(s.arms).map(([k,a])=>[k,{...dynamicSummary(a),bySide:a.bySide,...(a.replanned?{replanned:a.replanned}:{}),...(a.byEvidence414?{byEvidence414:a.byEvidence414,fillAudit414:a.ledger.fillAudit414??null}:{})}]));
function executionEvent396(s,slot,status,reason){
 s.events.push({at:slot,status,reason,active:s.active,phase:s.phase});s.events=s.events.slice(-24);
}
function executionFinish396(s,slot){
 const r=executionSnapshot396(s),base=r[EBASE],min=executionMin(s)[s.phase],coverage=s.phaseMissing/Math.max(1,s.phaseCycles)<=.05;
 try{finishDirectional416(s,slot);}catch{delete s.direction416;/* isolated diagnostics only */}
 const qualityControl=k=>s.policy!==EXECUTION414?true:k==='CONFIRMED_ROOM_COST_H30'?r.ROOM_COST_DIRECT_H30?.trades>=min&&r.ROOM_COST_DIRECT_H30.days>=3&&dynPass(r[k],r.ROOM_COST_DIRECT_H30,min):k==='ROOM_COST_RETEST_MANAGED_H120'?r.ROOM_COST_RETEST_H30?.trades>=min&&r.ROOM_COST_RETEST_H30.days>=3&&dynPass(r[k],r.ROOM_COST_RETEST_H30,min):true;
 const pass=k=>qualityControl(k)&&coverage&&base.trades>=min&&base.days>=3&&dynPass(r[k],base,min)&&(![EXECUTION397,EXECUTION399].includes(s.policy)||k==='HOLD_BRACKET_120'||r.HOLD_BRACKET_120?.trades>=min&&r.HOLD_BRACKET_120.days>=3&&dynPass(r[k],r.HOLD_BRACKET_120,min));
 s.completed.push({phase:s.phase,from:s.phaseStart,to:slot,opportunities:s.opportunities,missing:s.phaseMissing,nomination:s.nomination,results:r});
 s.completed=s.completed.slice(-3);
 if(s.phase==='TRAIN'){
  s.nomination=Object.keys(executionSpecs(s)).filter(k=>k!==EBASE&&pass(k)).sort((a,b)=>r[b].stress-r[a].stress||a.localeCompare(b))[0]??null;
  if(s.nomination){executionEvent396(s,slot,'HOLDOUT_PENDING','TRAIN_NOMINATION_ONLY');executionReset396(s,slot+M,'HOLDOUT');}
  else {executionEvent396(s,slot,'NO_WINNER','TRAIN_GATE_NOT_MET');executionReset396(s,slot+M,'TRAIN');}
 }else if(s.phase==='HOLDOUT'){
  if(s.nomination&&pass(s.nomination)){s.active=s.nomination;executionEvent396(s,slot,'SHADOW_SELECTED','INDEPENDENT_HOLDOUT_PASSED');executionReset396(s,slot+M,'MONITOR');}
  else{s.active=EBASE;s.nomination=null;executionEvent396(s,slot,'HOLDOUT_REJECTED','GATE_NOT_MET');executionReset396(s,slot+M,'TRAIN');}
 }else{
  s.active=EBASE;s.nomination=null;executionEvent396(s,slot,'SHADOW_BASELINE','MONITOR_ENDED_REQUALIFY');executionReset396(s,slot+M,'TRAIN');
 }
}
export function stepExecutionChallenge396(prior,seeds,rows,slot,now,fresh,version=EXECUTION396,decision=null){
 if(!int(slot)||slot%M||!int(now)||now<slot||now>=slot+M||prior?.slot>=slot)return prior??null;
 const s=prior?.policy===version?structuredClone(prior):{policy:version,since:slot,slot:slot-M,state:'RUNNING',active:EBASE,nomination:null,events:[],completed:[]};
 if(s.state!=='RUNNING')return s;
 if(!s.arms)executionReset396(s,slot,'TRAIN');
 if(!Object.hasOwn(executionMin(s),s.phase)||Object.keys(executionSpecs(s)).some(k=>!s.arms[k]))return {...s,state:'INCOMPLETE',reason:'SCHEMA_MISMATCH'};
 const gap=Math.max(0,(slot-s.slot)/M-1);s.phaseCycles+=1+gap;s.phaseMissing+=gap+Number(!fresh);s.slot=slot;
 // A fill at minute t is evaluated at t+1. Use t-1's observation only,
 // never the t or t+1 signal and never future bars.
 let context414=null;
 if(version===EXECUTION414){
  const before=(s.receipts414??[]).find(x=>x?.slot===slot-2*M)??null;
  context414={quality:(p,b,row,at,spec)=>fillQuality414(p,b.o,row,at,before,{minRoomR:spec.minRoomR414??.5,maxChaseBps:spec.maxChaseBps??8})};
  s.receipts414=[...(s.receipts414??[]).filter(x=>x?.slot===slot-M),receiptSnapshot414(decision,slot,now)].filter(Boolean);
 }
 const incoming=fresh&&!s.draining?seeds:[];
 s.opportunities+=incoming.length;
 let direction416=null;
 try{direction416=beginDirectional416(s,slot);directionalSeeds416(direction416,incoming);}catch{delete s.direction416;direction416=null;}
 for(const [id,a] of Object.entries(s.arms)){
  const spec=executionSpecs(s)[id];
  const selected=spec.replan399?incoming.map(p=>replanStructure399(p,p.structureRoom399,{tighten:spec.replan399==='TPSL'})).filter(Boolean):spec.early?incoming.map(earlyEntrySeed398).filter(Boolean):incoming;
  if(a.replanned){a.replanned.eligible+=selected.length;a.replanned.unavailable+=incoming.length-selected.length;}
  a.eligible+=incoming.length;a.ledger=stepUnifiedPaper(a.ledger,selected,rows,slot,now,context414);
  if(direction416)try{directionalTrades416(direction416,id,a.ledger.history);}catch{delete s.direction416;direction416=null;}
  for(const h of a.ledger.history){const k=h.symbol+'/'+h.direction,q=a.bySide[k]??={n:0,net:0,stress:0};q.n++;q.net+=h.netBeforeFunding;q.stress+=h.stressBeforeFunding;if(a.byEvidence414){const q=a.byEvidence414[h.direction+'/'+(h.fillQuality414?.evidence?.state??'NOT_MEASURED')]??={n:0,net:0,stress:0};q.n++;q.net+=h.netBeforeFunding;q.stress+=h.stressBeforeFunding;}if(a.replanned&&h.originalRejected399){a.replanned.originalRejected++;a.replanned.wins+=Number(h.netBeforeFunding>0);a.replanned.net+=h.netBeforeFunding;a.replanned.stress+=h.stressBeforeFunding;}}
  dynamicPack(a);
 }
 if(direction416)try{monitorDirectional416(s,slot);}catch{delete s.direction416;}
 const r=executionSnapshot396(s),b=r[EBASE],x=r[s.active];
 // A broken source or unresolved execution is not a fabricated filled exit.
 if(Object.values(r).some(a=>a.state!=='MODEL_RUNNING')){
  s.active=EBASE;s.state='INCOMPLETE';s.reason='EXECUTION_SOURCE_INCOMPLETE';executionEvent396(s,slot,'ROLLED_BACK','SOURCE_INCOMPLETE');return s;
 }
 if(s.phase==='MONITOR'&&s.active!==EBASE&&(!fresh||x.halt||b.halt||x.drawdown>=12.5||x.net<=-2.5||x.trades>=20&&x.stress-b.stress<=-2.5||s.phaseCycles>=60&&s.phaseMissing/s.phaseCycles>.05)){
  s.active=EBASE;s.draining=true;executionEvent396(s,slot,'ROLLED_BACK','SHADOW_WATCHDOG');
 }
 const min=executionMin(s)[s.phase];
 const measured=s.policy===EXECUTION396||s.phase==='MONITOR'||(s.phase==='HOLDOUT'?[s.nomination]:Object.keys(r).filter(k=>k!==EBASE)).some(k=>r[k]?.trades>=min&&r[k].days>=3);
 if((b.trades>=min&&b.days>=3&&measured)||b.halt||slot-s.phaseStart>=SPAN)s.draining=true;
 // Freeze at an observed sample boundary; stop admitting seeds and drain
 // outstanding positions before training/holdout transitions. No overlap.
 if(s.draining&&Object.values(r).every(a=>a.positions===0&&a.pending===0))executionFinish396(s,slot);
 return s;
}
export function executionChallengeView396(s){
 if(![EXECUTION396,EXECUTION397,EXECUTION398,EXECUTION399,EXECUTION414].includes(s?.policy))return null;
 return {policy:s.policy,state:s.state,since:s.since,slot:s.slot,phase:s.phase,phaseStart:s.phaseStart,opportunities:s.opportunities,phaseCycles:s.phaseCycles,phaseMissing:s.phaseMissing,draining:s.draining,active:s.active,nomination:s.nomination,arms:executionSnapshot396(s),events:s.events,completed:s.completed,thresholds:executionMin(s),directional416:directionalView416(s),notTrade:true,ordersSent:0,automaticPromotion:false,changesPortfolio:false,ownerGateArmed:true,...(s.policy===EXECUTION414?{ownerGateArmed:false,scope:'Same reference portfolio, verified pre-fill receipt context, confirmed 5m barrier at actual open, strict 0.5R/8bps and cost-only room with 20bps direct or 8bps retest caps; confirmed direct and managed H120 compared separately. Independent TRAIN/HOLDOUT/MONITOR; review only, no owner activation.',receiptPolicy:'Only t-1 observations for a modeled fill at t; EARLY provenance separate, no assertion of scanner independence.'}:{}),...(s.policy===EXECUTION399?{scope:'Observation-time confirmed 5m pivots / ATR12, target at most 6 ATR, original TP1 and costs retained; stop never widened; research only',ownerGateArmed:false}:{}),...(s.policy===EXECUTION398?{hypothesisSource:'OPTUNA_4.6.0_RECORDED_ENTRY_398',historicalMatched:265,historicalQualified:false,scope:'First whole future minute after actual observation; max chase 8bps; same 30m bracket and costs. Forward only owner gate.'}:{}),fundingVerified:false,actualCostsVerified:false,notes:'New prospective shadow portfolios, same canonical seeds and capacity/risk model, separate $250 reference, no exchange or extra cloud reads. H120 is a bounded safety horizon, not an indefinite hold. Retest requires causal reclaim, then fill within 8bps chase / 20bps better-gap bounds. The #397 direct-entry cohort isolates exits and compares managed alternatives against H120 bracket too. Owner selection requires separate 100/60 minimum independent proof, and a flat-only prior-cycle switch; never real orders. Existing TRAIN remains unchanged.'};
}
function executionSeeds(timing,lifecycle,rows,slot,now,include399=()=>false){
 const seeds=[],seeds399=[],by=new Map(rows.map(r=>[r.symbol,r]));
 for(const p of timing.pending??[]){
  if(p.checkFrom!==slot||p.observedAt!==now||!MEMORY_SYMBOLS.includes(p.symbol))continue;
  const r=lifecycle.records?.[p.id],d=p.d===1?'LONG':'SHORT';
  if(!r||r.firstSeenAt!==now||r.state!=='WAIT_ENTRY_CHECK'||r.commonState==='NOT_READY'||r.direction!==d||r.symbol!==p.symbol||r.entryAt!==p.first||p.key!==memoryGroup(p.symbol)+'/'+d)continue;
  const plan=researchRiskPlan(p.d,p.level,p.stop,p.target,p.cost);if(!plan)continue;
  const {id,symbol,key,source,first,checkFrom,observedAt,level,stop,take1,target,cost}=p;
  const seed={id,symbol,key,source,first,checkFrom,observedAt,level,stop,take1,target,cost,d:p.d,plan,room:entryRoom(p,by.get(symbol),slot)};
  if(plan.rewardBps>0)seeds.push(seed);
  // Include below-cost original plans in the new matched comparison only.
  if(include399())seeds399.push({...seed,structureRoom399:entryRoom(p,by.get(symbol),slot,{structure399:true})});
 }

 return {seeds,seeds399};
}
// Reuse the same canonical seeds and ledger engine only AFTER core TRAIN
// recovery. No added market reads, paid calls or new portfolio routing.
export function stepExecution414(prior,timing,lifecycle,rows,slot,now,decision){
 const fresh=timing?.slot===slot&&lifecycle?.slot===slot&&lifecycle.observedAt===now;
 const {seeds}=fresh?executionSeeds(timing,lifecycle,rows,slot,now):{seeds:[]};
 return stepExecutionChallenge396(prior,seeds,rows,slot,now,fresh,EXECUTION414,decision);
}
export function stepDynamicDesk(prior,timing,lifecycle,rows,slot,now,candidatePlan=null,optunaPlan=null,{enable396=false,canRun396=()=>true,enable397=false,canRun397=()=>true,enable398=false,canRun398=()=>true,enable399=false,canRun399=()=>true}={}){
 if(!int(slot)||slot%M||!int(now)||now<slot||now>=slot+M||prior?.slot>=slot)return prior??null;
 if(prior?.phase==='INCOMPLETE')return prior;
 const oldUniverse=prior?.policy===DYNAMIC_POLICY&&(prior.universeSize??31)!==MEMORY_SYMBOLS.length;
 const s=prior?.policy===DYNAMIC_POLICY&&!oldUniverse?structuredClone(prior):{policy:DYNAMIC_POLICY,since:slot,slot:slot-M,universeSize:MEMORY_SYMBOLS.length,active:DBASE,status:'BASELINE',activatedAt:null,events:[],nomination:null,...(oldUniverse?{previousUniverseEpoch:{checkpointSlot:prior.slot,phase:prior.phase,phaseStart:prior.phaseStart,universeSize:prior.universeSize??31,reason:'ACTIVE_UNIVERSE_CHANGED'}}:{})};
 const incoming=validateCandidatePlan378(candidatePlan,slot);
 if(incoming&&incoming.source==='ASTRA'&&(!s.queuedCandidatePlan||incoming.sourceSlot>s.queuedCandidatePlan.sourceSlot))s.queuedCandidatePlan=incoming;
 const offline=validateCandidatePlan378(optunaPlan,slot);
 if(offline?.source==='OPTUNA_OFFLINE'&&!(s.usedOptunaSources??[]).includes(offline.sourceSha256)&&(!s.queuedOptunaPlan||offline.sourceSlot>s.queuedOptunaPlan.sourceSlot))s.queuedOptunaPlan=offline;
 if(!s.arms)dynReset(s,slot,'TRAIN');
 if(slot>=s.phaseEnd)finishDynamic(s,slot);
 const epochSpecs=dynSpecs(s);
 if(Object.keys(epochSpecs).length!==Object.keys(s.arms).length||Object.keys(epochSpecs).some(k=>!Object.hasOwn(s.arms,k))){
  s.phase='INCOMPLETE';s.reason='CANDIDATE_EPOCH_SCHEMA_MISMATCH';return s;
 }
 s.slot=slot;s.phaseCycles++;
 const fresh=timing?.slot===slot&&lifecycle?.slot===slot&&lifecycle.observedAt===now;s.lastInputFresh=fresh;
 if(!fresh)s.phaseMissing++;
 // A delayed candidate needs time for its delay plus the same 30m exit.
 // Keep the already-running legacy epoch unchanged.
 const legacyWindow=slot+(s.candidatePlan?52:34)*M<s.phaseEnd;
 const {seeds,seeds399}=fresh&&(legacyWindow||enable396||enable397||enable398||enable399)?executionSeeds(timing,lifecycle,rows,slot,now,()=>enable399&&canRun399()):{seeds:[],seeds399:[]};
 for(const [k,a] of Object.entries(s.arms)){
  const spec=epochSpecs[k],selected=(legacyWindow?seeds:[]).filter(p=>{if(!spec.room)return true;if(p.room.state==='UNKNOWN'){a.roomUnknown++;return false;}if(p.room.state==='BLOCKED'){a.roomBlocked++;return false;}return true;});
  a.eligible+=selected.length;a.ledger=stepUnifiedPaper(a.ledger,selected,rows,slot,now);dynamicPack(a);
 }
 if(s.active!==DBASE){
  const x=dynamicSummary(s.arms[s.active]),b=dynamicSummary(s.arms[DBASE]);
  if(!fresh||x.state!=='MODEL_RUNNING'||x.halt||b.state!=='MODEL_RUNNING'||b.halt||x.drawdown>=12.5||x.net<=-2.5||x.trades>=20&&x.stress-b.stress<=-2.5||s.phaseCycles>=60&&(s.phaseMissing/s.phaseCycles>.05||x.missing/Math.max(1,x.cycles+x.missing)>.05||b.missing/Math.max(1,b.cycles+b.missing)>.05))dynEvent(s,slot,'ROLLED_BACK',DBASE,'SHADOW_WATCHDOG');
 }
 if(enable396&&canRun396())try{s.execution396=stepExecutionChallenge396(s.execution396,seeds,rows,slot,now,fresh);}catch{/* Optional research must never invalidate the legacy desk or pilot. */}
 if(enable397&&canRun397())try{s.execution397=stepExecutionChallenge396(s.execution397,seeds,rows,slot,now,fresh,EXECUTION397);}catch{/* Optional research isolated. */}
 if(enable398&&canRun398())try{s.execution398=stepExecutionChallenge396(s.execution398,seeds,rows,slot,now,fresh,EXECUTION398);}catch{/* Optional research isolated. */}
 if(enable399&&canRun399())try{s.execution399=stepExecutionChallenge396(s.execution399,seeds399,rows,slot,now,fresh,EXECUTION399);}catch{/* Optional bounded research only. */}
 return s;
}
// Owner approval is a separate, stronger gate; not the 30/20 shadow decision.
export function executionOwnerPolicy397(desk,slot){
 if(desk?.policy!==DYNAMIC_POLICY||desk.universeSize!==MEMORY_SYMBOLS.length||desk.slot!==slot-M||desk.lastInputFresh!==true)return null;
 const choices=[];
 for(const [version,s] of [[396,desk.execution396],[397,desk.execution397],[398,desk.execution398]]){
  if(s?.policy!==(version===396?EXECUTION396:version===397?EXECUTION397:EXECUTION398)||s.state!=='RUNNING'||s.slot!==slot-M||s.phase!=='MONITOR'||s.draining||s.phaseCycles<1||s.active===EBASE||s.active!==s.nomination)continue;
  const spec=executionSpecs(s)[s.active],train=s.completed?.at(-2),test=s.completed?.at(-1),x=s.arms?.[s.active],b=s.arms?.[EBASE];
  if(!spec||!Number.isSafeInteger(test?.to)||train?.phase!=='TRAIN'||test.phase!=='HOLDOUT'||test.from!==train.to+M||s.phaseStart!==test.to+M||test.nomination!==s.active||test.to>=slot||!x||!b||x.ledger.state!=='MODEL_RUNNING'||b.ledger.state!=='MODEL_RUNNING'||x.ledger.halt||b.ledger.halt)continue;
  const proof=(q,n)=>{const a=q.results?.[s.active],base=q.results?.[EBASE],cycles=(q.to-q.from)/M+1;return Number.isSafeInteger(cycles)&&cycles>0&&Math.floor(q.to/DAY)-Math.floor(q.from/DAY)>=2&&Number.isSafeInteger(q.missing)&&q.missing>=0&&q.missing/cycles<=.05&&base?.trades>=n&&base.days>=3&&dynPass(a,base,n)&&(version!==397||s.active==='HOLD_BRACKET_120'||q.results?.HOLD_BRACKET_120?.trades>=n&&q.results.HOLD_BRACKET_120.days>=3&&dynPass(a,q.results.HOLD_BRACKET_120,n));};
  if(!proof(train,100)||!proof(test,60)||s.phaseMissing/Math.max(1,s.phaseCycles)>.05)continue;
  choices.push({name:'EXEC'+version+'_'+s.active,generation:test.to,count:MEMORY_SYMBOLS.length,leverage:20,arms:arms(spec.timer),room:false,exitPolicy:spec.exitPolicy??'BRACKET',maxChaseBps:spec.maxChaseBps??null,horizon396:spec.horizon396??30,allowBetterRetest396:spec.allowBetterRetest396===true,policy396:'OWNER_EXECUTION_397',earlyEntry398:spec.early===true,version});
 }
 // Independent eras cannot be compared by raw profit. Prefer the newer
 // managed cohort only if independently qualified, otherwise #396.
 return choices.sort((a,b)=>b.version-a.version)[0]??null;
}
export function dynamicPaperPolicy(s,slot){
 if(s?.policy!==DYNAMIC_POLICY||(s.universeSize??31)!==MEMORY_SYMBOLS.length||s.slot!==slot-M||s.lastInputFresh!==true||!['TRAIN','HOLDOUT','MONITOR'].includes(s.phase))return null;
 const name=s.active,spec=dynSpecs(s)[name],b=s.arms?.[DBASE]?.ledger,a=s.arms?.[name]?.ledger;
 if(!spec||!b||!a||(name==='DYN_CAP3'&&a.maxConcurrent!==3)||b.state!=='MODEL_RUNNING'||b.halt||a.state!=='MODEL_RUNNING'||a.halt)return null;
 if(name!==DBASE&&(s.phase!=='MONITOR'||s.status!=='PAPER_SELECTED'||s.nomination!==name||!int(s.activatedAt)||s.activatedAt>=slot||!dynPass(s.train?.[name],s.train?.[DBASE],100)||!dynPass(s.holdout?.[name],s.holdout?.[DBASE],60)))return null;
 if(Object.hasOwn(CANDIDATE_SPECS,name)&&(!candidateWindows378(s,slot)||!(s.train?.[DBASE]?.trades>=100&&s.train?.[DBASE]?.days>=3&&s.holdout?.[DBASE]?.trades>=60&&s.holdout?.[DBASE]?.days>=3)))return null;
 return {name:name===DBASE?'OWNER_DYNAMIC_X20':name,generation:name===DBASE?null:s.activatedAt,count:spec.count??MEMORY_SYMBOLS.length,leverage:20,arms:arms(spec.timer),room:!!spec.room,exitPolicy:spec.exitPolicy??'BRACKET',maxChaseBps:spec.maxChaseBps??null};
}
export function dynamicDeskView(s){if(s?.policy!==DYNAMIC_POLICY)return null;return {policy:DYNAMIC_POLICY,phase:s.phase,slot:s.slot,since:s.since,universeSize:s.universeSize??31,previousUniverseEpoch:s.previousUniverseEpoch??null,phaseEnd:s.phaseEnd,phaseCycles:s.phaseCycles,phaseMissing:s.phaseMissing,active:s.active,status:s.status,nomination:s.nomination,review:s.review,reason:s.reason??null,activatedAt:s.activatedAt,events:s.events,arms:Object.fromEntries(Object.entries(s.arms??{}).map(([k,a])=>[k,dynamicSummary(a)])),train:s.train??null,holdout:s.holdout??null,monitor:s.monitor??null,candidatePlan:s.candidatePlan??null,queuedCandidatePlan:s.queuedCandidatePlan??null,queuedOptunaPlan:s.queuedOptunaPlan??null,candidateEpochStartedAt:s.candidateEpochStartedAt??null,candidateEvidence:s.candidateEvidence??null,capacityResearch408:s.capacityResearch408?'FROZEN_ARM':'NEXT_TRAIN',...(s.execution396?{execution396:executionChallengeView396(s.execution396)}:{}),...(s.execution397?{execution397:executionChallengeView396(s.execution397)}:{}),...(s.execution398?{execution398:executionChallengeView396(s.execution398)}:{}),...(s.execution399?{execution399:executionChallengeView396(s.execution399)}:{}),...(s.execution414?{execution414:executionChallengeView396(s.execution414)}:{}),notTrade:true,ordersSent:0,automaticPromotion:false,paperSelectionArmed:true,modeledCostsOnly:true,notes:'Same dynamic portfolio kernel as #361, net RR >=1, X20, no fixed five cap. Independent 7d TRAIN/HOLDOUT/MONITOR; min 100/60/20 for candidate AND comparator, PF>=1.25, positive net and stress, relative DD and coverage gates. A TRAIN without a qualified nominee starts a new TRAIN directly; no empty HOLDOUT. Only previous persisted cycle can select a paper continuation; no changes during original 72h trial. Funding/real fills unverified. ASTRA candidates are restricted to a frozen catalog and a future TRAIN epoch; offline Optuna hypotheses require the same gate. No real trading.'};}



