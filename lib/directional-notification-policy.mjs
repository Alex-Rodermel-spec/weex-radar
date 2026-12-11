// Read-only gate for OWNER PHONE notifications.
// Forecasts and early 1m observations remain useful in diagnostics but are
// never converted into confirmed trades or notifications by this module.
// A positive *estimated* net R/R is not a calibrated win probability.
import {COST_MIN_NET_RR} from './net-costs.mjs';
import {marketForecastProfile} from './market-forecast-profiles.mjs';
const DIR=['LONG','SHORT'];
// Precision-first 5m phone alert filtering. Conservative engineering bounds,
// NOT proven win-rate gains. The 32-market scan is unchanged and no extra
// exchange requests, orders or alerts are produced.
export const PRECISION_PHONE_POLICY=Object.freeze({
 version:'2026-11-28-adx-di-vwap-volume-v1',
 minVolumeRatio:1.2,minAdx14:23,
 maxExtended5mBpsByGroup:Object.freeze({
  MAJOR_CRYPTO:28,ALT_CRYPTO:40,MEME_CRYPTO:65,
  METALS:25,FX_DERIVED:15,EQUITY_DERIVED:40
 }),
 accuracyGainValidated:false,noAutoTrade:true
});
export const PHONE_POLICY=Object.freeze({
 mode:'CONFIRMED_LONG_SHORT_PRECISION_FIRST',exchange:'WEEX',
 earlyToPhone:false,forecastFollowupsToPhone:false,
 precisionPolicyVersion:PRECISION_PHONE_POLICY.version,
 minModeledNetRR:COST_MIN_NET_RR,
 requires:['CLOSED_5M','FRESH_WEEX_QUOTE','ENTRY_QUALITY',
  'MANUAL_REVIEW','COSTS_PASS_ESTIMATE','VOLUME_CONFIRM',
  'ADX_DI_CONFIRM','ROLLING_VWAP_CONFIRM','NO_EXTENDED_UNCONFIRMED'],
 noAutoTrade:true
});
export function phoneGate(signal,now=Date.now(),expectedExchange='WEEX'){
 if(!signal||!DIR.includes(signal.direction))return 'NOT_DIRECTIONAL';
 if(signal.exchange!==expectedExchange||signal.status!=='ok')return 'EXCHANGE_OR_DATA';
 if(!Number.isSafeInteger(signal.candleCloseTime)||
  signal.candleCloseTime>now||now-signal.candleCloseTime>90000)
  return 'STALE_CANDLE';
 if(!Number.isFinite(signal.expiresAt)||signal.expiresAt<=now+15000)
  return 'EXPIRED';
 if(!Number.isFinite(signal.livePrice)||signal.livePrice<=0)
  return 'NO_FRESH_QUOTE';
 if(signal.entryQuality?.ok!==true)return 'ENTRY_RISK';
 if(signal.advisor?.status!=='REVIEW')return 'NOT_REVIEW_APPROVED';
 if(signal.costReview?.mode!=='SHADOW_COSTS'||
  signal.costReview.status!=='PASS_ESTIMATE'||
  !Number.isFinite(signal.costReview.netRR)||
  signal.costReview.netRR<COST_MIN_NET_RR)
  return 'COST_RISK';
 if(signal.retest?.[signal.direction]?.status==='FAILED')
  return 'FAILED_RETEST';
 // These are CLOSED five-minute features computed at scan time: participation,
 // Wilder ADX trend strength and directional DI, and rolling 20-bar VWAP.
 // Fail closed on missing/contradictory values; never call a paid model.
 const volume=signal.indicators?.volumeRatio;
 if(!Number.isFinite(volume)||volume<PRECISION_PHONE_POLICY.minVolumeRatio)
  return 'WEAK_VOLUME';
 const ind=signal.shadowIndicators;
 if(ind?.available!==true||!Number.isFinite(ind.adx14)||
  !Number.isFinite(ind.plusDI14)||!Number.isFinite(ind.minusDI14)||
  ind.adx14<PRECISION_PHONE_POLICY.minAdx14||
  (signal.direction==='LONG'&&ind.plusDI14<=ind.minusDI14)||
  (signal.direction==='SHORT'&&ind.minusDI14<=ind.plusDI14))
  return 'WEAK_OR_OPPOSING_ADX_DI';
 if(!Number.isFinite(ind.priceVsVwapPct)||
  (signal.direction==='LONG'&&ind.priceVsVwapPct<=0)||
  (signal.direction==='SHORT'&&ind.priceVsVwapPct>=0))
  return 'VWAP_OPPOSING';
 // Already-extended five-minute breakouts are not immediate precision entries
 // without a CURRENT, trend-aligned, closed-candle confirmed retest.
 const group=marketForecastProfile(signal.symbol)?.group;
 const maxMove=PRECISION_PHONE_POLICY.maxExtended5mBpsByGroup[group];
 const move=signal.closedFiveMinuteMoveBps;
 if(!Number.isFinite(maxMove)||!Number.isFinite(move)||move<0)
  return 'MISSING_CHASE_EVIDENCE';
 if(move>maxMove&&!(signal.retest?.[signal.direction]?.status==='CONFIRMED'&&
  signal.retest[signal.direction].trendAligned===true))
  return 'EXTENDED_UNCONFIRMED';
 return 'PHONE_LONG_SHORT';
}
export function filterPhoneCandidates(signals,now=Date.now()){
 const accepted=[],blocked={};
 for(const signal of Array.isArray(signals)?signals:[]){
  const decision=phoneGate(signal,now);
  if(decision==='PHONE_LONG_SHORT')accepted.push(signal);
  else blocked[decision]=(blocked[decision]||0)+1;
 }
 return {accepted,diagnostics:{
  policy:PHONE_POLICY.mode,examined:Array.isArray(signals)?signals.length:0,
  allowed:accepted.length,blocked,notATrade:true
 }};
}
