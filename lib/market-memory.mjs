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
import {stepDecisionDesk,stepDynamicDesk,DYNAMIC_POLICY} from './decision-desk-350.mjs';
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
import {stepUnifiedPolicy,unifiedPolicySummary} from './unified-entry-policy.mjs';
import {runAutoTrial,autoTrialSummary} from './auto-trader-72h.mjs';
import {runMegaPaper,reconcileMegaFunding,POLICY as MEGA_PAPER_POLICY} from './mega-paper-341.mjs';
import {stepEntryAudit} from './entry-audit.mjs';
import {collectCostReference,stepIndependent,checkSettlements} from './independent-review.mjs';
import {stepLeverageShadow} from './adaptive-leverage-354.mjs';
import {stepProfitStudy} from './profit-study-356.mjs';
import {stepMarketProfiles,PROFILE_POLICY} from './market-profiles-367.mjs';
import {stepEntryExit370,ENTRY_EXIT_370} from './entry-exit-370.mjs';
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
export {MEMORY_SYMBOLS};
const M=60000,DAY=86400000,MAX_BATCH_BYTES=5000000,HOST='https://api-contract.weex.com/capi/v3/market/';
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
const batchPath=slot=>'market-memory/v1/'+new Date(slot).toISOString().slice(0,16).replace(/:/g,'-')+'.json';
export async function readBatch(slot,read=get){
 try{
  const blob=await read(batchPath(slot),{access:'private'});
  if(!blob?.stream)return null;
  const raw=await new Response(blob.stream).text();if(raw.length>MAX_BATCH_BYTES)return null;
  const x=JSON.parse(raw);
  return x?.slot===slot&&x.policy==='market-memory-v1'&&Array.isArray(x.rows)&&x.rows.length<=MEMORY_SYMBOLS.length&&x.rows.every(r=>MEMORY_SYMBOLS.includes(r?.symbol))&&new Set(x.rows.map(r=>r.symbol)).size===x.rows.length?x:null;
 }catch{return null}
}
export async function collectMarketMemory({env=process.env,clock=Date.now,fetchImpl=fetch,write=put,read=get}={}){
 const start=clock(),base={mode:'PUBLIC_MEMORY_SHADOW',universe:MEMORY_SYMBOLS.length,ordersSent:0,changesLiveSignals:false};
 if(!memoryEnabled(env,start))return {...base,state:'DISABLED'};
 const slot=Math.floor(start/M)*M,rows=[],missing=[],partialMarkets=[];
 const inputPromise=Promise.all([readMasterInput(slot,read),readMasterInput(slot-M,read)]);
 const prior=await readBatch(slot-M,read),prev=new Map((prior?.rows??[]).map(r=>[r.symbol,r]));
 const recovered=prior??(await readBatch(slot-2*M,read))??(await readBatch(slot-3*M,read));
 const priorJournal=recovered?.journalEvolution??null;
 // Read the encrypted legacy archive at most every 30 minutes on the existing
 // production schedule; on a lost state, only attempt on a five-minute boundary.
 const journalDue=env===process.env&&slot%(5*M)===0&&(!priorJournal||start-priorJournal.checkedAt>=30*M);
 const journalTask=journalDue?refreshJournalPrior({now:start,read,write,load:async now=>(await import('./journal-route.mjs')).readJournal(now)}):Promise.resolve(priorJournal);
 const priorNews=recovered?.newsMemory??null;
 const costTask=env===process.env&&env.VERCEL_ENV==='production'?collectCostReference(recovered?.costReference??null,slot,clock,fetchImpl):Promise.resolve(recovered?.costReference??null);
 const newsDue=env===process.env&&slot%(5*M)===0&&(!priorNews||start-priorNews.checkedAt>=4*M);
 const newsTask=newsDue?collectNewsMemory(priorNews,clock,fetchImpl):Promise.resolve(priorNews);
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
 const inputs=await inputPromise;
 const masterQuality=stepMasterLedger(previousMaster,inputs,rows,slot);
 const previousEntryDiagnostics=recovered?.entryDiagnostics??null;
 let contextCache=previousEntryDiagnostics?.cache??{};
 // At most one symbol refresh per existing minute, only in remaining time budget.
 const contextSymbol=nextLongContextSymbol(contextCache,rows,clock());
 if(contextSymbol&&clock()-start<14000){
  const s=encodeURIComponent(contextSymbol),[d,w]=await Promise.allSettled([request('klines?symbol='+s+'&interval=1d&limit=8',fetchImpl,clock),request('klines?symbol='+s+'&interval=1w&limit=8',fetchImpl,clock)]);
  const old=contextCache[contextSymbol],updated=updateLongContext(contextCache,contextSymbol,d.status==='fulfilled'?d.value.raw:[],w.status==='fulfilled'?w.value.raw:[],clock());
  contextCache={...updated,[contextSymbol]:{...updated[contextSymbol],day:updated[contextSymbol].day??old?.day??null,week:updated[contextSymbol].week??old?.week??null}};
 }
 const entryDiagnostics=stepEntryDiagnostics(previousEntryDiagnostics,rows,inputs,slot,clock(),contextCache);
 // Independent crypto paper experiment; never alters production signal decisions.
 const selfEvolution=stepGroupedEvolution(recovered?.selfEvolution??null,rows,slot,clock());
 let pro=null,proState='ACTIVE';
 try{pro=stepPro(recovered?.selfEvolutionPro??null,inputs,rows,slot,clock());if(Buffer.byteLength(JSON.stringify(pro))>256000){pro=null;proState='STATE_SIZE_LIMIT';}}catch{proState='UNAVAILABLE';}
 let unifiedPolicy=null,unifiedState='ACTIVE';
 try{unifiedPolicy=stepUnifiedPolicy(recovered?.unifiedPolicy??null,inputs,rows,slot,clock());if(Buffer.byteLength(JSON.stringify(unifiedPolicy))>192000){unifiedPolicy=null;unifiedState='SIZE_LIMIT';}}catch{unifiedState='UNAVAILABLE';}
 let autoTrial=recovered?.autoTrial??null;
 if(env===process.env&&env.VERCEL_ENV==='production'){
  try{autoTrial=await runAutoTrial(autoTrial,inputs,rows,slot,clock(),{read,write});}catch{autoTrial={state:'CHECKPOINT_LOST',slot,policy:'weex-auto-trader-72h-v1'};}
 }
 let megaPaper=recovered?.megaPaper??null;
 if(env===process.env&&env.VERCEL_ENV==='production'){
  try{
   megaPaper=await runMegaPaper(megaPaper,rows,slot,clock(),{read,write});
   if(clock()-start<18000)megaPaper=await reconcileMegaFunding(megaPaper,slot,fetchImpl);
   if(Buffer.byteLength(JSON.stringify(megaPaper))>240000)megaPaper={policy:MEGA_PAPER_POLICY,state:'CHECKPOINT_LOST',slot};
  }catch{megaPaper={policy:MEGA_PAPER_POLICY,state:'CHECKPOINT_LOST',slot};}
 }
 // Additional research is best-effort; neither its failure nor its size can
 // discard a healthy trial. No market requests or new cron.
 let entryAudit=null;
 try{entryAudit=stepEntryAudit(recovered?.entryAudit??null,inputs,rows,slot,clock());if(Buffer.byteLength(JSON.stringify(entryAudit))>128000)entryAudit=null;}catch{}
 // If the original trial fails closed, salvage the last available immutable
 // checkpoint for viewing ONLY. Never resume from an uncertain older balance.
 let autoRecovery=recovered?.autoRecovery??null;
 if(autoTrial?.state==='CHECKPOINT_LOST'&&!autoRecovery&&env===process.env&&env.VERCEL_ENV==='production'){
  const attempts=await Promise.all([4,5,6,10,15,30].map(n=>readBatch(slot-n*M,read)));
  const found=attempts.find(b=>b?.autoTrial?.accounts?.length===5&&b.autoTrial.state!=='CHECKPOINT_LOST');
  autoRecovery=found?{state:'ARCHIVE_ONLY',slot:found.slot,trial:found.autoTrial}:{state:'NOT_FOUND_IN_BOUNDED_LOOKBACK',slot};
 }
 let journalEvolution=await journalTask;
 if(journalEvolution&&Buffer.byteLength(JSON.stringify(journalEvolution))>64000)journalEvolution={state:'SIZE_LIMIT',checkedAt:start,notTrade:true,ordersSent:0};
 let newsMemory=await newsTask;
 if(newsMemory&&Buffer.byteLength(JSON.stringify(newsMemory))>128000)newsMemory=null;
 let costReference=null,independentReview=null;
 try{costReference=await costTask;independentReview=stepIndependent(recovered?.independentReview??null,autoTrial,newsMemory,rows,slot,clock());if(env===process.env&&env.VERCEL_ENV==='production'&&clock()-start<18000)independentReview=await checkSettlements(independentReview,autoTrial,slot,fetchImpl);if(Buffer.byteLength(JSON.stringify(independentReview))>160000)independentReview=null;}catch{}
 let entryExitStudy=null;
 try{entryExitStudy=stepEntryExitStudy(recovered?.entryExitStudy??null,autoTrial,inputs,rows,slot,clock());if(Buffer.byteLength(JSON.stringify(entryExitStudy))>160000)entryExitStudy=null;}catch{}
 let allSignals=null;
 if(env===process.env&&env.VERCEL_ENV==='production'){try{allSignals=await runAllSignals(recovered?.allSignals??null,autoTrial,inputs,rows,slot,clock(),{read,write});if(Buffer.byteLength(JSON.stringify(allSignals))>240000)allSignals={policy:'weex-all-signals-v1',state:'CHECKPOINT_LOST',slot};}catch{allSignals={policy:'weex-all-signals-v1',state:'CHECKPOINT_LOST',slot};}}
 let qualityLab=null;
 try{qualityLab=stepQualityLab(recovered?.qualityLab??null,inputs,rows,slot,clock());if(Buffer.byteLength(JSON.stringify(qualityLab))>128000)qualityLab={state:'UNAVAILABLE',reason:'SIZE_LIMIT',slot};}catch{qualityLab={state:'UNAVAILABLE',reason:'RESEARCH_ERROR',slot};}
 let chochComparison=recovered?.chochComparison??null;
 try{if(clock()-start<20000)chochComparison=stepChochComparison(chochComparison,rows,slot,clock());}catch{/* optional research, retain previous checkpoint */}
 let scenarioBridge=recovered?.scenarioBridge??null;
 try{if(clock()-start<20000)scenarioBridge=stepScenarioBridge(scenarioBridge,rows,inputs,slot,clock(),allSignals);}catch{/* optional audit; leave portfolios untouched */}
 let scenarioEconomics=recovered?.scenarioEconomics??null;
 try{if(clock()-start<20000)scenarioEconomics=stepScenarioEconomics(scenarioEconomics,rows,inputs,slot,clock());}catch{/* optional research, preserve original pilot */}
 const canonicalNow=clock();
 let canonicalDecision=null;
 try{canonicalDecision=canonicalDecisions(inputs,rows,partialMarkets,slot,canonicalNow);if(Buffer.byteLength(JSON.stringify(canonicalDecision))>48000)canonicalDecision=null;}catch{/* optional diagnostic; preserve existing ledgers */}
 let canonicalLifecycle=null;
 try{canonicalLifecycle=stepCanonicalLifecycle(recovered?.canonicalLifecycle??null,canonicalDecision,rows,slot,canonicalNow);if(Buffer.byteLength(JSON.stringify(canonicalLifecycle))>160000)canonicalLifecycle=null;}catch{/* diagnostic only */}
 let canonicalTiming=null;
 try{canonicalTiming=stepCanonicalTiming(recovered?.canonicalTiming??null,canonicalLifecycle,rows,slot,canonicalNow,recovered?.unifiedPilot);if(Buffer.byteLength(JSON.stringify(canonicalTiming))>128000)canonicalTiming=null;}catch{/* research only */}
 let unifiedPilot=recovered?.unifiedPilot??null;
 if(env===process.env&&env.VERCEL_ENV==='production'){try{unifiedPilot=applyOwnerPaperMode(unifiedPilot,slot);unifiedPilot=applyDynamicCapacity(unifiedPilot,slot);unifiedPilot=await runUnifiedPilot(unifiedPilot,canonicalTiming,canonicalLifecycle,rows,slot,canonicalNow,{read,write},recovered?.decisionDesk??null,recovered?.dynamicDesk??null);if(Buffer.byteLength(JSON.stringify(unifiedPilot))>200000)unifiedPilot={pilot:UNIFIED_PILOT,state:'CHECKPOINT_LOST',slot,reason:'STATE_SIZE_LIMIT'};}catch{unifiedPilot={pilot:UNIFIED_PILOT,state:'CHECKPOINT_LOST',slot,reason:'PILOT_ERROR'};}}
 // Research is strictly after the paper decision; bounded and discarded first if necessary.
 let dynamicDesk=recovered?.dynamicDesk??null;
 if(env===process.env&&env.VERCEL_ENV==='production')try{if(clock()-start<22500){const next=stepDynamicDesk(dynamicDesk,canonicalTiming,canonicalLifecycle,rows,slot,canonicalNow);dynamicDesk=Buffer.byteLength(JSON.stringify(next))<=180000?next:{policy:DYNAMIC_POLICY,phase:'INCOMPLETE',slot,reason:'STATE_SIZE_LIMIT'};}}catch{/* stale state blocks candidate selection */}
 let spotStudy=recovered?.spotStudy??null;
 if(env===process.env&&env.VERCEL_ENV==='production')try{
  let observation=null;
  if(clock()-start<12000){const symbol=BINANCE_CRYPTO[Math.floor(slot/M)%BINANCE_CRYPTO.length];observation=await readSpotAbsorption(symbol,slot,fetchImpl);}
  spotStudy=stepSpotStudy(spotStudy,observation,canonicalTiming,rows,slot,clock());
  if(Buffer.byteLength(JSON.stringify(spotStudy))>96000)spotStudy=recovered?.spotStudy??null;
 }catch{/* never change paper execution */}
 let decisionDesk=recovered?.decisionDesk??null;
 if(env===process.env&&env.VERCEL_ENV==='production')try{
  if(clock()-start<23000){const next=stepDecisionDesk(decisionDesk,canonicalTiming,canonicalLifecycle,rows,slot,canonicalNow);decisionDesk=Buffer.byteLength(JSON.stringify(next))<=360000?next:{policy:'decision-desk-350-v1',phase:'INCOMPLETE',slot,reason:'STATE_SIZE_LIMIT',arms:{}};}
 }catch{/* optional comparison only */}
 let leverageShadow=recovered?.leverageShadow??null;
 if(env===process.env&&env.VERCEL_ENV==='production')try{if(clock()-start<23000){const next=stepLeverageShadow(leverageShadow,canonicalTiming,rows,costReference,slot,canonicalNow);if(Buffer.byteLength(JSON.stringify(next))<=96000)leverageShadow=next;}}catch{/* optional shadow only, never change the portfolio */}
 let profitStudy=recovered?.profitStudy??null;
 if(env===process.env&&env.VERCEL_ENV==='production')try{if(clock()-start<23000){const next=stepProfitStudy(profitStudy,canonicalTiming,rows,slot,canonicalNow);if(Buffer.byteLength(JSON.stringify(next))<=600000)profitStudy=next;}}catch{/* optional research; preserve portfolio */}
 let recoveryStudy=recovered?.recoveryStudy??null;
 if(env===process.env&&env.VERCEL_ENV==='production')try{if(clock()-start<23000){const next=stepRecoveryStudy(recoveryStudy,canonicalTiming,rows,slot,canonicalNow);recoveryStudy=Buffer.byteLength(JSON.stringify(next))<=240000?next:{policy:'entry-exit-recovery-359-v1',state:'INCOMPLETE',slot,reason:'STATE_SIZE_LIMIT'};}}catch{/* optional shadow; preserve portfolio */}
 let scannerEvidence=recovered?.scannerEvidence??null,pilotArchive=recovered?.pilotArchive??null,pilotFunding=recovered?.pilotFunding??null;
 if(env===process.env&&env.VERCEL_ENV==='production'&&slot%(5*M)===0){
  if(clock()-start<21000)try{pilotArchive=await archiveLedger(unifiedPilot,pilotArchive,slot,{read,write});}catch{}
  if(clock()-start<17000)try{scannerEvidence=readScannerEvidence(scannerEvidence,await latestHeartbeat(fetchImpl,env),clock());}catch{}
  if(clock()-start<20000)try{pilotFunding=await checkPilotFunding(pilotFunding,unifiedPilot,slot,fetchImpl);}catch{}
 }
 let historyArchive=recovered?.historyArchive??null;
 if(env===process.env&&env.VERCEL_ENV==='production'&&slot%(60*M)===0){
  const attempt=clock()-start<18000?await archivePaperCheckpoint(prior,slot,{read,write}):{state:'TIME_BUDGET',slot};
  historyArchive={...attempt,lastVerifiedSlot:attempt.state==='READBACK_VERIFIED'?attempt.sourceSlot:(historyArchive?.lastVerifiedSlot??null)};
 }
 // New independent research runs last, using the existing immutable observations.
 let marketProfiles=recovered?.marketProfiles??null;
 if(env===process.env&&env.VERCEL_ENV==='production'&&clock()-start<22500)try{const next=stepMarketProfiles(marketProfiles,canonicalTiming,rows,slot,canonicalNow);marketProfiles=Buffer.byteLength(JSON.stringify(next))<=420000?next:{policy:PROFILE_POLICY,state:'INCOMPLETE',slot,reason:'STATE_SIZE_LIMIT'};}catch{/* optional comparison; no effect on existing execution */}
 // Lowest priority bounded research; no new API requests, no effect on existing execution.
 let entryExit370=recovered?.entryExit370??null;
 if(env===process.env&&env.VERCEL_ENV==='production'&&clock()-start<22500)try{const next=stepEntryExit370(entryExit370,canonicalTiming,rows,slot,canonicalNow);entryExit370=Buffer.byteLength(JSON.stringify(next))<=220000?next:{policy:ENTRY_EXIT_370,state:'INCOMPLETE',slot,reason:'STATE_SIZE_LIMIT'};}catch{/* carry; replay/coverage gates prevent promotion */}
 // Report-only accounting after existing trading and study work. No new cron.
 let financial372=recovered?.financial372??null;
 if(env===process.env&&env.VERCEL_ENV==='production'&&clock()-start<22500)try{
  const next=stepFinance372(recovered?.financial372??null,unifiedPilot,slot,env.VERCEL_GIT_COMMIT_SHA);
  if(next.state==='SAVED'&&Buffer.byteLength(JSON.stringify(next))<=180000)financial372=next;
  if(financial372?.state==='SAVED'&&financial372.slot===slot&&slot%(5*M)===0&&clock()-start<16000)financial372=await archiveFinance372(financial372,unifiedPilot,{read,write});
 }catch{/* never block the pilot or existing study */}
 const batch={policy:'market-memory-v1',financial372,entryExit370,marketProfiles,historyArchive,scannerEvidence,pilotArchive,pilotFunding,recoveryStudy,profitStudy,leverageShadow,decisionDesk,dynamicDesk,spotStudy,canonicalDecision,canonicalLifecycle,canonicalTiming,unifiedPilot,megaPaper,scenarioEconomics,scenarioBridge,chochComparison,qualityLab,autoTrial,entryAudit,autoRecovery,costReference,independentReview,entryExitStudy,allSignals,unifiedPolicy,partialMarkets,newsMemory,scenarioCarry,masterQuality,entryDiagnostics,selfEvolution,selfEvolutionPro:pro,journalEvolution,outcomes,due,slot,startedAt:start,completedAt:clock(),rows:rows.sort((a,b)=>a.symbol.localeCompare(b.symbol)),missing:missing.sort((a,b)=>a.symbol.localeCompare(b.symbol)),...base};
 // Unique minute path prevents duplicate writes. No shared portfolio access.
 const path=batchPath(slot);
 let payload=JSON.stringify(batch);
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES&&financial372){batch.financial372={policy:FINANCE372,state:'INCOMPLETE',slot,reason:'BATCH_SIZE_LIMIT'};payload=JSON.stringify(batch);}
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES&&entryExit370){batch.entryExit370={policy:ENTRY_EXIT_370,state:'INCOMPLETE',slot,reason:'BATCH_SIZE_LIMIT'};payload=JSON.stringify(batch);}
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES&&marketProfiles){batch.marketProfiles={policy:PROFILE_POLICY,state:'INCOMPLETE',slot,reason:'BATCH_SIZE_LIMIT'};payload=JSON.stringify(batch);}
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES&&pilotFunding){batch.pilotFunding=null;payload=JSON.stringify(batch);}
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES&&recoveryStudy){batch.recoveryStudy={policy:'entry-exit-recovery-359-v1',state:'INCOMPLETE',slot,reason:'BATCH_SIZE_LIMIT'};payload=JSON.stringify(batch);}
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES&&profitStudy){batch.profitStudy=null;payload=JSON.stringify(batch);}
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES&&leverageShadow){batch.leverageShadow=null;payload=JSON.stringify(batch);}
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES&&dynamicDesk){batch.dynamicDesk={policy:DYNAMIC_POLICY,phase:'INCOMPLETE',slot,reason:'BATCH_SIZE_LIMIT'};payload=JSON.stringify(batch);}
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES&&decisionDesk){batch.decisionDesk={policy:'decision-desk-350-v1',phase:'INCOMPLETE',slot,reason:'BATCH_SIZE_LIMIT',arms:{}};payload=JSON.stringify(batch);}
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES&&spotStudy){batch.spotStudy=null;payload=JSON.stringify(batch);}
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES&&canonicalTiming){batch.canonicalTiming=null;payload=JSON.stringify(batch);}
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES&&canonicalLifecycle){batch.canonicalLifecycle=null;payload=JSON.stringify(batch);}
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES&&canonicalDecision){batch.canonicalDecision=null;payload=JSON.stringify(batch);}
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES&&scenarioEconomics){batch.scenarioEconomics=null;payload=JSON.stringify(batch);}
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES&&scenarioBridge){batch.scenarioBridge=null;payload=JSON.stringify(batch);}
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES&&chochComparison){batch.chochComparison=null;payload=JSON.stringify(batch);}
 // Optional forensic detail must never displace the existing pilot or journal.
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES){
  for(const x of Object.values(entryDiagnostics?.symbols??{})){
   const m=x.moveAudit;if(!m)continue;
   if(m.forensics){m.forensics.trimmed=(m.forensics.trimmed??0)+m.forensics.recent.length;m.forensics.recent=[];}
   if(m.active&&Array.isArray(m.active.evidence))delete m.active.evidence;
  }
  payload=JSON.stringify(batch);
 }
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES&&qualityLab){batch.qualityLab={state:'UNAVAILABLE',reason:'BATCH_SIZE_LIMIT',slot};payload=JSON.stringify(batch);}
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES&&allSignals){batch.allSignals={policy:'weex-all-signals-v1',state:'CHECKPOINT_LOST',slot};allSignals=batch.allSignals;payload=JSON.stringify(batch);}
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES&&entryExitStudy){batch.entryExitStudy=null;entryExitStudy=null;payload=JSON.stringify(batch);}
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES&&independentReview){batch.independentReview=null;independentReview=null;payload=JSON.stringify(batch);}
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES&&costReference){batch.costReference=null;costReference=null;payload=JSON.stringify(batch);}
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES&&entryAudit){batch.entryAudit=null;entryAudit=null;payload=JSON.stringify(batch);}
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES&&autoRecovery){batch.autoRecovery=null;autoRecovery=null;payload=JSON.stringify(batch);}
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES&&unifiedPilot){batch.unifiedPilot={pilot:UNIFIED_PILOT,state:'CHECKPOINT_LOST',slot,reason:'BATCH_SIZE_LIMIT'};payload=JSON.stringify(batch);}
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES&&megaPaper){batch.megaPaper={policy:MEGA_PAPER_POLICY,state:'CHECKPOINT_LOST',slot};payload=JSON.stringify(batch);}
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES&&autoTrial){batch.autoTrial={policy:'weex-auto-trader-72h-v1',state:'CHECKPOINT_LOST',slot};autoTrial=batch.autoTrial;payload=JSON.stringify(batch);}
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES&&unifiedPolicy){batch.unifiedPolicy=null;unifiedPolicy=null;unifiedState='BATCH_SIZE_LIMIT';payload=JSON.stringify(batch);}
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES&&newsMemory){batch.newsMemory=null;newsMemory=null;payload=JSON.stringify(batch);}
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES&&pro){batch.selfEvolutionPro=null;pro=null;proState='BATCH_SIZE_LIMIT';payload=JSON.stringify(batch);}
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES&&journalEvolution){batch.journalEvolution=null;journalEvolution=null;payload=JSON.stringify(batch);}
 if(Buffer.byteLength(payload)>MAX_BATCH_BYTES)return {...base,state:'STORAGE_UNAVAILABLE',reason:'BATCH_SIZE_LIMIT'};
 try{await write(path,payload,{access:'private',allowOverwrite:false,addRandomSuffix:false,contentType:'application/json'})}
 catch(e){if(/already exists|conflict|409/i.test(String(e?.message??'')))return {...base,state:'DUPLICATE_SLOT',slot};return {...base,state:'STORAGE_UNAVAILABLE',slot}}
 const counts=(field)=>rows.reduce((a,r)=>{const k=field(r)??'UNKNOWN';a[k]=(a[k]??0)+1;return a},{});
 return {...base,state:'SAVED',slot,recorded:rows.length,missing:missing.length,byGroup:Object.fromEntries(Object.entries(MEMORY_GROUPS).map(([g,s])=>[g,{configured:s.length,recorded:rows.filter(r=>r.group===g).length,missing:missing.filter(r=>s.includes(r.symbol)).length,outsideModelSession:rows.filter(r=>r.group===g&&r.sessionPreference==='OUTSIDE_MODEL_SESSION').length}])),master:masterLog(masterQuality,slot),selfEvolution:groupedEvolutionSummary(selfEvolution),selfEvolutionPro:pro?{state:proState,...proSummary(pro)}:{state:proState,notTrade:true,ordersSent:0},journalEvolution,journalDue,autoTrial:autoTrialSummary(autoTrial),unifiedPolicy:unifiedPolicy?{state:unifiedState,...unifiedPolicySummary(unifiedPolicy,clock())}:{state:unifiedState,notTrade:true,ordersSent:0},newsDue,newsMemory:newsMemorySummary(newsMemory,clock()),missingMarkets:missing.map(m=>({symbol:m.symbol,reason:m.reason})),partialMarkets:partialMarkets.map(({symbol,reason,spreadBps})=>({symbol,reason,spreadBps})),entryDiagnostics:entryDiagnosticsSummary(entryDiagnostics),lifecycle:{states:counts(r=>r.lifecycle?.scenario?.state),seeded:rows.reduce((n,r)=>n+(r.lifecycle?.stats?.seeded??0),0),entered:rows.reduce((n,r)=>n+(r.lifecycle?.stats?.entered??0),0),measured:rows.reduce((n,r)=>n+(r.lifecycle?.stats?.measured??0),0),notTrade:true},missingReasons:missing.reduce((a,r)=>(a[r.reason]=(a[r.reason]??0)+1,a),{}),quality:{absorption:counts(r=>r.quality?.absorption?.state),pending:rows.reduce((n,r)=>n+(r.quality?.pending?.length??0),0),measured:rows.reduce((n,r)=>n+(qualitySummary(r.quality)?.measured??0),0),notTrade:true},fib:Object.fromEntries([30,60,240].map(n=>[n,counts(r=>r.fib?.[n]?.state)])),wedge:{triangles:Object.fromEntries([3,5,15].map(n=>[n,counts(r=>r.wedge?.triangles?.[n]?.state)])),early:Object.fromEntries([3,5,15].map(n=>[n,counts(r=>r.wedge?.early?.[n]?.state)])),frames:Object.fromEntries([3,5,15].map(n=>[n,counts(r=>r.wedge?.frames?.[n]?.state)])),pending:rows.reduce((n,r)=>n+(r.wedge?.pending?.length??0),0),measured:rows.reduce((n,r)=>n+(r.wedge?.outcomes?.filter(x=>x.status==='MEASURED').length??0),0),notTrade:true},timingExit:{pending:rows.reduce((n,r)=>n+(r.timingExit?.pending?.length??0),0),measured:rows.reduce((n,r)=>n+(r.timingExit?.outcomes?.filter(x=>x.status==='MEASURED').length??0),0),notTrade:true},scenario:{stages:counts(r=>r.scenario?.stage),reasons:counts(r=>r.scenario?.reason),contextAvailable:rows.filter(r=>r.scenarioContext?.context).length,observedBreaks:rows.filter(r=>r.scenario?.stage==='BREAK_OBSERVED'&&r.scenario?.hits?.length).length,pending:rows.reduce((n,r)=>n+(r.scenarioEvaluation?.pending?.length??0),0),measured:rows.reduce((n,r)=>n+(r.scenarioEvaluation?.outcomes?.filter(x=>x.status==='MEASURED').length??0),0),notTrade:true},mtf:{complete:rows.filter(r=>r.mtf?.arms).length,regime:counts(r=>r.mtf?.regime),decision:counts(r=>r.mtf?.decision),arms:Object.fromEntries(['trigger1','trigger3','trigger5','context1','context3','context5','contextLive1','contextLive3','contextLive5','hierarchy1','hierarchy3','hierarchy5'].map(k=>[k,rows.filter(r=>r.mtf?.arms?.[k]===1||r.mtf?.arms?.[k]===-1).length])),notTrade:true},core:{complete:rows.filter(r=>r.core?.reason!=='MISSING_MATCHED_HISTORY').length,phase:counts(r=>r.core?.phase?.phase),acceleration:counts(r=>r.core?.acceleration?.state),decision:counts(r=>r.core?.decision),elephantCompared:rows.filter(r=>r.core?.elephant).length,previousBatch:!!prior,outcomes:outcomes.length,due,notTrade:true}};
}
