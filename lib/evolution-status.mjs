import {activePaperEvidence426} from './active-paper-evidence-426.mjs';
import {recordingStatus426} from './opportunity-ledger-426.mjs';
import {lossReview397,preliminary397,cohortEconomics407,capacityAudit408} from './execution-review-397.mjs';
// Read-only, aggregate-only status for the existing desktop. No raw journal
// records, market requests, storage writes, order or notification changes.
import {readBatch,memoryEnabled} from './market-memory.mjs';
import {canonicalDecisionView,canonicalLifecycleView} from './canonical-decision.mjs';
import {canonicalTimingView,canonicalExecutionView} from './canonical-timing.mjs';
import {unifiedPaperReview} from './mega-unified-paper.mjs';
import {public420} from './paper-epoch-420.mjs';
import {unifiedPilotView} from './unified-paper-pilot-347.mjs';
import {spotStudyView} from './spot-absorption-study.mjs';
import {decisionDeskView,marketDesk,dynamicDeskView} from './decision-desk-350.mjs';
import {leverageShadowView} from './adaptive-leverage-354.mjs';
import {profitStudyView} from './profit-study-356.mjs';
import {marketProfilesView} from './market-profiles-367.mjs';
import {profileReplayEvidence} from './profile-replay-parity-368.mjs';
import {entryExit370View} from './entry-exit-370.mjs';
import {publicLivePullback392} from './live-pullback-392.mjs';
import {publicAuto393} from './pullback-auto-393.mjs';
import {financialView372,finance422,account422} from './financial-reporting-372.mjs';
import {pilotReplay370,entryExitReplay370} from './portfolio-replay-370.mjs';
import {recoveryStudyView} from './entry-exit-recovery-359.mjs';
import {groupedEvolutionSummary} from './self-evolution-groups.mjs';
import {proSummary} from './self-evolution-pro.mjs';
import {newsMemorySummary} from './news-memory.mjs';
import {unifiedPolicySummary,POLICY as UNIFIED_POLICY} from './unified-entry-policy.mjs';
import {MEMORY_SYMBOLS} from '../memory-universe.mjs';
import {autoTrialSummary} from './auto-trader-72h.mjs';
import {megaPaperView} from './mega-paper-341.mjs';
import {correlationView,summarizeCorrelation,evidenceView} from './portfolio-evidence-342.mjs';
import {newsTimingView} from './news-release-audit-342.mjs';
import {astraContinuousStatus417,hourlyAstraDiagnostics} from './astra-weekly-342.mjs';
import {hourlyExitStatus376} from './hourly-exit-report-376.mjs';
import {entryAuditSummary,tradeReview} from './entry-audit.mjs';
import {costView,independentView} from './independent-review.mjs';
import {paperCostSensitivity} from './real-cost-engine.mjs';
import {fibAvailabilityView} from './fib-context.mjs';
import {entryExitView} from './entry-exit-study.mjs';
import {qualityLabView} from './quality-lab.mjs';
import {chochComparisonView} from './fib-choch-comparison.mjs';
import {allSignalsView} from './all-signals.mjs';
import {scenarioBridgeView} from './scenario-portfolio-bridge.mjs';
import {scenarioEconomicsView} from './scenario-entry-economics.mjs';
import {sixPointEvidence} from './six-point-358.mjs';
import {evolutionEvidence382} from './evolution-evidence-382.mjs';
import {scannerView,ledgerEvidence} from './evidence-360.mjs';
const M=60000;
const num=x=>Number.isFinite(x)?x:null;
const avg=(x,n)=>Number.isFinite(x)&&Number.isFinite(n)&&n>0?Math.round(x/n*100)/100:null;
const keys=['CRYPTO','METALS','FX','EQUITY'];
export function evolutionView(batch,now,env=process.env){
 const base={generatedAt:now,commit:/^[a-f0-9]{40}$/i.test(env.VERCEL_GIT_COMMIT_SHA??'')?env.VERCEL_GIT_COMMIT_SHA.slice(0,7):null,continuous:env.WEEX_MEMORY_UNTIL==='CONTINUOUS',notTrade:true,changesLiveSignals:false,ordersSent:0,opportunityRecord426:recordingStatus426(env,now)};
 if(!memoryEnabled(env,now))return {...base,state:'DISABLED'};
 if(!batch||!Number.isSafeInteger(batch.slot)||batch.slot>now||!Number.isSafeInteger(batch.completedAt)||batch.completedAt>now)return {...base,state:'NO_DATA'};
 const age=now-batch.completedAt;
 const result={...base,state:age>3*M?'STALE':'FRESH',slot:batch.slot,completedAt:batch.completedAt,recorded:batch.rows?.filter(r=>MEMORY_SYMBOLS.includes(r.symbol)).length??null,configured:MEMORY_SYMBOLS.length};
 result.checkpointStorage376=batch.checkpointStorage376??null;
 result.researchRecovery376=batch.researchRecovery376??null;
 result.optuna380=batch.optuna380??null;
 result.missingMarkets=(batch.missing??[]).filter(x=>MEMORY_SYMBOLS.includes(x.symbol)).map(x=>({symbol:x.symbol,reason:['TIME_BUDGET','FEED_UNAVAILABLE','NO_FRESH_SYNCHRONIZED_FEED','PRICE_NOT_FRESH','BOOK_INVALID','BOOK_BAND_NOT_COVERED','BOOK_NO_VOLUME_IN_BAND','BOOK_PRICE_NOT_SYNCED','EXECUTED_VOLUME_UNAVAILABLE'].includes(x.reason)?x.reason:'UNKNOWN'}));
 result.partialMarkets=(batch.partialMarkets??[]).filter(x=>MEMORY_SYMBOLS.includes(x.symbol)).map(x=>({symbol:x.symbol,reason:result.missingMarkets.find(m=>m.symbol===x.symbol)?.reason??'UNKNOWN',spreadBps:num(x.spreadBps),priceOnly:true}));
 result.marketCoverage={full:result.recorded,priceOnly:result.partialMarkets.length,unavailable:Math.max(0,MEMORY_SYMBOLS.length-(result.recorded??0)-result.partialMarkets.length),diagnostics:result.partialMarkets.map(p=>({...p,tradeEligible:false,detail:p.reason==='BOOK_NO_VOLUME_IN_BAND'&&p.spreadBps>20?'SPREAD_EXCEEDS_10BPS_EACH_SIDE':p.reason==='EXECUTED_VOLUME_UNAVAILABLE'?'NO_CONFIRMED_EXECUTED_VOLUME':p.reason}))};
 try{result.canonicalDecision=canonicalDecisionView(batch.canonicalDecision,now);}catch{result.canonicalDecision=null;}
 try{result.canonicalLifecycle=canonicalLifecycleView(batch.canonicalLifecycle,now);}catch{result.canonicalLifecycle=null;}
 try{result.canonicalTiming=canonicalTimingView(batch.canonicalTiming);}catch{result.canonicalTiming=null;}
 try{result.leverageShadow=leverageShadowView(batch.leverageShadow,now);}catch{result.leverageShadow=null;}
 try{result.profitStudy=profitStudyView(batch.profitStudy,now);}catch{result.profitStudy=null;}
 try{result.marketProfiles=marketProfilesView(batch.marketProfiles,now);}catch{result.marketProfiles=null;}
 try{result.entryExit370=entryExit370View(batch.entryExit370,now);}catch{result.entryExit370=null;}
 try{result.pullback392=publicLivePullback392(batch.pullback392,batch.slot);}catch{result.pullback392={state:'UNAVAILABLE',notTrade:true,ordersSent:0,automaticPromotion:false};}
 try{result.pullbackAuto393=publicAuto393(batch.pullback393,batch.slot,batch.optuna380?.pullbackState??null);}catch{result.pullbackAuto393={state:'UNAVAILABLE',notTrade:true,ordersSent:0,automaticPromotion:false};}
 try{result.recoveryStudy=recoveryStudyView(batch.recoveryStudy,now);}catch{result.recoveryStudy=null;}
 try{result.unifiedPaperReview=unifiedPaperReview(batch.canonicalTiming,batch.megaPaper);}catch{result.unifiedPaperReview=null;}
 try{result.unifiedPilot=unifiedPilotView(batch.unifiedPilot);}catch{result.unifiedPilot=null;}
 result.paper420=public420(batch.paper420)??(env===process.env&&env.VERCEL_ENV==='production'?{policy:'weex-paper-epoch-420-v1',state:'WAITING_FIRST_CHECKPOINT',currency:'EUR',initial:1000,margin:50,notTrade:true,ordersSent:0}:null);
 result.pilotRecovery409=batch.pilotRecovery409??null;
 result.legacyRecovery410=batch.legacyRecovery410??null;
 try{result.financial372=batch.paper420?finance422(batch.paper420,now):financialView372(batch.unifiedPilot,batch.financial372,now);}catch{result.financial372=null;}
 try{
  const current=Object.hasOwn(batch,'paper420');
  const p=current?account422(batch.paper420):result.unifiedPilot;
  result.canonicalExecution=canonicalExecutionView(batch.canonicalLifecycle,batch.canonicalTiming,result.unifiedPaperReview,now,current&&p?{...p,audit:p.rejected422??[]}:p);
  if(result.canonicalExecution)result.canonicalExecution={...result.canonicalExecution,pilotSource:current?'paper420':'unifiedPilot',pilotCurrency:current?'EUR':'USD',pilotAvailable:!!p};
 }catch{result.canonicalExecution=null;}
 try{result.activePaperEvidence426=activePaperEvidence426(batch.paper420,now);}catch{result.activePaperEvidence426={source:'paper420',currency:'EUR',state:'SOURCE_UNAVAILABLE',notTrade:true,ordersSent:0};}
 try{result.spotStudy=spotStudyView(batch.spotStudy,now);}catch{result.spotStudy=null;}
 try{result.dynamicDesk=dynamicDeskView(batch.dynamicDesk);}catch{result.dynamicDesk=null;}
 try{result.lossReview397=batch.paper420?{...lossReview397(account422(batch.paper420),batch.slot),source:'paper420',currency:'EUR'}:lossReview397(batch.unifiedPilot,batch.slot);result.preliminary397=preliminary397(batch.entryExit370);}catch{result.lossReview397=null;result.preliminary397=null;}
 try{result.cohortEconomics407={...cohortEconomics407(batch.unifiedPilot,batch.slot),source:'unifiedPilot',currency:'USD',scope:'LEGACY_FIXED_FILL'};}catch{result.cohortEconomics407={state:'SOURCE_UNAVAILABLE',notTrade:true,ordersSent:0,changesPortfolio:false};}
 try{result.capacityAudit408={...capacityAudit408(batch.unifiedPilot,batch.slot),source:'unifiedPilot',currency:'USD',scope:'LEGACY_FIXED_FILL'};}catch{result.capacityAudit408={state:'SOURCE_UNAVAILABLE',notTrade:true,ordersSent:0,changesPortfolio:false};}
 try{result.marketDesk=marketDesk(batch,now);if(result.paper420&&result.marketDesk?.items){const a=result.paper420;result.marketDesk={...result.marketDesk,items:result.marketDesk.items.map(x=>{const p=a.positions?.find(y=>y.symbol===x.symbol),q=a.pending?.find(y=>y.symbol===x.symbol);return p?{...x,state:'PAPER_OPEN',direction:p.d===1?'LONG':'SHORT'}:q?{...x,state:'PAPER_PENDING',direction:q.d===1?'LONG':'SHORT'}:x;})};}result.decisionDesk=decisionDeskView(batch.decisionDesk);}catch{result.marketDesk=null;result.decisionDesk=null;}
 result.news=newsMemorySummary(batch.newsMemory,now);
 try{result.newsTiming=newsTimingView(batch.newsMemory,now);}catch{result.newsTiming=null;}
 try{result.correlation=summarizeCorrelation(correlationView(batch.rows??[],batch.slot));}catch{result.correlation=null;}
 try{result.profitEvidence={...evidenceView(batch.megaPaper),source:'megaPaper',scope:'LEGACY_RESEARCH'};}catch{result.profitEvidence=null;}
 try{result.allSignals=allSignalsView(batch.allSignals,now);}catch{result.allSignals=null;}
 try{result.scenarioBridge=scenarioBridgeView(batch.scenarioBridge,now);}catch{result.scenarioBridge=null;}
 try{result.scenarioEconomics=scenarioEconomicsView(batch.scenarioEconomics);}catch{result.scenarioEconomics=null;}
 try{result.entryExitStudy=entryExitView(batch.entryExitStudy);}catch{result.entryExitStudy=null;}
 try{result.qualityLab=qualityLabView(batch.qualityLab);}catch{result.qualityLab=null;}
 try{result.chochComparison=chochComparisonView(batch.chochComparison);}catch{result.chochComparison=null;}
 try{result.fibAvailability=fibAvailabilityView(batch.rows);}catch{result.fibAvailability=null;}
 try{result.costReference=costView(batch.costReference,now);result.independentReview=independentView(batch.independentReview,now);}catch{result.costReference=null;result.independentReview=null;}
 try{result.realCost=paperCostSensitivity(batch.independentReview,result.costReference);}catch{result.realCost=null;}
 try{result.autoTrader=autoTrialSummary(batch.autoTrial);}catch{result.autoTrader=null;}
 try{result.megaPaper=megaPaperView(batch.megaPaper);}catch{result.megaPaper=null;}
 // Historic controls are evidence, not active portfolios; preserve exact raw
 // state and explicitly label the view even when original state was RUNNING.
 for(const [key,view] of [['autoTrial','autoTrader'],['megaPaper','megaPaper'],['allSignals','allSignals']]){
  const a=batch.legacyRecovery410?.sections?.[key],v=result[view];
  if(a?.state==='ARCHIVE_RESTORED'&&v)result[view]={...v,originalState:v.state,state:['FINISHED','FINISHED_INCOMPLETE','INCOMPLETE'].includes(v.state)?v.state:'ARCHIVE_ONLY',archivedOnly:true,restarted:false,archiveSlot:batch.legacyRecovery410.sourceSlot};
 }
 try{result.entryAudit=entryAuditSummary(batch.entryAudit);result.tradeReview={...tradeReview(batch.autoTrial),source:'autoTrial',scope:'LEGACY_RESEARCH'};result.autoRecovery=batch.autoRecovery?{state:batch.autoRecovery.state,slot:batch.autoRecovery.slot,archive:batch.autoRecovery.trial?autoTrialSummary(batch.autoRecovery.trial):null}:null;}catch{result.entryAudit=null;result.tradeReview=null;result.autoRecovery=null;}
 try{result.unified=batch.unifiedPolicy?.policy===UNIFIED_POLICY?unifiedPolicySummary(batch.unifiedPolicy,now):null;}catch{result.unified=null;}
 try{
  const x=batch.selfEvolution?.policy==='weex-self-evolution-groups-v1'?groupedEvolutionSummary(batch.selfEvolution):null;
  result.groups=x?keys.map(group=>{const v=x.groups[group],m=v.metrics[v.paperSelected];return {group,configured:v.configured,phase:v.phase,status:v.status,selected:v.paperSelected,candidate:v.candidate,pending:v.pending,expected:m.expected,measured:m.measured,trades:m.trades,meanNetBps:avg(m.net,m.trades),lastDecision:v.lastDecision?.reason??null};}):null;
 }catch{result.groups=null;}
 try{
  const x=batch.selfEvolutionPro?.policy==='weex-self-evolution-pro-v1'?proSummary(batch.selfEvolutionPro):null;
  result.pro=x?{phase:x.phase,pending:x.pending,conflicts:x.conflicts,late:x.late,cohorts:Object.entries(x.cohorts).map(([key,v])=>({key,selected:v.selected,frozen:v.frozen,decision:v.decision?.reason??null,expected:v.metrics.D0.expected,measured:v.metrics.D0.measured,newsKnown:v.metrics.D0.newsKnown,arms:Object.entries(v.metrics).map(([arm,m])=>({arm,trades:m.trades,meanNetBps:avg(m.net,m.trades),meanStressBps:avg(m.stress,m.trades),meanMaeBps:num(m.meanMae),advantageBps:avg(m.advantage,m.measured)}))}))}:null;
 }catch{result.pro=null;}
 try{
  const j=batch.journalEvolution;
  result.journal=j?{state:j.state,checkedAt:num(j.checkedAt),fresh:Number.isFinite(j.checkedAt)&&j.checkedAt<=now&&now-j.checkedAt<=40*M,frozenAt:num(j.frozenAt),endAt:num(j.endAt),strongStatus:j.strong?.status??null,cohorts:Object.entries(j.cohorts??{}).map(([key,v])=>({key,status:v.status,delay:num(v.historical?.nomination?.delay),historicalN:num(v.historical?.baseline?.n),historicalLiftBps:num(v.historical?.nomination?.liftBps),forwardN:num(v.forward?.n),forwardNetBps:num(v.forward?.netBps),forwardStressBps:num(v.forward?.stressBps)}))}:null;
 }catch{result.journal=null;}
 try{result.scannerEvidence=scannerView(batch.scannerEvidence,now);result.ledgerEvidence={...ledgerEvidence(batch.unifiedPilot,batch.pilotFunding,batch.pilotArchive,batch.costReference,now),source:'unifiedPilot',currency:'USD',scope:'LEGACY_LEDGER'};}catch{result.ledgerEvidence=null;}
 try{result.sixPointEvidence={...sixPointEvidence(batch,result),source:'unifiedPilot',currency:'USD',scope:'LEGACY_LEDGER',activeAccount426:result.activePaperEvidence426?{source:'paper420',currency:'EUR',state:result.activePaperEvidence426.state,closed:result.activePaperEvidence426.trades??null,from:result.activePaperEvidence426.from??null,to:result.activePaperEvidence426.to??null}:null};}catch{result.sixPointEvidence={state:'UNAVAILABLE',notTrade:true,ordersSent:0};}
 result.evolutionEvidence382=evolutionEvidence382(result);
 return result;
}
export async function readEvolutionStatus({now=Date.now(),env=process.env,read=readBatch,includeReplay=false}={}){
 if(!memoryEnabled(env,now))return evolutionView(null,now,env);
 const slot=Math.floor(now/M)*M;
 // Bounded lookback. Never trigger a market scan from opening the panel.
 for(let i=1;i<=4;i++){const b=await read(slot-i*M);if(b){const view=evolutionView(b,now,env);if(includeReplay){let prev=null;try{prev=await read(b.slot-M);}catch{}view.profileReplay=profileReplayEvidence(prev,b);view.pilotReplay={...pilotReplay370(prev,b),source:'unifiedPilot',currency:'USD',scope:'LEGACY_REPLAY'};view.entryExitReplay=entryExitReplay370(prev,b);}if(env===process.env&&env.VERCEL_ENV==='production'){try{view.astra=await astraContinuousStatus417(now,{includeIncident:includeReplay});view.astra.hourlyLocal=hourlyAstraDiagnostics(b,now);if(includeReplay)view.closedExitReplay375=await hourlyExitStatus376(now);}catch{view.astra={state:'UNAVAILABLE',notTrade:true};}}view.evolutionEvidence382=evolutionEvidence382(view);return view;}}
 return evolutionView(null,now,env);
}
export async function handleEvolutionStatus(req,res){
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Cache-Control','public, max-age=0, s-maxage=30');
 if(req.method!=='GET')return res.status(405).json({state:'METHOD_NOT_ALLOWED'});
 try{return res.status(200).json(await readEvolutionStatus({includeReplay:req.query?.profileReplay==='1'}));}
 catch{res.setHeader('Cache-Control','no-store');return res.status(503).json({state:'UNAVAILABLE',notTrade:true,changesLiveSignals:false});}
}





