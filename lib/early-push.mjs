// Read-only 1m EARLY WATCH; ntfy is the sole live notification channel.
// All 31 radar markets use the existing concurrency=8, read-only freshness scanner.
// No order execution, Telegram polling, Chrome Push or Blob subscription work.
import {lateMoveAudit} from './late-move-audit.mjs';
import {compactEarlyAudit,logMinuteImpulseRows} from './v110-minute-impulse.mjs';
import {scanEarlySymbol} from './early-watch.mjs';
import {_test as marketSafety} from '../api/signals.mjs';
import {ntfySend} from './ntfy-alerts.mjs';
import {forecastNotificationAllowed} from './forecast-notification-universe.mjs';

const watchFresh=(watch,now=Date.now())=>Boolean(
  watch&&watch.level==='EARLY_WATCH'&&['LONG','SHORT'].includes(watch.direction)&&
  watch.exchange==='WEEX'&&Number.isFinite(watch.candleCloseTime)&&
  watch.candleCloseTime<=now&&now-watch.candleCloseTime<=45000&&
  Number.isFinite(watch.expiresAt)&&watch.expiresAt>now+12000);

async function scanEarlyMarkets(symbols=marketSafety.SYMBOLS,scanner=null,metrics=null){
 // Keep a maximum of 8 WEEX markets in flight. As soon as any market finishes,
 // scan another one rather than waiting for the slowest member of a fixed batch.
 // This reduces head-of-line blocking without increasing API concurrency.
 const valid=Array(symbols.length).fill(null),audit=Array(symbols.length).fill(null);
 const oneBySymbol=new Map();
 const read=scanner??(symbol=>scanEarlySymbol(symbol,false,true,one=>oneBySymbol.set(symbol,one)));
 let cursor=0,attempted=0,failedMarkets=0;
 async function worker(){
  while(cursor<symbols.length){
   const i=cursor++,symbol=symbols[i];
   attempted++;
   try{
    const watch=await read(symbol);
    if(watch?.status==='unavailable')failedMarkets++;
    if(metrics)audit[i]=compactEarlyAudit(symbol,watch);
    if(watchFresh(watch)){
     const {impulseAudit:ignoredAudit,...liveWatch}=watch;
     valid[i]={symbol,...liveWatch};
    }
   }catch{
    // Do not mistake an unavailable feed for a quiet market in health reports.
    failedMarkets++;
    if(metrics)audit[i]=compactEarlyAudit(symbol,null);
   }
  }
 }
 await Promise.all(Array.from({length:Math.min(8,symbols.length)},()=>worker()));
 if(metrics&&typeof metrics==='object'){
  metrics.checked=attempted;
  metrics.failedMarkets=failedMarkets;
  metrics.impulseRows=audit.filter(Boolean);
  metrics.oneBySymbol=oneBySymbol;
 }
 return valid.filter(Boolean);
}
// A 1m PRE_BREAK scenario is the ordinary EARLY warning. Only these
// predictive scenarios reach the owner's ntfy topic: raw 1m breakouts remain
// silent, and no forecast can authorize an order. Sender dedupes 10m buckets.
export async function observeEarlyPush({confirmedPriority=Promise.resolve([])}={}){
 const metrics={},detected=await scanEarlyMarkets(undefined,undefined,metrics);
 const forecasts=detected.filter(x=>x.watchType==='PRE_BREAK'&&
  x.forecast?.mode==='PRE_BREAK_SCENARIO');
 // Full market remains visible to №110; the owner-approved 19-market
 // notification focus is applied only AFTER the full 31-market scan.
 const deliverableForecasts=forecasts.filter(x=>forecastNotificationAllowed(x.symbol));
 // Wait only after scanning; confirmed dispatch never waits on EARLY.
 const priority=new Set(await confirmedPriority);
 const coordinated=deliverableForecasts.filter(x=>!priority.has(x.symbol));
 const breakouts=detected.filter(x=>x.watchType!=='PRE_BREAK');
 let ntfy={enabled:Boolean(process.env.NTFY_TOPIC),delivered:0,failed:0,duplicates:0};
 if(coordinated.length){
  try{ntfy=await ntfySend('early',coordinated.slice(0,2))}
  catch(e){
   ntfy.failed=1;
   console.warn('WEEX_RADAR_ORDINARY_FORECAST_FAILED '+
    String(e.message||e).slice(0,70));
  }
 }
 try{
  const detectedSet=new Set(detected.map(x=>x.symbol));
  const forecastSet=new Set(forecasts.map(x=>x.symbol));
  const allowedSet=new Set(deliverableForecasts.map(x=>x.symbol));
  const selected=new Set(coordinated.slice(0,2).map(x=>x.symbol));
  const accepted=new Set(ntfy.acceptedSymbols??[]),internal=new Set(ntfy.internalSymbols??[]);
  logMinuteImpulseRows((metrics.impulseRows??[]).map(r=>({...r,
   lateMoveShadow:lateMoveAudit(r.symbol,metrics.oneBySymbol?.get(r.symbol)),
   delivery:accepted.has(r.symbol)?'PUBLISHED':internal.has(r.symbol)?'INTERNAL_RECORDED':selected.has(r.symbol)?'SUBMITTED_NOT_VERIFIED':
    priority.has(r.symbol)&&allowedSet.has(r.symbol)?'HIGHER_PRIORITY_SYMBOL':
    allowedSet.has(r.symbol)?'CAP':forecastSet.has(r.symbol)?'EXCLUDED_NOTIFICATION_UNIVERSE':
    detectedSet.has(r.symbol)?'BREAKOUT_OBSERVATION_ONLY':r.early==='UNAVAILABLE'?'DATA_UNAVAILABLE':'NO_FRESH_PREBREAK'
  })));
 }catch{/* audit never alters delivery */}
 const report={
  checked:metrics.checked,failedMarkets:metrics.failedMarkets,
  earlySignals:detected.length,forecastScenarios:forecasts.length,
  allowedForecastScenarios:deliverableForecasts.length,
  excludedForecastScenarios:forecasts.length-deliverableForecasts.length,
  earlyBreakouts:breakouts.length,
  prioritySuppressed:deliverableForecasts.length-coordinated.length,
  acceptedSymbols:ntfy.acceptedSymbols??[],internalRecorded:ntfy.internalRecorded??0,
  suppressedNotifications:Math.max(0,detected.length-ntfy.delivered),
  delivered:ntfy.delivered,failed:ntfy.failed,duplicates:ntfy.duplicates,
  mode:'ORDINARY_PRE_BREAK_INTERNAL_ONLY',ntfy
 };
 // Internal context only: never serialize candles into response or runtime logs.
 Object.defineProperty(report,'forecastBars1m',{value:metrics.oneBySymbol,enumerable:false});
 return report;
}
export async function sendEarlyPush(){
 const monitor={};
 const detected=await scanEarlyMarkets(undefined,undefined,monitor);
 const signals=detected.filter(x=>watchFresh(x));
 if(!signals.length)return {
  checked:monitor.checked,failedMarkets:monitor.failedMarkets,
  earlySignals:0,delivered:0,failed:0,duplicates:0,
  ntfy:{enabled:Boolean(process.env.NTFY_TOPIC),delivered:0,failed:0,duplicates:0}
 };
 // ntfy uses its own stable candle sequence IDs to suppress repeat sends.
 // A 1m watch is NOT a 5m confirmation and never opens a trade.
 let ntfy;
 try{ntfy=await ntfySend('early',signals)}
 catch(e){
  console.warn('WEEX_RADAR_NTFY_EARLY_FAILED '+String(e.message||e).slice(0,75));
  ntfy={enabled:false,delivered:0,failed:1,duplicates:0};
 }
 return {
  checked:monitor.checked,failedMarkets:monitor.failedMarkets,
  earlySignals:signals.length,
  delivered:ntfy.delivered,failed:ntfy.failed,duplicates:ntfy.duplicates,ntfy
 };
}
export const _test={watchFresh,scanEarlyMarkets};
