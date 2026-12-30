import {recording426,opportunityWriteDeadline426,recorder426,writeOpportunity426} from './opportunity-ledger-426.mjs';
// Separate authenticated research capture, not used by trading signals.
// One immutable private batch per UTC minute. Explicit expiry and opt-in.
import {normalizeBook} from '../desktop-book-study.mjs';
import {restLiveBar} from '../desktop-live.mjs';
import {pressureBars,pressureSnapshot} from './pressure-research.mjs';
import {put,get} from '@vercel/blob';
import {megaCore,evaluateFrozen} from './memory-core.mjs';
import {closedNative,higherContext,freshHigher,mtfFilter} from './memory-mtf.mjs';
import {fibContexts,stepFibZones} from './fib-context.mjs';
import {readMasterInput,stepMasterLedger,masterLog} from './master-quality.mjs';
import {canonicalDecisions,stepCanonicalLifecycle} from './canonical-decision.mjs';
import {stepCanonicalTiming} from './canonical-timing.mjs';
import {readSpotAbsorption,BINANCE_CRYPTO} from './v110-binance-context.mjs';
import {stepSpotStudy} from './spot-absorption-study.mjs';
import {stepDecisionDesk,stepDynamicDesk,stepExecution414,DYNAMIC_POLICY} from './decision-desk-350.mjs';
import {readAstraCandidatePlan378} from './astra-weekly-342.mjs';
import {readOptunaCandidate380} from './optuna-intake-380.mjs';
import {stepUnifiedPaper} from './mega-unified-paper.mjs';
import {transition420} from './paper-epoch-420.mjs';
import {applyOwnerPaperMode,applyDynamicCapacity,runUnifiedPilot,PILOT as UNIFIED_PILOT} from './unified-paper-pilot-347.mjs';
import {stepDecisionQuality,qualitySummary} from './retest-quality.mjs';
import {stepWedgeMemory} from './wedge-memory.mjs';
import {stepTimingExit} from './scenario-timing-exit.mjs';
import {stepEntryDiagnostics,entryDiagnosticsSummary,nextLongContextSymbol,updateLongContext} from './minute-entry-diagnostics.mjs';
import {stepDynamicLifecycle} from './dynamic-entry-plan.mjs';
import {stepScenario,scenarioOutcomes} from './smart-scenario.mjs';
import {scenarioNative,freezeScenario} from './video-scenario-study.mjs';
import {MEMORY_SYMBOLS,MEMORY_GROUPS,memoryGroup,contiguousTail} from '../memory-universe.mjs';
import {sessionForMarket,marketHoldMinutes} from './mega-market-entry.mjs';
import {stepGroupedEvolution,groupedEvolutionSummary} from './self-evolution-groups.mjs';
import {stepPro,proSummary} from './self-evolution-pro.mjs';
import {refreshJournalPrior} from './self-evolution-journal.mjs';
import {collectNewsMemory,newsMemorySummary} from './news-memory.mjs';
import {collectExternal418,observeExternal418,encodeExternalSafe418} from './external-context-418.mjs';
import {stepUnifiedPolicy,unifiedPolicySummary} from './unified-entry-policy.mjs';
import {runAutoTrial,autoTrialSummary} from './auto-trader-72h.mjs';
import {runMegaPaper,reconcileMegaFunding,POLICY as MEGA_PAPER_POLICY} from './mega-paper-341.mjs';
import {stepEntryAudit} from './entry-audit.mjs';
import {collectCostReference,stepIndependent,checkSettlements} from './independent-review.mjs';
import {stepFundingHedge,hedgeView,collectWeexSpotQuotes,packOptionalFundingHedge} from './funding-hedge-research.mjs';
import {stepLeverageShadow} from './adaptive-leverage-354.mjs';
import {stepProfitStudy} from './profit-study-356.mjs';
import {encodeCheckpoint376,MAX_WIRE_376} from './checkpoint-storage-376.mjs';
import {readBatch,batchPath,probeBatch409} from './private-memory-reader-385.mjs';
import {findPilot409,restorePilot409} from './pilot-recovery-409.mjs';
import {recoverLegacy410,legacyArchived410,selectPredecessor410} from './legacy-recovery-410.mjs';
export {readBatch};
import {recoverStudies376,advanceRecoveredStudies376} from './study-recovery-376.mjs';
import {stepRecoveryStudy} from './entry-exit-recovery-359.mjs';
import {archivePaperCheckpoint} from './six-point-358.mjs';
import {readScannerEvidence,archiveLedger,checkPilotFunding} from './evidence-360.mjs';
import {stepFinance372,archiveFinance372,FINANCE372} from './financial-reporting-372.mjs';
import {latestHeartbeat} from './health-monitor.mjs';
import {stepEntryExitStudy} from './entry-exit-study.mjs';
import {stepQualityLab} from './quality-lab.mjs';
import {stepChochComparison} from './fib-choch-comparison.mjs';
import {runAllSignals} from './all-signals.mjs';
import {stepScenarioBridge} from './scenario-portfolio-bridge.mjs';
import {stepScenarioEconomics} from './scenario-entry-economics.mjs';
import {stepLivePullback392,packOptionalPullback392} from './live-pullback-392.mjs';
import {stepValidation393,packAuto393} from './pullback-auto-393.mjs';
export {MEMORY_SYMBOLS};
const M=60000,DAY=86400000,MAX_BATCH_BYTES=MAX_WIRE_376,HOST='https://api-contract.weex.com/capi/v3/market/';
export function memoryEnabled(env,now){
 if(env.WEEX_MEMORY_ENABLED!=='true')return false;
 // Explicit owner opt-in to continuous research; emergency disable remains available.
 if(env.WEEX_MEMORY_UNTIL==='CONTINUOUS')return true;
 const until=Date.parse(env.WEEX_MEMORY_UNTIL??'');
 return Number.isFinite(until)&&until>now&&until-now<=7*DAY;
}
async function request(path,fetchImpl,clock){
 const started=clock(),r=await fetchImpl(HOST+path,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(2500),headers:{Accept:'application/json'}});
 if(!r.ok||Number(r.headers?.get?.('content-length')||0)>100000)throw Error('FEED');
 const body=await r.text(),receivedAt=clock();
 if(body.length>100000||receivedAt-started>2500)throw Error('SLOW_OR_SIZE');
 const d=JSON.parse(body);return {raw:d?.data??d,receivedAt,requestMs:receivedAt-started};
}
export function normalizeMemoryPair(symbol,klines,depth,now){
 if(!MEMORY_SYMBOLS.includes(symbol)||!klines||!depth)return null;
 const live=restLiveBar(klines.raw,'1m',klines.receivedAt),book=normalizeBook(depth.raw,depth.receivedAt,depth.requestMs);
 if(!live||!book?.covered||!Number.isFinite(book.bidShare)||live.volume<=0||!Number.isFinite(live.takerBuyVolume)||Math.abs(book.receivedAt-live.at)>3000||now-Math.min(book.receivedAt,live.at)>10000||Math.max(book.receivedAt,live.at)>now+1000)return null;
 const closed=pressureBars(klines.raw,klines.receivedAt),p=pressureSnapshot(closed);
 if(!p||p.at!==live.time)return null;
 return {symbol,at:Math.max(live.at,book.receivedAt),skewMs:Math.abs(live.at-book.receivedAt),live,book,closedPressure:p,closedBars:closed.slice(-220),notTrade:true};
}
// Price-only samples are retained for diagnosis, never fed into synchronized
// pressure, entry evaluation or full-coverage counts.
export function memoryPairDiagnostic(symbol,klines,depth,now){
 const live=klines?restLiveBar(klines.raw,'1m',klines.receivedAt):null;
 const book=depth?normalizeBook(depth.raw,depth.receivedAt,depth.requestMs):null;
 const price=live&&now-live.at<=10000&&live.at<=now+1000?{symbol,time:live.time,at:live.at,close:live.close,source:'WEEX_PRICE_ONLY',notTrade:true}:null;
 let reason='NO_FRESH_SYNCHRONIZED_FEED';
 if(!price)reason='PRICE_NOT_FRESH';
 else if(!book)reason='BOOK_INVALID';
 else if(!book.covered)reason='BOOK_BAND_NOT_COVERED';
 else if(!Number.isFinite(book.bidShare))reason='BOOK_NO_VOLUME_IN_BAND';
 else if(Math.abs(book.receivedAt-live.at)>3000||now-book.receivedAt>10000||book.receivedAt>now+1000)reason='BOOK_PRICE_NOT_SYNCED';
 else if(live.volume<=0||!Number.isFinite(live.takerBuyVolume))reason='EXECUTED_VOLUME_UNAVAILABLE';
 return {symbol,reason,price,spreadBps:Number.isFinite(book?.spreadBps)?book.spreadBps:null};
}
export async function collectMarketMemory({env=process.env,clock=Date.now,fetchImpl=fetch,write=put,read=get}={}){
 const start=clock(),base={mode:'PUBLIC_MEMORY_SHADOW',universe:MEMORY_SYMBOLS.length,ordersSent:0,changesLiveSignals:false};
 if(!memoryEnabled(env,start))return {...base,state:'DISABLED'};
 const slot=Math.floor(start/M)*M,rows=[],missing=[],partialMarkets=[];
 const production=env===process.env&&env.VERCEL_ENV==='production';
 // A transient read failure must never become a brand-new research epoch or
 // wallet. Authoritative private reads only on the predecessor path.
 const predecessor=production?await selectPredecessor410(slot,{probe:t=>probeBatch409(t,read,{useCache:false}),cachedProbe:t=>probeBatch409(t,read),clock,deadline:Math.min(start+7000,slot+M-3000)}):null;
 if(production&&!predecessor?.batch)return {...base,state:'CHECKPOINT_PREDECESSOR_UNAVAILABLE',slot,reason:predecessor?.reason??'NO_VERIFIED_PREDECESSOR'};
 const inputPromise=Promise.all([readMasterInput(slot,read),readMasterInput(slot-M,read)]);
 const prior=production?(predecessor.batch.slot===slot-M?predecessor.batch:null):await readBatch(slot-M,read),prev=new Map((prior?.rows??[]).map(r=>[r.symbol,r]));
 const recovered=production?predecessor.batch:prior??(await readBatch(slot-2*M,read))??(await readBatch(slot-3*M,read));
 // Existing minute archive only; recovery runs in parallel with market reads.
 const pilotRecoveryTask=production&&recovered?.unifiedPilot?.state==='CHECKPOINT_LOST'?findPilot409(recovered,slot,{probe:t=>probeBatch409(t,read,{useCache:false}),clock,deadline:Math.min(start+12000,slot+M-3000)}):Promise.resolve({source:null,report:recovered?.pilotRecovery409??null});
 const legacyRecoveryTask=production?recoverLegacy410(recovered,slot,{read:t=>probeBatch409(t,read,{useCache:false}).then(q=>q.batch??null),clock,deadline:Math.min(start+12000,slot+M-3000)}):Promise.resolve({report:recovered?.legacyRecovery410??null,states:{}});
 const priorJournal=recovered?.journalEvolution??null;
 // Read the encrypted legacy archive at most every 30 minutes on the existing
 // production schedule; on a lost state, only attempt on a five-minute boundary.
 const journalDue=env===process.env&&slot%(5*M)===0&&(!priorJournal||start-priorJournal.checkedAt>=30*M);
 const journalTask=journalDue?refreshJournalPrior({now:start,read,write,load:async now=>(await import('./journal-route.mjs')).readJournal(now)}):Promise.resolve(priorJournal);
 const priorNews=recovered?.newsMemory??null;
 const costTask=env===process.env&&env.VERCEL_ENV==='production'?collectCostReference(recovered?.costReference??null,slot,clock,fetchImpl):Promise.resolve(recovered?.costReference??null);
 const newsDue=env===process.env&&slot%(5*M)===0&&(!priorNews||start-priorNews.checkedAt>=4*M);
 const newsTask=newsDue?collectNewsMemory(priorNews,clock,fetchImpl):Promise.resolve(priorNews);
 // #418: one optional public source on an existing news tick, in parallel.
 const externalTask=production&&newsDue&&clock()-start<12000?collectExternal418(priorNews?.external418,slot,clock,fetchImpl).catch(()=>priorNews?.external418):Promise.resolve(priorNews?.external418);
 const lifePrev=new Map((recovered?.rows??[]).map(r=>[r.symbol,r.lifecycle]));
 const lifeCarry=recovered?.scenarioCarry??{};
 const priorScenarios=new Map(Object.entries(prior?.scenarioCarry??{}));
 // Crypto coverage keeps priority; rotate the extra markets to avoid starvation under timeout.
 const extra=MEMORY_SYMBOLS.slice(MEMORY_GROUPS.CRYPTO.length),offset=Math.floor(slot/M)%extra.length;
 const scan=[...MEMORY_GROUPS.CRYPTO,...extra.slice(offset),...extra.slice(0,offset)];
 let cursor=0;
 async function worker(){
  while(cursor<MEMORY_SYMBOLS.length){
   const symbol=scan[cursor++];
   if(clock()-start>20000){missing.push({symbol,reason:'TIME_BUDGET'});continue}
   try{
    const s=encodeURIComponent(symbol);
    const [k,b]=await Promise.all([request('klines?symbol='+s+'&interval=1m&limit=220',fetchImpl,clock),request('depth?symbol='+s+'&limit=200',fetchImpl,clock)]);
    const q=normalizeMemoryPair(symbol,k,b,clock());
    if(q&&Math.floor(q.at/M)*M===slot){q.group=memoryGroup(symbol);q.sessionPreference=sessionForMarket(q.group,q.live.time)?'IN_MODEL_SESSION':'OUTSIDE_MODEL_SESSION';q.modelHoldMinutes=marketHoldMinutes(symbol);q.core=megaCore(q,q.closedBars,prev.get(symbol),b.raw);rows.push(q);}else{const d=memoryPairDiagnostic(symbol,k,b,clock());missing.push({symbol,reason:d.reason});if(d.price&&Math.floor(d.price.at/M)*M===slot)partialMarkets.push({...d.price,reason:d.reason,spreadBps:d.spreadBps});}
   }catch{missing.push({symbol,reason:'FEED_UNAVAILABLE'})}
  }
 }
 await Promise.all(Array.from({length:6},worker));
 // Keep a private heartbeat and carry prior research through inactive feeds, even if all are missing.
 // Keep existing snapshot path first. Higher context is optional; failed
 // requests cannot discard valid memory or modify the original core decision.
 let hc=0;
 async function contextWorker(){
  while(hc<rows.length){
   const q=rows[hc++],at=q.live.time;
   let higher=prev.get(q.symbol)?.higher??null;
   let fifteen=prev.get(q.symbol)?.fifteen??[];
   let scenario=prev.get(q.symbol)?.scenarioContext??null;
   const hourBucket=Math.floor(at/(240*M))*240*M;
   const oldContextFresh=scenario?.hourBucket===hourBucket;
   if((!freshHigher(higher,at)||fifteen.at(-1)?.t+15*M!==Math.floor(at/(15*M))*15*M)&&clock()-start<18000){
    try{const x=await request('klines?symbol='+encodeURIComponent(q.symbol)+'&interval=15m&limit=100',fetchImpl,clock);
     fifteen=closedNative(x.raw,15,at);
     higher=higherContext(fifteen,at);
    }catch{higher=null}
   }
   q.higher=freshHigher(higher,at)?higher:null;
   q.fifteen=fifteen.at(-1)?.t+15*M===Math.floor(at/(15*M))*15*M?fifteen:[];
   // Separate 4h context request only on a new 4h bucket or absent cache.
   if(!oldContextFresh&&clock()-start<18000){
    try{const x=await request('klines?symbol='+encodeURIComponent(q.symbol)+'&interval=4h&limit=80',fetchImpl,clock);
     const native=scenarioNative(x.raw,240,at);
     const frozen=freezeScenario(q.group==='CRYPTO'?native:contiguousTail(native,240*M),at);
     scenario={hourBucket,context:frozen?{...frozen,impulseId:[frozen.d,frozen.origin,frozen.extreme,frozen.confirmedAt].join(':')}:null,checkedAt:clock()};
    }catch{scenario=null}
   }
   q.scenarioContext=scenario?.hourBucket===hourBucket?scenario:null;
   const decisionAt=clock();
   q.scenario=stepScenario(prev.get(q.symbol)?.scenario??priorScenarios.get(q.symbol)?.scenario,q.scenarioContext?.context?{...q.scenarioContext.context,asOf:Math.floor(at/(15*M))*15*M}:null,q,decisionAt);
   q.scenarioEvaluation=scenarioOutcomes(prev.get(q.symbol)?.scenarioEvaluation??priorScenarios.get(q.symbol)?.evaluation,q,decisionAt);
   q.fib=stepFibZones(prev.get(q.symbol)?.fib,fibContexts(q.fifteen,at,q.scenarioContext?.context),q);
   q.wedge=stepWedgeMemory(prev.get(q.symbol)?.wedge??priorScenarios.get(q.symbol)?.wedge,q,decisionAt);
   q.quality=stepDecisionQuality(prev.get(q.symbol)?.quality??priorScenarios.get(q.symbol)?.quality,q,decisionAt);
   q.timingExit=stepTimingExit(prev.get(q.symbol)?.timingExit??priorScenarios.get(q.symbol)?.timingExit,q,decisionAt);
   q.mtf=decisionAt-q.at<=10000&&Math.floor(decisionAt/M)*M===slot?{...mtfFilter(q,q.closedBars,q.higher),decisionAt}:{policy:'mtf-shadow-v1',reason:'DECISION_TOO_LATE',decision:'NO_ENTRY',arms:null,notTrade:true,tradeReady:false};
   q.lifecycle=stepDynamicLifecycle(lifePrev.get(q.symbol)??lifeCarry[q.symbol]?.lifecycle,q,clock());
  }
 }
 await Promise.all(Array.from({length:6},contextWorker));
 const outcomes=[];let due=0;
 for(const h of [5,15,30]){const anchor=slot-(h+2)*M;if(anchor%(30*M)!==0)continue;due++;const frozen=await readBatch(anchor,read);if(frozen)outcomes.push(...evaluateFrozen(frozen,rows,h,slot));}
 const scenarioCarry=Object.fromEntries(MEMORY_SYMBOLS.filter(s=>!rows.some(r=>r.symbol===s)).map(s=>[s,{scenario:prev.get(s)?.scenario??priorScenarios.get(s)?.scenario??null,evaluation:prev.get(s)?.scenarioEvaluation??priorScenarios.get(s)?.evaluation??null,timingExit:prev.get(s)?.timingExit??priorScenarios.get(s)?.timingExit??null,wedge:prev.get(s)?.wedge??priorScenarios.get(s)?.wedge??null,quality:prev.get(s)?.quality??priorScenarios.get(s)?.quality??null,lifecycle:lifePrev.get(s)??lifeCarry[s]?.lifecycle??null}]));
 // Carry the unified ledger through a short scheduler interruption, without backfilling decisions.
 const previousMaster=prior?.masterQuality??(prior?null:recovered?.masterQuality??null);
 const commonInputs=await inputPromise;
 // Empty observations are health evidence only. Preserve every existing
 // candidate research ledger and its slot/deduplication behavior.
 const inputs=commonInputs.map(x=>x?.observation==='NO_CANDIDATES'?null:x);
 const masterQuality=stepMasterLedger(previousMaster,inputs,rows,slot);
 // Independent crypto paper experiment; never alters production signal decisions.
 const selfEvolution=stepGroupedEvolution(recovered?.selfEvolution??null,rows,slot,clock());
 let pro=null,proState='ACTIVE';
 try{pro=stepPro(recovered?.selfEvolutionPro??null,inputs,rows,slot,clock());}catch{proState='UNAVAILABLE';}
 let unifiedPolicy=null,unifiedState='ACTIVE';
 try{unifiedPolicy=stepUnifiedPolicy(recovered?.unifiedPolicy??null,inputs,rows,slot,clock());}catch{unifiedState='UNAVAILABLE';}
 const oldControls=await legacyRecoveryTask,legacyRecovery410=oldControls.report;
 let autoTrial=oldControls.states.autoTrial??recovered?.autoTrial??null;
 if(production&&!legacyArchived410(legacyRecovery410,'autoTrial')){
  try{autoTrial=await runAutoTrial(autoTrial,inputs,rows,slot,clock(),{read,write});}catch{autoTrial={state:'CHECKPOINT_LOST',slot,policy:'weex-auto-trader-72h-v1'};}
 }
 let megaPaper=oldControls.states.megaPaper??recovered?.megaPaper??null;
 if(production&&!legacyArchived410(legacyRecovery410,'megaPaper')){
  try{
   megaPaper=await runMegaPaper(megaPaper,rows,slot,clock(),{read,write});
   if(clock()-start<18000)megaPaper=await reconcileMegaFunding(megaPaper,slot,fetchImpl);
  }catch{megaPaper={policy:MEGA_PAPER_POLICY,state:'CHECKPOINT_LOST',slot};}
 }
 // Additional research is best-effort; neither its failure nor its size can
 // discard a healthy trial. No market requests or new cron.
 let entryAudit=null;
 try{entryAudit=stepEntryAudit(recovered?.entryAudit??null,inputs,rows,slot,clock());}catch{}
 // If the original trial fails closed, salvage the last available immutable
 // checkpoint for viewing ONLY. Never resume from an uncertain older balance.
 let autoRecovery=legacyArchived410(legacyRecovery410,'autoTrial')?{state:'ARCHIVE_RESTORED',slot:legacyRecovery410.sourceSlot}:recovered?.autoRecovery??null;
 if(autoTrial?.state==='CHECKPOINT_LOST'&&!autoRecovery&&env===process.env&&env.VERCEL_ENV==='production'){
  const attempts=await Promise.all([4,5,6,10,15,30].map(n=>readBatch(slot-n*M,read)));
  const found=attempts.find(b=>b?.autoTrial?.accounts?.length===5&&b.autoTrial.state!=='CHECKPOINT_LOST');
  autoRecovery=found?{state:'ARCHIVE_ONLY',slot:found.slot,trial:found.autoTrial}:{state:'NOT_FOUND_IN_BOUNDED_LOOKBACK',slot};
 }
 let newsMemory=await newsTask;
 if(production&&newsMemory){try{const external=await externalTask;if(external)newsMemory={...newsMemory,external418:observeExternal418(external,rows,slot)};}catch{/* external research must not interfere with trading */}}
 let entryExitStudy=null;
 try{entryExitStudy=stepEntryExitStudy(recovered?.entryExitStudy??null,autoTrial,inputs,rows,slot,clock());}catch{}
 let allSignals=oldControls.states.allSignals??recovered?.allSignals??null;
 if(production&&!legacyArchived410(legacyRecovery410,'allSignals')){try{allSignals=await runAllSignals(allSignals,autoTrial,inputs,rows,slot,clock(),{read,write});}catch{allSignals={policy:'weex-all-signals-v1',state:'CHECKPOINT_LOST',slot};}}
 const foundPilot=await pilotRecoveryTask;
 let pilotRecovery409=foundPilot.report;
 const canonicalNow=clock();
 const journal426=production&&recording426(env,slot,canonicalNow)?recorder426(slot,env.VERCEL_GIT_COMMIT_SHA):null;
 let canonicalDecision=null;
 try{canonicalDecision=canonicalDecisions(commonInputs,rows,partialMarkets,slot,canonicalNow);}catch{/* optional diagnostic; preserve existing ledgers */}
 try{journal426?.canonical(canonicalDecision);}catch{/* shadow only */}
 let canonicalLifecycle=null;
 try{canonicalLifecycle=stepCanonicalLifecycle(recovered?.canonicalLifecycle??null,canonicalDecision,rows,slot,canonicalNow);}catch{/* diagnostic only */}
 try{journal426?.lifecycle(recovered?.canonicalLifecycle,canonicalLifecycle);}catch{/* shadow only */}
 let canonicalTiming=null;
 try{canonicalTiming=stepCanonicalTiming(recovered?.canonicalTiming??null,canonicalLifecycle,rows,slot,canonicalNow,recovered?.unifiedPilot,{enable403:env===process.env&&env.VERCEL_ENV==='production',enable404:env===process.env&&env.VERCEL_ENV==='production',enable405:env===process.env&&env.VERCEL_ENV==='production',enable406:env===process.env&&env.VERCEL_ENV==='production',news:newsMemory,decision:canonicalDecision,record426:journal426?.emit});}catch{/* research only */}
 let unifiedPilot=recovered?.unifiedPilot??null;
 let restoredPilot=false;
 if(production&&foundPilot.source){const restored=restorePilot409(foundPilot,rows,slot,canonicalNow);pilotRecovery409=restored.report;if(restored.pilot){unifiedPilot=restored.pilot;restoredPilot=true;}}
 let paper420=recovered?.paper420??null;
 // Owner-authorized new paper epoch; old ledger never receives new seeds.
 if(production&&!restoredPilot){try{const next=await transition420(paper420,unifiedPilot,canonicalTiming,canonicalLifecycle,rows,slot,canonicalNow,{read,write,drain:(p,r,t,n)=>stepUnifiedPaper(p,[],r,t,n),record426:journal426?.emit});unifiedPilot=next.old;paper420=next.paper;}catch{/* Preserve the previous checkpoint; never fall back to the old strategy. */}}
 // Research is strictly after the paper decision; bounded and discarded first if necessary.
 let dynamicDesk=recovered?.dynamicDesk??null,optuna380=recovered?.optuna380??null;
 let pullbackPlan393=recovered?.pullbackPlan393??null;
 if(env===process.env&&env.VERCEL_ENV==='production')try{
  // At most one existing private result read per hour, after the paper step.
  // Never wait on a new AI call or change the current comparison epoch.
  let nomination=null,optuna=null;
  if(slot%(60*M)===0&&clock()-start<19000){
   const [a,o]=await Promise.all([readAstraCandidatePlan378(slot,{read}),readOptunaCandidate380(recovered?.entryExit370,slot,{read})]);
   nomination=a;optuna=o.plan;optuna380={...o.status,slot};
   if(o.pullbackPlan)pullbackPlan393=o.pullbackPlan;
  }
  const executionBudget=()=>clock()-start<22500&&slot+M-clock()>4500;
  if(executionBudget()){const next=stepDynamicDesk(dynamicDesk,canonicalTiming,canonicalLifecycle,rows,slot,canonicalNow,nomination,optuna,{enable396:true,canRun396:executionBudget,enable397:true,canRun397:executionBudget,enable398:true,canRun398:executionBudget,enable399:true,canRun399:executionBudget});dynamicDesk=next;}
 }catch{/* stale state blocks candidate selection */}
 // Finish the core entry/exit TRAIN and accounting before optional context,
 // archive settlement and chart studies. Existing clocks and private read caps
 // are unchanged; no additional cron, market requests or strategy promotion.
 // Restore intact research checkpoints and replay missing archived minutes.
 // Keep original state if there is not enough time; never discard a study
 // because the aggregate batch is large. This runs after the trading kernel.
 const canRecover=env===process.env&&env.VERCEL_ENV==='production';
 const recoveryDeadline=Math.min(start+26500,slot+M-3000);
 const recovery=await recoverStudies376(recovered,slot,{read:t=>readBatch(t,read),clock,deadline:canRecover?recoveryDeadline:clock(),maxReads:canRecover?4:0,allowGapRecovery:canRecover});
 if(canRecover&&clock()<recoveryDeadline)advanceRecoveredStudies376(recovery,canonicalTiming,rows,slot,canonicalNow);
 const {marketProfiles,entryExit370}=recovery.states,researchRecovery376=recovery.report;
 // Report-only accounting after existing trading and study work. No new cron.
 let financial372=(restoredPilot?foundPilot.source.financial372:null)??recovered?.financial372??null;
 if(env===process.env&&env.VERCEL_ENV==='production'&&clock()-start<22500)try{
  const next=stepFinance372(recovered?.financial372??null,unifiedPilot,slot,env.VERCEL_GIT_COMMIT_SHA);
  if(next.state==='SAVED')financial372=next;
  if(financial372?.state==='SAVED'&&financial372.slot===slot&&slot%(5*M)===0&&clock()-start<16000)financial372=await archiveFinance372(financial372,unifiedPilot,{read,write});
 }catch{/* never block the pilot or existing study */}
 // #414 must not delay the owner ledger, #413 continuity or core accounting.
 // Run only under the existing optional-compute deadline, with no new reads.
 if(canRecover&&dynamicDesk?.policy===DYNAMIC_POLICY&&dynamicDesk.slot===slot&&clock()-start<22500&&slot+M-clock()>4500)try{
  dynamicDesk.execution414=stepExecution414(dynamicDesk.execution414,canonicalTiming,canonicalLifecycle,rows,slot,canonicalNow,canonicalDecision);
 }catch{/* independent research state remains unchanged */}
 let scannerEvidence=recovered?.scannerEvidence??null,pilotArchive=(restoredPilot?foundPilot.source.pilotArchive:null)??recovered?.pilotArchive??null,pilotFunding=(restoredPilot?foundPilot.source.pilotFunding:null)??recovered?.pilotFunding??null;
 if(env===process.env&&env.VERCEL_ENV==='production'&&slot%(5*M)===0){
  if(clock()-start<21000)try{pilotArchive=await archiveLedger(unifiedPilot,pilotArchive,slot,{read,write});}catch{}
  if(clock()-start<17000)try{scannerEvidence=readScannerEvidence(scannerEvidence,await latestHeartbeat(fetchImpl,env),clock());}catch{}
  if(clock()-start<20000)try{pilotFunding=await checkPilotFunding(pilotFunding,unifiedPilot,slot,fetchImpl);}catch{}
 }
 let historyArchive=(restoredPilot?foundPilot.source.historyArchive:null)??recovered?.historyArchive??null;
 if(env===process.env&&env.VERCEL_ENV==='production'&&slot%(60*M)===0){
  const attempt=clock()-start<18000?await archivePaperCheckpoint(prior,slot,{read,write}):{state:'TIME_BUDGET',slot};
  historyArchive={...attempt,lastVerifiedSlot:attempt.state==='READBACK_VERIFIED'?attempt.sourceSlot:(historyArchive?.lastVerifiedSlot??null)};
 }
 const previousEntryDiagnostics=recovered?.entryDiagnostics??null;
 let contextCache=previousEntryDiagnostics?.cache??{};
 // At most one symbol refresh per existing minute, after core research.
 const contextSymbol=nextLongContextSymbol(contextCache,rows,clock());
 if(contextSymbol&&clock()-start<14000){
  const s=encodeURIComponent(contextSymbol),[d,w]=await Promise.allSettled([request('klines?symbol='+s+'&interval=1d&limit=8',fetchImpl,clock),request('klines?symbol='+s+'&interval=1w&limit=8',fetchImpl,clock)]);
  const old=contextCache[contextSymbol],updated=updateLongContext(contextCache,contextSymbol,d.status==='fulfilled'?d.value.raw:[],w.status==='fulfilled'?w.value.raw:[],clock());
  contextCache={...updated,[contextSymbol]:{...updated[contextSymbol],day:updated[contextSymbol].day??old?.day??null,week:updated[contextSymbol].week??old?.week??null}};
 }
 const entryDiagnostics=stepEntryDiagnostics(previousEntryDiagnostics,rows,inputs,slot,clock(),contextCache);
 let costReference=recovered?.costReference??null,independentReview=recovered?.independentReview??null;
 try{costReference=await costTask;independentReview=stepIndependent(recovered?.independentReview??null,autoTrial,newsMemory,rows,slot,clock());if(env===process.env&&env.VERCEL_ENV==='production'&&clock()-start<18000)independentReview=await checkSettlements(independentReview,autoTrial,slot,fetchImpl);}catch{}
 let journalEvolution=await journalTask;
 let qualityLab=recovered?.qualityLab??null;
 try{if(clock()-start<23000)qualityLab=stepQualityLab(recovered?.qualityLab??null,inputs,rows,slot,clock());}catch{/* retain prior observation; freshness remains visible */}
 let chochComparison=recovered?.chochComparison??null;
 try{if(clock()-start<20000)chochComparison=stepChochComparison(chochComparison,rows,slot,clock());}catch{/* optional research, retain previous checkpoint */}
 let scenarioBridge=recovered?.scenarioBridge??null;
 try{if(clock()-start<20000)scenarioBridge=stepScenarioBridge(scenarioBridge,rows,inputs,slot,clock(),allSignals);}catch{/* optional audit; leave portfolios untouched */}
 let scenarioEconomics=recovered?.scenarioEconomics??null;
 try{if(clock()-start<20000)scenarioEconomics=stepScenarioEconomics(scenarioEconomics,rows,inputs,slot,clock());}catch{/* optional research, preserve original pilot */}
 let spotStudy=recovered?.spotStudy??null;
 if(env===process.env&&env.VERCEL_ENV==='production')try{
  let observation=null;
  if(clock()-start<12000){const symbol=BINANCE_CRYPTO[Math.floor(slot/M)%BINANCE_CRYPTO.length];observation=await readSpotAbsorption(symbol,slot,fetchImpl);}
  spotStudy=stepSpotStudy(spotStudy,observation,canonicalTiming,rows,slot,clock());
 }catch{/* never change paper execution */}
 let decisionDesk=recovered?.decisionDesk??null;
 if(env===process.env&&env.VERCEL_ENV==='production')try{
  if(clock()-start<23000){const next=stepDecisionDesk(decisionDesk,canonicalTiming,canonicalLifecycle,rows,slot,canonicalNow);decisionDesk=next;}
 }catch{/* optional comparison only */}
 let leverageShadow=recovered?.leverageShadow??null;
 if(env===process.env&&env.VERCEL_ENV==='production')try{if(clock()-start<23000){const next=stepLeverageShadow(leverageShadow,canonicalTiming,rows,costReference,slot,canonicalNow);leverageShadow=next;}}catch{/* optional shadow only, never change the portfolio */}
 let profitStudy=recovered?.profitStudy??null;
 if(env===process.env&&env.VERCEL_ENV==='production')try{if(clock()-start<23000){const next=stepProfitStudy(profitStudy,canonicalTiming,rows,slot,canonicalNow);profitStudy=next;}}catch{/* optional research; preserve portfolio */}
 let recoveryStudy=recovered?.recoveryStudy??null;
 if(env===process.env&&env.VERCEL_ENV==='production')try{if(clock()-start<23000){const next=stepRecoveryStudy(recoveryStudy,canonicalTiming,rows,slot,canonicalNow);recoveryStudy=next;}}catch{/* optional shadow; preserve portfolio */}
 // Last-priority optional observer: existing paper, recovery, Optuna and
 // finance work above remain untouched. Reuse this exact minute only and
 // abstain when the existing scheduling/serialization budget is tight.
 let pullback392=recovered?.pullback392??null;
 if(canRecover&&clock()-start<25500&&slot+M-clock()>4500)try{
  pullback392=stepLivePullback392(pullback392,{policy:'market-memory-v1',slot,rows,canonicalDecision,canonicalTiming},{groupOf:memoryGroup,session:sessionForMarket,expectedSymbols:MEMORY_SYMBOLS});
 }catch{/* optional observation must never block the original minute */}
 // Frozen #393 prospective validation begins only after verified prior-slot
 // Optuna report. No active strategy change, additional reads or cron.
 let pullback393=recovered?.pullback393??null;
 if(canRecover&&clock()-start<25500&&slot+M-clock()>4500&&(pullbackPlan393||pullback393))try{
  pullback393=stepValidation393(pullback393,pullbackPlan393,{policy:'market-memory-v1',slot,rows,canonicalDecision,canonicalTiming},{groupOf:memoryGroup,session:sessionForMarket,expectedSymbols:MEMORY_SYMBOLS});
 }catch{/* independent optional research only */}
 // Last-priority reuse of the existing snapshot, funding reference and canonical
 // decisions. No dependency of the trading kernel on this observer.
 let fundingHedge=recovered?.fundingHedge??null;
 if(canRecover&&env.WEEX_HEDGE_RESEARCH_DISABLED!=='true'&&clock()-start<24500&&slot+M-clock()>5000)try{
   let spotQuotes=null;
   if(env.WEEX_HEDGE_SPOT_READ==='true'&&slot%(15*M)===0&&clock()-start<18000)try{spotQuotes=await collectWeexSpotQuotes(clock,fetchImpl);}catch{spotQuotes=[];}
   if(clock()-start<24500&&slot+M-clock()>5000)fundingHedge=stepFundingHedge(fundingHedge,{rows,costReference,canonicalTiming,slot,now:clock(),spotQuotes});
 }catch{/* never block original paper or storage */}
 const batch={policy:'market-memory-v1',paper420,pilotRecovery409,legacyRecovery410,optuna380,pullbackPlan393,financial372,entryExit370,marketProfiles,researchRecovery376,historyArchive,scannerEvidence,pilotArchive,pilotFunding,recoveryStudy,profitStudy,leverageShadow,decisionDesk,dynamicDesk,spotStudy,canonicalDecision,canonicalLifecycle,canonicalTiming,unifiedPilot,megaPaper,scenarioEconomics,scenarioBridge,chochComparison,qualityLab,autoTrial,entryAudit,autoRecovery,costReference,independentReview,entryExitStudy,allSignals,unifiedPolicy,partialMarkets,newsMemory,scenarioCarry,masterQuality,entryDiagnostics,selfEvolution,selfEvolutionPro:pro,journalEvolution,outcomes,due,slot,startedAt:start,completedAt:clock(),rows:rows.sort((a,b)=>a.symbol.localeCompare(b.symbol)),missing:missing.sort((a,b)=>a.symbol.localeCompare(b.symbol)),...base};
 // Size is enforced at the lossless checkpoint boundary, never by erasing individual states.
 // Unique minute path prevents duplicate writes. No shared portfolio access.
 const path=batchPath(slot);
 let payload,checkpointStorage376;
 try{const packed=packOptionalFundingHedge(batch,fundingHedge,core=>packOptionalPullback392(core,pullback392,base=>packAuto393(base,pullback393,x=>encodeExternalSafe418(x,encodeCheckpoint376))),paused=>{fundingHedge=paused;});payload=packed.payload;checkpointStorage376=packed.storage;}
 catch(e){return {...base,state:'STORAGE_UNAVAILABLE',slot,reason:String(e?.message??'CHECKPOINT_PACK_ERROR'),researchRecovery376};}
 try{await write(path,payload,{access:'private',allowOverwrite:false,addRandomSuffix:false,contentType:'application/json'})}
 catch(e){if(/already exists|conflict|409/i.test(String(e?.message??'')))return {...base,state:'DUPLICATE_SLOT',slot};return {...base,state:'STORAGE_UNAVAILABLE',slot}}
 let opportunity426=null;
 const opportunityDeadline426=journal426?opportunityWriteDeadline426(env,slot,start,clock()):null;
 if(journal426&&opportunityDeadline426!==null)try{
  const j=journal426.finish({decision:canonicalDecision,ledgerState:paper420?.active?.state??paper420?.state,halt:paper420?.active?.halt,recordedMarkets:rows.length});
  opportunity426=await writeOpportunity426(j,{write,clock,deadline:opportunityDeadline426});
  console.info('WEEX_OPPORTUNITY_426 '+JSON.stringify(opportunity426));
 }catch{opportunity426={state:'UNAVAILABLE',slot,notTrade:true,ordersSent:0};}
 const counts=(field)=>rows.reduce((a,r)=>{const k=field(r)??'UNKNOWN';a[k]=(a[k]??0)+1;return a},{});
 return {...base,state:'SAVED',slot,...(opportunity426?{opportunity426}:{}),checkpointStorage376,researchRecovery376,recorded:rows.length,missing:missing.length,byGroup:Object.fromEntries(Object.entries(MEMORY_GROUPS).map(([g,s])=>[g,{configured:s.length,recorded:rows.filter(r=>r.group===g).length,missing:missing.filter(r=>s.includes(r.symbol)).length,outsideModelSession:rows.filter(r=>r.group===g&&r.sessionPreference==='OUTSIDE_MODEL_SESSION').length}])),master:masterLog(masterQuality,slot),selfEvolution:groupedEvolutionSummary(selfEvolution),selfEvolutionPro:pro?{state:proState,...proSummary(pro)}:{state:proState,notTrade:true,ordersSent:0},journalEvolution,journalDue,autoTrial:autoTrialSummary(autoTrial),unifiedPolicy:unifiedPolicy?{state:unifiedState,...unifiedPolicySummary(unifiedPolicy,clock())}:{state:unifiedState,notTrade:true,ordersSent:0},newsDue,newsMemory:newsMemorySummary(newsMemory,clock()),fundingHedge:hedgeView(fundingHedge,clock()),missingMarkets:missing.map(m=>({symbol:m.symbol,reason:m.reason})),partialMarkets:partialMarkets.map(({symbol,reason,spreadBps})=>({symbol,reason,spreadBps})),entryDiagnostics:entryDiagnosticsSummary(entryDiagnostics),lifecycle:{states:counts(r=>r.lifecycle?.scenario?.state),seeded:rows.reduce((n,r)=>n+(r.lifecycle?.stats?.seeded??0),0),entered:rows.reduce((n,r)=>n+(r.lifecycle?.stats?.entered??0),0),measured:rows.reduce((n,r)=>n+(r.lifecycle?.stats?.measured??0),0),notTrade:true},missingReasons:missing.reduce((a,r)=>(a[r.reason]=(a[r.reason]??0)+1,a),{}),quality:{absorption:counts(r=>r.quality?.absorption?.state),pending:rows.reduce((n,r)=>n+(r.quality?.pending?.length??0),0),measured:rows.reduce((n,r)=>n+(qualitySummary(r.quality)?.measured??0),0),notTrade:true},fib:Object.fromEntries([30,60,240].map(n=>[n,counts(r=>r.fib?.[n]?.state)])),wedge:{triangles:Object.fromEntries([3,5,15].map(n=>[n,counts(r=>r.wedge?.triangles?.[n]?.state)])),early:Object.fromEntries([3,5,15].map(n=>[n,counts(r=>r.wedge?.early?.[n]?.state)])),frames:Object.fromEntries([3,5,15].map(n=>[n,counts(r=>r.wedge?.frames?.[n]?.state)])),pending:rows.reduce((n,r)=>n+(r.wedge?.pending?.length??0),0),measured:rows.reduce((n,r)=>n+(r.wedge?.outcomes?.filter(x=>x.status==='MEASURED').length??0),0),notTrade:true},timingExit:{pending:rows.reduce((n,r)=>n+(r.timingExit?.pending?.length??0),0),measured:rows.reduce((n,r)=>n+(r.timingExit?.outcomes?.filter(x=>x.status==='MEASURED').length??0),0),notTrade:true},scenario:{stages:counts(r=>r.scenario?.stage),reasons:counts(r=>r.scenario?.reason),contextAvailable:rows.filter(r=>r.scenarioContext?.context).length,observedBreaks:rows.filter(r=>r.scenario?.stage==='BREAK_OBSERVED'&&r.scenario?.hits?.length).length,pending:rows.reduce((n,r)=>n+(r.scenarioEvaluation?.pending?.length??0),0),measured:rows.reduce((n,r)=>n+(r.scenarioEvaluation?.outcomes?.filter(x=>x.status==='MEASURED').length??0),0),notTrade:true},mtf:{complete:rows.filter(r=>r.mtf?.arms).length,regime:counts(r=>r.mtf?.regime),decision:counts(r=>r.mtf?.decision),arms:Object.fromEntries(['trigger1','trigger3','trigger5','context1','context3','context5','contextLive1','contextLive3','contextLive5','hierarchy1','hierarchy3','hierarchy5'].map(k=>[k,rows.filter(r=>r.mtf?.arms?.[k]===1||r.mtf?.arms?.[k]===-1).length])),notTrade:true},core:{complete:rows.filter(r=>r.core?.reason!=='MISSING_MATCHED_HISTORY').length,phase:counts(r=>r.core?.phase?.phase),acceleration:counts(r=>r.core?.acceleration?.state),decision:counts(r=>r.core?.decision),elephantCompared:rows.filter(r=>r.core?.elephant).length,previousBatch:!!prior,outcomes:outcomes.length,due,notTrade:true}};
}




