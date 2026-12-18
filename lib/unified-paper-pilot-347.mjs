// Explicitly owner-authorized exploratory PAPER trial. Reuse the canonical
// frozen plans and existing execution kernel, never access a trading account.
// The prior #341/ALL SIGNALS experiments are immutable controls.
import {createUnifiedPaper,stepUnifiedPaper} from './mega-unified-paper.mjs';
import {researchRiskPlan,earlyEntrySeed398} from './canonical-timing.mjs';
import {entryRoom,paperResearchPolicy,baselinePaperPolicy,dynamicPaperPolicy,executionOwnerPolicy397} from './decision-desk-350.mjs';
import {MEMORY_SYMBOLS,memoryGroup} from '../memory-universe.mjs';
const M=60000,H=30,DAY=1440*M,CAP=250;
export const PILOT='weex-unified-paper-347-v1';
const LOCK='mega-unified-paper-347/v1/started.json';
const ARMS=Object.freeze(Object.fromEntries(['CRYPTO','METALS','FX','EQUITY'].flatMap(g=>['LONG','SHORT'].flatMap(d=>['COMMON','SMART_LINKED'].map(src=>[g+'/'+d+'/'+src,'DELAY_0'])))));
const int=Number.isSafeInteger;
const failed=(slot,reason)=>({pilot:PILOT,state:'CHECKPOINT_LOST',slot,reason,initial:CAP,ordersSent:0,notTrade:true});
const audit=(s,p,reason,at)=>{s.reasons[reason]=(s.reasons[reason]??0)+1;s.audit.push({id:p.id,symbol:p.symbol,direction:p.d===1?'LONG':'SHORT',at,state:'REJECTED',reason});s.audit=s.audit.slice(-80);};
export function createUnifiedPilot(slot){
 if(!int(slot)||slot%M)return null;
 return {...createUnifiedPaper(slot,ARMS,{maxConcurrent:1}),pilot:PILOT,endAt:slot+3*DAY,audit:[],offered:0,admitted:0,diagnosticMissing:0};
}
// Owner-requested paper-only configuration change. No reset, no forced exit.
// Prior positions retain their own leverage and reserved margin.
export function applyOwnerPaperMode(prior,slot){
 if(prior?.pilot!==PILOT||prior.ownerMode||prior.halt||!['MODEL_RUNNING','FINISHED'].includes(prior.state)||!Number.isFinite(prior.balance)||!int(slot)||slot<=prior.slot)return prior;
 const s=structuredClone(prior);
 s.ownerMode={policy:'owner-paper-353-v1',at:slot,previousLeverage:s.leverage??1,previousMaxConcurrent:s.maxConcurrent??1,balanceBeforeFunding:s.balance,closedBefore:s.history.length,openBefore:s.positions.length,leverage:20,maxConcurrent:5};
 s.leverage=20;s.maxConcurrent=5;
 if(s.adaptive){s.adaptive.active='BASE_5_X20';s.adaptive.generation=null;s.adaptive.activatedBalance=s.balance;s.adaptive.status='OWNER_PAPER_BASELINE';s.adaptive.events.push({at:slot,active:'BASE_5_X20',status:'OWNER_MODE',reason:'OWNER_REQUEST'});s.adaptive.events=s.adaptive.events.slice(-24);}
 return s;
}
// Separate owner-authorized capacity epoch, not a balance reset. Keep all
// existing positions, pending plans, historical IDs and reservation amounts.
export function applyDynamicCapacity(prior,slot){
 if(prior?.pilot===PILOT&&prior.capacityMode&&prior.capacityMode.universeSize!==MEMORY_SYMBOLS.length&&!prior.halt&&int(slot)&&slot%M===0&&slot>prior.slot&&!prior.positions.some(p=>!MEMORY_SYMBOLS.includes(p.symbol))){
  const s=structuredClone(prior);s.marketRetirement381={at:slot,priorUniverse:s.capacityMode.universeSize,activeUniverse:MEMORY_SYMBOLS.length,previousMaxConcurrent:s.maxConcurrent};s.capacityMode={...s.capacityMode,universeSize:MEMORY_SYMBOLS.length};s.maxConcurrent=MEMORY_SYMBOLS.length;
  for(const p of s.pending.filter(p=>!MEMORY_SYMBOLS.includes(p.symbol)))audit(s,p,'MARKET_RETIRED',slot);s.pending=s.pending.filter(p=>MEMORY_SYMBOLS.includes(p.symbol));return s;
 }
 if(prior?.pilot!==PILOT||!prior.ownerMode||prior.capacityMode||prior.halt||!['MODEL_RUNNING','FINISHED'].includes(prior.state)||!Number.isFinite(prior.balance)||!int(slot)||slot%M||slot<=prior.slot)return prior;
 const s=structuredClone(prior);
 s.capacityMode={policy:'owner-capacity-357-v1',at:slot,previousMaxConcurrent:s.maxConcurrent,universeSize:MEMORY_SYMBOLS.length,balanceBeforeFunding:s.balance,closedBefore:s.history.length,openBefore:s.positions.length};
 s.maxConcurrent=MEMORY_SYMBOLS.length;
 // Preserve existing active policy until a flat transition. For the current
 // owner trial the exit and entry policies are unchanged.
 return s;
}
// Owner paper-only correction. Preserve balance, open trades, prior plans and
// all historical IDs. Pending orders are checked at their actual modeled fill.
export function applyEntryQuality(prior,slot){
 if(prior?.pilot!==PILOT||!prior.capacityMode||prior.entryQuality||prior.halt||!['MODEL_RUNNING','FINISHED'].includes(prior.state)||!Number.isFinite(prior.balance)||!int(slot)||slot%M||slot<=prior.slot)return prior;
 return {...prior,entryQuality:{policy:'paper-entry-economics-361-v1',at:slot,minNetRR:1,balanceBeforeFunding:prior.balance,closedBefore:prior.history.length,openBefore:prior.positions.length,automaticPromotion:false,notTrade:true}};
}
function ownerBaseline(s){return {...baselinePaperPolicy(),name:s?.capacityMode?'OWNER_DYNAMIC_X20':'BASE_5_X20',count:s?.capacityMode?MEMORY_SYMBOLS.length:5,leverage:20};}
export function stepUnifiedPilot(prior,timing,lifecycle,rows,slot,now){
 if(prior?.pilot!==PILOT||prior.policy!=='weex-unified-paper-v1'||prior.state!=='MODEL_RUNNING'||!int(slot)||slot%M||slot<=prior.slot||!int(now)||now<slot||now>=slot+M)return prior;
 const s=structuredClone(prior),seeds=[];
 if(timing?.slot!==slot||lifecycle?.slot!==slot||lifecycle.observedAt!==now)s.diagnosticMissing++;
 else if(slot<s.endAt&&!s.halt){
  for(const p of timing.pending??[]){
   if(p.observedAt!==now||p.checkFrom!==slot||!MEMORY_SYMBOLS.includes(p.symbol))continue;
   s.offered++;
   const r=lifecycle.records?.[p.id],d=p.d===1?'LONG':'SHORT';
   // A standalone SMART plan is a research arm, not a confirmed common alert.
   // Do not require all modules to agree, but never override a known conflict.
   if(!r||r.firstSeenAt!==now||r.state!=='WAIT_ENTRY_CHECK'||r.commonState==='NOT_READY'||r.direction!==d||r.symbol!==p.symbol||r.entryAt!==p.first||p.key!==memoryGroup(p.symbol)+'/'+d){audit(s,p,'CANONICAL_LINK_INVALID',slot);continue;}
   if(p.first+H*M>s.endAt){audit(s,p,'TRIAL_END',slot);continue;}
   const plan=researchRiskPlan(p.d,p.level,p.stop,p.target,p.cost);
   if(!plan||plan.rewardBps<=0){audit(s,p,'TARGET_BELOW_COST',slot);continue;}
   seeds.push({...p,plan,sources:r.sources??[],commonState:r.commonState});
   s.admitted++;
  }
 }
 if(slot>=s.endAt)s.pending=[];
 // Existing kernel models a scheduled open only after its candle is available,
 // and retains capital reservations until a verified modeled exit.
 const next=stepUnifiedPaper(s,seeds,rows,slot,now);
 if(slot>=next.endAt&&next.state==='MODEL_RUNNING'){
  if(!next.positions.length){next.state='FINISHED';next.pending=[];}
  else if(slot>=next.endAt+3*M){next.state='INCOMPLETE';next.halt??='TRIAL_EXIT_UNRESOLVED';}
 }
 return next;
}
// Continue the same simulated balance only AFTER the frozen 72h trial ends.
// Never re-open a failed or incomplete ledger. No account credentials or orders.
export function stepAdaptivePilot(prior,timing,lifecycle,rows,slot,now,desk,dynamicDesk=null){
 if(prior?.pilot!==PILOT||!int(slot)||slot%M||slot<=prior.slot||!int(now)||now<slot||now>=slot+M)return prior;
 if(!prior.adaptive){
  if(prior.state!=='FINISHED'||prior.halt||prior.positions?.length||prior.pending?.length||slot<prior.endAt||!Number.isFinite(prior.balance))return prior;
 }else if(prior.state!=='MODEL_RUNNING')return prior;
 const s=structuredClone(prior),seeds=[];
 if(!s.adaptive){
  s.adaptive={since:slot,active:s.capacityMode?'OWNER_DYNAMIC_X20':s.ownerMode?'BASE_5_X20':'BASE_1',generation:null,status:'WAITING',activatedBalance:s.balance,events:[],frozenTrial:{startAt:s.startAt,endAt:s.endAt,balance:s.balance,trades:s.history.length,cycles:s.cycles,missingCycles:s.missingCycles}};
  s.state='MODEL_RUNNING';s.research={room:false,exitPolicy:'BRACKET'};
 }
 const a=s.adaptive,log=(status,reason)=>{a.events.push({at:slot,active:a.active,status,reason});a.events=a.events.slice(-24);};
 const baseName=s.capacityMode?'OWNER_DYNAMIC_X20':s.ownerMode?'BASE_5_X20':'BASE_1';
 let want=s.capacityMode?(executionOwnerPolicy397(dynamicDesk,slot)??dynamicPaperPolicy(dynamicDesk,slot)):paperResearchPolicy(desk,slot);
 if(want&&s.ownerMode&&!s.capacityMode){const x=desk?.train?.[want.name],y=desk?.train?.BASE_5_X20,h=desk?.holdout?.[want.name],b=desk?.holdout?.BASE_5_X20;const better=want.leverage===20&&want.count>=3&&x&&y&&h&&b&&x.net>y.net&&x.stress>y.stress&&h.net>b.net&&h.stress>b.stress; if(!better)want=ownerBaseline(s);}
 // Dynamic candidates must qualify against their own #361-equivalent baseline.
 // If actual continuation loses 1% of original capital under a selected
 // policy, block that exact research generation and fall back only when flat.
 const generationTrades=s.capacityMode&&int(a.generation)?s.history.filter(h=>h.entryAt>=a.activatedAt):[];
 const stopSeries=generationTrades.length>=3&&generationTrades.slice(-3).every(h=>['STOP','STOP_GAP'].includes(h.reason));
 if(a.active!==baseName&&(s.equity<=a.activatedBalance-CAP*.01||stopSeries)&&a.blockedGeneration!==a.generation){
  a.blockedGeneration=a.generation;log('ROLLBACK_REQUESTED',stopSeries?'THREE_CONSECUTIVE_STOPS':'PAPER_LOSS_LIMIT');
 }
 if(want?.name!==baseName&&want?.generation!=null&&want.generation===a.blockedGeneration)want=s.ownerMode?ownerBaseline(s):baselinePaperPolicy();
 const changed=!!want&&(want.name!==a.active||want.generation!==a.generation);
 const paused=!want||changed||!!s.halt;
 if(paused&&s.pending.length){for(const p of s.pending)audit(s,p,'ADAPTIVE_POLICY_PAUSE',slot);s.pending=[];}
 let ready=!!want&&!s.halt;
 if(changed){
  if(s.positions.length){a.status='DRAINING';ready=false;}
  else {
   a.active=want.name;a.generation=want.generation;a.activatedBalance=s.balance;a.activatedAt=slot;s.arms=want.arms;s.maxConcurrent=want.count;s.leverage=want.leverage??1;
   s.research={room:want.room,exitPolicy:want.exitPolicy,...(want.policy396==='OWNER_EXECUTION_397'?{policy396:want.policy396,horizon396:want.horizon396,allowBetterRetest396:want.allowBetterRetest396,earlyEntry398:want.earlyEntry398===true}:{}),...(Number.isFinite(want.maxChaseBps)?{maxChaseBps:want.maxChaseBps}:{})};log('POLICY_SWITCH','PRIOR_RESEARCH_EVIDENCE');
  }
 }
 if(!want){a.status='PAUSED_RESEARCH_DATA';ready=false;}
 else if(s.halt){a.status='RISK_HALT';ready=false;}
 else if(ready)a.status=a.active===baseName?'BASELINE_CONTINUATION':'PAPER_SELECTED';
 if(timing?.slot!==slot||lifecycle?.slot!==slot||lifecycle.observedAt!==now){s.diagnosticMissing++;ready=false;for(const p of s.pending)audit(s,p,'ADAPTIVE_INPUT_GAP',slot);s.pending=[];a.status='PAUSED_INPUT_DATA';}
 if(ready)for(const p of timing.pending??[]){
  if(p.observedAt!==now||p.checkFrom!==slot||!MEMORY_SYMBOLS.includes(p.symbol))continue;
  s.offered++;
  const r=lifecycle.records?.[p.id],d=p.d===1?'LONG':'SHORT';
  if(!r||r.firstSeenAt!==now||r.state!=='WAIT_ENTRY_CHECK'||r.commonState==='NOT_READY'||r.direction!==d||r.symbol!==p.symbol||r.entryAt!==p.first||p.key!==memoryGroup(p.symbol)+'/'+d){audit(s,p,'CANONICAL_LINK_INVALID',slot);continue;}
  const plan=researchRiskPlan(p.d,p.level,p.stop,p.target,p.cost,s.balance);
  if(!plan||plan.rewardBps<=0){audit(s,p,'TARGET_BELOW_COST',slot);continue;}
  const room=s.research.room?entryRoom(p,rows.find(r=>r.symbol===p.symbol),slot):null;
  if(room&&['UNKNOWN','BLOCKED'].includes(room.state)){audit(s,p,'ADAPTIVE_ROOM_'+room.state,slot);continue;}
  const seed={...p,plan,room,sources:r.sources??[],commonState:r.commonState};
  const selected=s.research?.policy396==='OWNER_EXECUTION_397'&&s.research.earlyEntry398===true?earlyEntrySeed398(seed):seed;
  if(!selected){audit(s,p,'EARLY_ENTRY_PLAN_INVALID',slot);continue;}
  seeds.push(selected);s.admitted++;
 }
 // Old positions retain original execution rules until their exits.
 const next=stepUnifiedPaper(s,seeds,rows,slot,now);
 if(next.halt||next.state!=='MODEL_RUNNING')next.adaptive.status='RISK_HALT';
 return next;
}
export async function runUnifiedPilot(prior,timing,lifecycle,rows,slot,now,{read,write},desk=null,dynamicDesk=null){
 if(prior?.pilot===PILOT){
  prior=applyEntryQuality(prior,slot);
  if(prior.adaptive||prior.state==='FINISHED')return stepAdaptivePilot(prior,timing,lifecycle,rows,slot,now,desk,dynamicDesk);
  return stepUnifiedPilot(prior,timing,lifecycle,rows,slot,now);
 }
 if(!int(slot)||slot%M||!int(now)||now<slot||now>=slot+M||timing?.slot!==slot||lifecycle?.slot!==slot)return null;
 try{
  const existing=await read(LOCK,{access:'private'});
  if(existing?.stream)return failed(slot,'EXISTING_START_WITHOUT_CHECKPOINT');
  const s=createUnifiedPilot(slot);
  await write(LOCK,JSON.stringify({pilot:PILOT,startAt:s.startAt,endAt:s.endAt,capital:CAP,arms:ARMS,maxConcurrent:1}),{access:'private',allowOverwrite:false,addRandomSuffix:false,contentType:'application/json'});
  return stepUnifiedPilot(s,timing,lifecycle,rows,slot,now);
 }catch{return failed(slot,'START_LOCK_UNAVAILABLE');}
}
export function unifiedPilotView(s){
 if(s?.pilot!==PILOT)return null;
 const h=s.history??[],positions=s.positions??[],pending=s.pending??[],net=h.reduce((a,x)=>a+x.netBeforeFunding,0),stress=h.reduce((a,x)=>a+x.stressBeforeFunding,0);
 return {policy:PILOT,state:s.state,reason:s.reason??null,initial:CAP,startAt:s.startAt,endAt:s.endAt,slot:s.slot,balanceBeforeFunding:s.balance??null,equityBeforeFunding:s.equity??null,maxDrawdownBeforeFunding:s.maxDrawdown??null,trades:h.length,wins:h.filter(x=>x.netBeforeFunding>0).length,losses:h.filter(x=>x.netBeforeFunding<0).length,netBeforeFunding:s.balance==null?null:net,stressBeforeFunding:s.balance==null?null:stress,positions,pending,history:h,reasons:s.reasons??{},audit:s.audit??[],offered:s.offered,admitted:s.admitted,cycles:s.cycles,missingCycles:s.missingCycles,diagnosticMissing:s.diagnosticMissing,halt:s.halt??null,leverage:s.leverage??1,ownerMode:s.ownerMode??null,capacityMode:s.capacityMode??null,entryQuality:s.entryQuality??null,liquidationVerified:false,maxConcurrent:s.maxConcurrent??1,riskPerPosition:s.capacityMode?null:0.005/(s.maxConcurrent??1),maxRiskPerNewPosition:s.capacityMode?.policy==='owner-capacity-357-v1'?.001:null,aggregatePlannedRiskPct:.5,adaptive:s.adaptive??null,ordersSent:0,notTrade:true,automaticPromotion:false,automaticPaperSelection:!!s.adaptive&&!s.capacityMode,dynamicPaperSelection:!!s.capacityMode&&!!s.adaptive&&s.adaptive.status==='PAPER_SELECTED',paperSelectionArmed:!!s.capacityMode,fundingVerified:false,scope:s.capacityMode?'Owner-authorized dynamic paper capacity: one position per configured symbol, no fixed five-position cap. Each new position uses at most 0.1% of balance and half of remaining aggregate stop-risk budget; total planned stop risk 0.5%, correlation and margin checks remain. Funding, exchange liquidation and actual fills unverified. Historical positions unchanged. Fixed-count policy promotion paused. Dynamic paper selection is gated after the original trial by independent portfolio evidence and flat-only switches. When entryQuality is active, new modeled fills require net reward/risk >= 1. No real orders.':s.ownerMode?'Owner-authorized paper regime X20, up to 5 positions baseline, total planned stop risk 0.5%, unchanged balance/history; actual position leverage stored per trade. Margin model only; funding, exchange liquidation and actual fills unverified. No real orders.':s.adaptive?'Continuous paper continuation of original balance. Frozen trial retained; selected research policies only after prior-cycle qualification, flat-only switch and risk rollback. X1, aggregate planned risk 0.5%, funding unknown; no real orders.':'72h exploratory paper, all 31 markets scanned; frozen DELAY_0 baseline with positive target after estimated costs, no conflicting common decision; 1 position, X1, 0.5% planned risk, 4% daily realized loss and 10% drawdown halt, 30m bracket horizon; no profit evidence. SMART standalone and COMMON tracked separately. Model fills from closed minute candles, before funding.'};
}


