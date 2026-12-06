// WEEX RADAR cron: ntfy-only delivery. Market filtering is unchanged.
// Google Chrome and Telegram endpoints remain in the repo for backward
// compatibility, but are not imported or called by this scheduled workflow.
import {sharedMarketSetups} from '../lib/mega-market-entry.mjs';
import {publishQualifiedMarketEntries} from '../lib/mega-market-study.mjs';
import {timingSafeEqual} from 'node:crypto';
import {jwtVerify,createRemoteJWKSet} from 'jose';
import {_test as marketSafety} from './signals.mjs';
import {observeEarlyPush} from '../lib/early-push.mjs';
import {sharedForecastReader} from '../lib/shared-minute-forecast.mjs';
import {runForecastNotifications} from '../lib/forecast-ntfy.mjs';
import {ntfySend,publishNtfy} from '../lib/ntfy-alerts.mjs';
import {linkConfirmedForecasts} from '../lib/two-stage-confirmation.mjs';
import {adviseSymbol} from '../lib/advisor.mjs';
import {filterPhoneCandidates,phoneGate,PHONE_POLICY} from '../lib/directional-notification-policy.mjs';
import {checkEntryLevels} from '../lib/entry-quality.mjs';
import {summarizeFilterDiagnostics} from '../lib/filter-diagnostics.mjs';
import {assessNetCosts} from '../lib/net-costs.mjs';
import {monitorDispatch,snapshotMarkets,latestHeartbeat,githubBackupStandby} from '../lib/health-monitor.mjs';
const JWKS=createRemoteJWKSet(new URL('https://token.actions.githubusercontent.com/.well-known/jwks'));
function secureEquals(a,b){if(!a||!b)return false;let x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y)}
async function authorized(req){
 const header=req.headers.authorization||'';
 if(header.startsWith('Bearer ')){
  try{
   const {payload}=await jwtVerify(header.substring(7),JWKS,{issuer:'https://token.actions.githubusercontent.com',audience:'weex-radar-push'});
   return payload.repository==='Alex-Rodermel-spec/weex-radar'&&payload.ref==='refs/heads/main'&&
    ['schedule','workflow_dispatch'].includes(payload.event_name)&&
    String(payload.workflow_ref||'')==='Alex-Rodermel-spec/weex-radar/.github/workflows/push-notifications.yml@refs/heads/main' ? 'github' : null;
  }catch{return false}
 }
 return secureEquals(req.headers['x-radar-cron-key'],process.env.PUSH_CRON_KEY) ? 'cron' : null;
}
// Audit scheduling without storing secrets, subscriber addresses or balances.
// Log each authorized run, including healthy scans with zero trading signals.
export function dispatchAudit(source,http,body,checkedAt=Date.now()){
 if(!['cron','github'].includes(source))throw Error('Unknown scheduler');
 return JSON.stringify({source,http,checkedAt,
   signals:Number.isSafeInteger(body?.signals)?body.signals:0,
   delivered:Number.isSafeInteger(body?.delivered)?body.delivered:0,
   failed:Number.isSafeInteger(body?.failed)?body.failed:0,
   subscribers:Number.isSafeInteger(body?.subscribers)?body.subscribers:null,
   duplicates:Number.isSafeInteger(body?.duplicates)?body.duplicates:0});
}
async function safeEarlyPush(confirmedPriority){
 try{
  const early=await observeEarlyPush({confirmedPriority});
  // Audit scans even when no early signal is found.
  console.info('WEEX_RADAR_EARLY_DISPATCH '+JSON.stringify(early));
  return early;
 }catch(e){
  console.warn('WEEX_RADAR_EARLY_SCAN_FAILED '+String(e.message||e).slice(0,110));
  return {checked:0,earlySignals:0,delivered:0,failed:1};
 }
}
async function reply(res,source,http,body,markets=null){
 console.info('WEEX_RADAR_DISPATCH '+dispatchAudit(source,http,body));
 // Monitoring must NEVER stop normal signals or turn a healthy scan into HTTP 503.
 // Run after ntfy delivery has already been accepted and all scan work finished.
 try{await monitorDispatch({source,http,markets,early:body?.early,ntfy:body?.ntfy})}
 catch(e){console.warn('WEEX_RADAR_HEALTH_CHECK_FAILED '+String(e.message||e).slice(0,85))}
 return res.status(http).json(body);
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST'&&req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
 const source=await authorized(req);
 if(!source)return res.status(401).json({error:'Unauthorized'});
 // Dedicated, explicitly requested MEMORY capture never runs trading dispatch.
 if(req.query?.memory==='collect'){
  if(req.method!=='POST'||source!=='cron')return res.status(405).json({error:'Explicit authenticated cron POST required'});
  try{
   const {collectMarketMemory}=await import('../lib/market-memory.mjs');
   const result=await collectMarketMemory();
   return res.status(['STORAGE_UNAVAILABLE','NO_VALID_SAMPLES'].includes(result.state)?503:200).json(result);
  }catch{return res.status(503).json({mode:'PUBLIC_MEMORY_SHADOW',state:'UNAVAILABLE',ordersSent:0,changesLiveSignals:false})}
 }
 // No Blob/VAPID/Telegram dependency; secret ntfy topic stays server-side.
 if(!process.env.PUSH_CRON_KEY)return res.status(503).json({error:'Cron not configured'});
 // The minute-by-minute cron is the PRIMARY source of notifications.
 // GitHub checks the heartbeat before any 1m/5m scan or ntfy send.
 // This prevents two concurrently running schedulers from posting the same
 // candle as two notifications. If cron is stale or monitoring is unavailable,
 // keep the existing GitHub emergency fallback.
 if(source==='github'){
  const heartbeat=await latestHeartbeat();
  if(githubBackupStandby(heartbeat)){
   console.info('WEEX_RADAR_GITHUB_STANDBY '+JSON.stringify({
    reason:'cron-heartbeat-recent',lastSeenAt:heartbeat.last.at
   }));
   return res.status(200).json({
    ok:true,standby:true,deliveryMode:'cron-primary/github-backup',
    signals:0,delivered:0,failed:0,duplicates:0,
    note:'Primary cron is active; GitHub backup correctly skipped this scan.'
   });
  }
 }
 // Start the silent 1m forecaster immediately. It must not delay
 // the confirmed 5m LONG/SHORT notification path; it never publishes ntfy.
 let healthMarkets=null;
 const earlyStartedAt=Date.now();
 // Resolve even on scanner failure: EARLY has no dependency on delivery success.
 let releasePriority;
 const confirmedPriority=new Promise(resolve=>{releasePriority=resolve});
 // A confirmed 5m signal is valid at most 90 seconds after candle close.
 // Outside that window (and away from the next close), EARLY may send
 // immediately; there is no reason to wait for the slower full 5m scan.
 const fiveAge=Date.now()%300000;
 if(fiveAge>90000&&fiveAge<270000)releasePriority([]);
 const earlyPromise=safeEarlyPush(confirmedPriority).then(early=>{
  console.info('WEEX_RADAR_EARLY_RUNTIME '+JSON.stringify({
   elapsedMs:Date.now()-earlyStartedAt,checked:early.checked,
   earlySignals:early.earlySignals,failed:early.failed
  }));
  return early;
 });
 try{
  const response=await fetch('https://weex-radar.vercel.app/api/signals',{cache:'no-store',signal:AbortSignal.timeout(26000),redirect:'error',headers:{'x-radar-cron-key':process.env.PUSH_CRON_KEY,'x-radar-shared-scan':'1'}});
  if(!response.ok)throw Error('Radar API '+response.status);
  const result=await response.json();
  if(!Number.isFinite(result.generatedAt)||Math.abs(Date.now()-result.generatedAt)>90000||!Array.isArray(result.symbols))throw Error('Stale/invalid scan');
  healthMarkets=snapshotMarkets(result.symbols);
  // Snapshot-only telemetry. No order, alert, storage or scan decision changes.
  console.info('WEEX_RADAR_FILTER_DIAGNOSTICS '+
    JSON.stringify(summarizeFilterDiagnostics(result.symbols)));
  // Scenario status notices run after live delivery, separately from entries.
  let forecastFollowup={
   enabled:false,checked:0,sent:0,failed:0,pending:0,duplicates:0,
   reason:'SCENARIO_FOLLOWUP_NOT_RUN'
  };
  const candidates=result.symbols.filter(s=>s.status==='ok'&&['LONG','SHORT'].includes(s.direction)&&
    s.expiresAt>Date.now()+15000&&s.exchange&&s.candleCloseTime);
  // A cached or slow scan is NOT a live entry. Recheck exchange quotes immediately
  // before gateway delivery, and stop late 5-minute-candle alerts.
  const recheckReasons={},perSymbolRecheck=new Map();
  const rejectForSymbol=(reason,symbol)=>{recheckReasons[reason]=(recheckReasons[reason]||0)+1;perSymbolRecheck.set(symbol,reason);return null;};
  const checked=await Promise.all(candidates.map(async signal=>{
    const reject=reason=>rejectForSymbol(reason,signal.symbol);
    if(Date.now()-signal.candleCloseTime>90000)return reject('STALE_CANDLE');
    try{
      const quote=await marketSafety.fetchCurrentQuote(signal.symbol,signal.exchange);
      const quality=marketSafety.currentPriceQuality(signal.direction,signal.price,
        Number(signal.indicators?.atr),quote.price);
      // A second live quote can invalidate the remaining R/R or nearby level.
      // Re-evaluate before any notification; never mix WEEX/Bybit prices.
      const entry=checkEntryLevels({
        direction:signal.direction,entry:quote.price,
        stop:Number(signal.stop),take:Number(signal.take),
        nearestLevel:signal.entryQuality?.nearestLevel??null
      });
      // Recalculate from current WEEX bid/ask. In LONG/SHORT-only mode,
      // missing or unfavorable modeled costs MUST block phone alerts.
      const costReview=assessNetCosts({
        exchange:signal.exchange,direction:signal.direction,
        entryMid:quote.price,stop:Number(signal.stop),take:Number(signal.take),
        bid:quote.bid,ask:quote.ask
      });
      if(!quality.ok)return reject('PRICE_MOVED_OR_INVALID');
      if(signal.entryQuality?.ok!==true)return reject('ORIGINAL_ENTRY_RISK');
      if(!entry.ok)return reject('FRESH_ENTRY_RISK');
      const refreshed={...signal,livePrice:quote.price,entryQuality:entry,costReview};
      refreshed.advisor=adviseSymbol(refreshed,Date.now());
      return refreshed;
    }catch{return reject('QUOTE_OR_RECHECK_UNAVAILABLE')}
  }));
  const withFreshQuote=checked.filter(Boolean);
  // Freeze SAME pre-publication quote for №110's prospective old/new phone
  // gate study, including candidates rejected by the new strict gate.
  // No future candle, new market request, order or extra phone message.
  const abObservedAt=Date.now();
  const baselineCandidates=withFreshQuote.map(s=>({
   symbol:s.symbol,direction:s.direction,candleCloseTime:s.candleCloseTime,
   observedAt:abObservedAt,entryMid:s.livePrice,
   entrySpreadBps:s.costReview?.observedSpreadBps??null,
   phoneDecision:phoneGate(s,abObservedAt)
  }));
  const review=filterPhoneCandidates(withFreshQuote,Date.now());
  // STRONG needs a REAL earlier ordinary PRE_BREAK notification plus closed 5m.
  // If early history is absent, the safe fallback label is NORMAL.
  const twoStage=await linkConfirmedForecasts(review.accepted,{now:Date.now()});
  const signals=twoStage.signals;
  releasePriority(signals.map(s=>s.symbol));
  const directionalDiagnostics={
   ...review.diagnostics,rawCandidates:candidates.length,
   recheckRejected:candidates.length-withFreshQuote.length,
   recheckReasons,
   advisorBlocked:withFreshQuote.filter(s=>phoneGate(s,abObservedAt)==='NOT_REVIEW_APPROVED').map(s=>({symbol:s.symbol,direction:s.direction,status:s.advisor?.status??null,reason:s.advisor?.reason??null,costStatus:s.costReview?.status??null,netRR:s.costReview?.netRR??null})),
   submittedToNtfy:signals.length,
   strongAfterOrdinary:twoStage.linked,
   strongDowngradedWithoutEvidence:twoStage.downgraded,
   earlyHistoryAvailable:twoStage.historyAvailable
  };
  console.info('WEEX_RADAR_DIRECTIONAL_GATE '+JSON.stringify(directionalDiagnostics));
  // Only fresh, cost-reviewed, manually REVIEW-rated 5m directional
  // candidates reach ntfy. This code neither trades nor changes WEEX leverage.
  const ntfyPromise=signals.length?ntfySend('confirmed',signals).catch(e=>{
   console.warn('WEEX_RADAR_NTFY_DISPATCH_FAILED '+String(e.message||e).slice(0,80));
   return {enabled:false,delivered:0,failed:1,duplicates:0};
  }):Promise.resolve({enabled:Boolean(process.env.NTFY_TOPIC),delivered:0,failed:0,duplicates:0});
  const [early,ntfy]=await Promise.all([earlyPromise,ntfyPromise]);
  console.info('WEEX_RADAR_CONFIRMED_DELIVERY '+JSON.stringify({
   submitted:signals.length,delivered:ntfy.delivered,failed:ntfy.failed,
   duplicates:ntfy.duplicates,finalRejected:ntfy.finalRejected??0}));
  // Compact per-market real gate attribution, independent of research outcomes.
  try{
   const submitted=new Set(signals.map(s=>s.symbol)),raw=new Set(candidates.map(s=>s.symbol));
   const accepted=new Set(ntfy.acceptedSymbols??[]),ab=new Map(baselineCandidates.map(s=>[s.symbol,s]));
   for(const s of result.symbols.slice(0,31)){
    const d=ab.get(s.symbol);
    console.info('WEEX_RADAR_108_DECISION '+JSON.stringify({symbol:s.symbol,observedAt:abObservedAt,
     at:s.candleCloseTime??null,exchange:s.exchange??null,direction:s.direction??null,
     price:s.price??null,stage:accepted.has(s.symbol)?'PUBLISHED':submitted.has(s.symbol)?'SUBMITTED_NOT_VERIFIED':
      perSymbolRecheck.get(s.symbol)??(raw.has(s.symbol)?'PHONE_GATE_BLOCKED':s.filterDiagnostic?.stage??'NO_FRESH_CANDIDATE'),
     phoneDecision:d?.phoneDecision??null,reason:typeof s.reason==='string'?s.reason.slice(0,120):null}));
   }
  }catch{/* diagnostics cannot affect live delivery */}
  // Separate forecast channel is strictly observational and optional.
  // Evaluate every existing minute dispatch from shared closed bars; retain the
  // ten-minute publication cap. Never delay confirmed delivery or permit orders.
  let independentForecast={mode:'SEPARATE_NTFY_FORECAST_1_5_10',
   configured:false,delivered:0,failed:0,ordersSent:0};
  try{
   independentForecast=await runForecastNotifications({
    sharedMinute:true,reader:sharedForecastReader(early.forecastBars1m,result.symbols),
    prioritySymbols:[...signals.map(s=>s.symbol),...(early.acceptedSymbols??[])]
   });
   console.info('WEEX_RADAR_FORECAST_DISPATCH '+JSON.stringify(independentForecast));
  }catch(e){
   console.warn('WEEX_RADAR_FORECAST_DISPATCH_FAILED '+
    String(e.message||e).slice(0,95));
   independentForecast.failed=1;
  }
  // Owner-approved scenario status notices, after independent forecasts.
  // Never authorize an entry or replace the existing #108 confirmation.
  let entryPrimaryRows=null;
  try{
   const {runScenarioAutofollow,runObservationAutofollow}=await import('../lib/scenario-autofollow.mjs');
   const masterContext={};
   forecastFollowup=await runScenarioAutofollow({barsBySymbol:early.forecastBars1m,publish:publishNtfy,masterContext});
   if(masterContext.radarHistoryComplete===true)entryPrimaryRows=masterContext.primaryRows;
   console.info('WEEX_RADAR_SCENARIO_AUTOFOLLOW_CYCLE '+JSON.stringify(forecastFollowup));
   const observationFollowup=await runObservationAutofollow({barsBySymbol:early.forecastBars1m,publish:publishNtfy,masterContext});
   console.info('WEEX_RADAR_MEGA_BRAIN_LIVE_TIMER '+JSON.stringify(observationFollowup.master??{status:'UNAVAILABLE'}));
   console.info('WEEX_RADAR_MEGA_BRAIN_PHONE '+JSON.stringify(observationFollowup.masterPhone??{enabled:false,status:'UNAVAILABLE'}));
   forecastFollowup.observations=observationFollowup;
   console.info('WEEX_RADAR_OBSERVATION_AUTOFOLLOW_CYCLE '+JSON.stringify(observationFollowup));
  }catch{
   forecastFollowup={enabled:true,failed:1,sent:0,reason:'HISTORY_OR_FOLLOWUP_UNAVAILABLE',ordersSent:0};
   console.warn('WEEX_RADAR_SCENARIO_AUTOFOLLOW_UNAVAILABLE');
  }
  // Owner-requested no-cost screenshot inbox. Manual ntfy screenshot posts
  // trigger only existing read-only public WEEX forecast observations.
  // Runs AFTER critical 5m ntfy signals and independent forecast delivery;
  // fails independently and cannot alter #108's live signal gates/orders.
  let freeScreenshotResearch={configured:false,due:false,accepted:0,
   studiesFrozen:0,studiesCompleted:0,paidModelCalls:0,imagesDownloaded:0};
  try{
   const {runFreeScreenshotInbox}=await import('../lib/v110-ntfy-free-screenshot-inbox.mjs');
   freeScreenshotResearch=await runFreeScreenshotInbox();
   if(freeScreenshotResearch.accepted||freeScreenshotResearch.studiesCompleted)
    console.info('WEEX_RADAR_FREE_SCREENSHOT_STUDY '+JSON.stringify(freeScreenshotResearch));
  }catch(e){
   console.warn('WEEX_RADAR_FREE_SCREENSHOT_UNAVAILABLE '+String(e.message||e).slice(0,75));
  }
  // Owner-opted automatic PAPER simulator: 5 distinct crypto coins at 15
  // VIRTUAL EUR each. Runs only after confirmed ntfy alerts and forecasts.
  // It never calls WEEX private trade endpoints; failures cannot block alerts.
  let paperTrading={mode:'PAPER_ONLY',enabled:false,ordersSent:0};
  try{
   const {runPaperTrading}=await import('../lib/paper-trading-store.mjs');
   const marketSetups=sharedMarketSetups(early.forecastBars1m,result.symbols,Date.now(),32);
   paperTrading=await runPaperTrading({confirmed:signals,
    baselineCandidates,marketSetups,marketBars:early.forecastBars1m,
    quoteReader:symbol=>marketSafety.fetchCurrentQuote(symbol,'WEEX')});
   const marketNotices=paperTrading.marketNotices??[];
   delete paperTrading.marketNotices;
   const marketPhone=await publishQualifiedMarketEntries(marketNotices,{primaryRows:entryPrimaryRows,publish:publishNtfy});
   const ms=paperTrading.marketEntryStudy;
   console.info('WEEX_RADAR_MARKET_ENTRY '+JSON.stringify({setups:marketSetups.length,byClass:marketSetups.map(x=>x.group),
    pending:ms?.pending??null,completed:ms?.completed??null,qualifiedSlots:Object.entries(ms?.slots??{}).filter(([,v])=>v.qualified).map(([k,v])=>({slot:k,variant:v.selectedVariant})),phone:marketPhone}));
   console.info('WEEX_RADAR_PAPER_CYCLE '+JSON.stringify(paperTrading));
  }catch(e){
   console.warn('WEEX_RADAR_PAPER_FAILED '+String(e?.message||e).slice(0,100));
   paperTrading={mode:'PAPER_ONLY',enabled:false,ordersSent:0,
    error:'PAPER_CYCLE_FAILED_NO_REAL_ORDERS'};
  }
  return reply(res,source,200,{
   ok:true,deliveryMode:'ntfy-only',signals:signals.length,
   delivered:ntfy.delivered,failed:ntfy.failed,duplicates:ntfy.duplicates,
   early,ntfy,forecastFollowup,independentForecast,directionalDiagnostics,
   notificationPolicy:PHONE_POLICY.mode,
   freeScreenshotResearch,paperTrading,
   telegram:{enabled:false},chrome:{enabled:false}
  },healthMarkets);
 }catch(e){
  // Even if the 5m scanner fails, finish independent 1m ntfy work.
  releasePriority([]);
  await earlyPromise;
  console.error('Push check failed:',e.message);
  return reply(res,source,503,{error:'Scan or notification delivery unavailable'},healthMarkets);
 }
}
