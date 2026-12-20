// V110 observational cost-hurdle benchmark for actually PUBLISHED forecasts.
// Uses archived, fully closed future candles ONLY after publication.
// Zero spread, no funding/market impact/latency, and NO fill: this is an
// optimistic scenario, NOT strategy P&L or a tradable backtest.
// No ntfy, API keys, market requests, orders, or changes to #108.
import {DEFAULT_TAKER_FEE_BPS,DEFAULT_SLIPPAGE_BPS} from './net-costs.mjs';

const MIN=60_000,DAY=24*60*MIN;
const HORIZONS=Object.freeze([5,15]);
const FEE=DEFAULT_TAKER_FEE_BPS,SLIP=DEFAULT_SLIPPAGE_BPS;
export const FORECAST_COST_HURDLE=Object.freeze({
 feeBpsEachSide:FEE,slippageBpsEachSide:SLIP,
 modeledRoundTripBps:2*(FEE+SLIP),
 spreadBpsIncluded:0,fundingIncluded:false,marketImpactIncluded:false,
 referencePriceIsExecutable:false
});
const rnd=n=>Math.round(n*100)/100;
const pct=(n,d)=>d>=20?rnd(100*n/d):null;
const validRow=(r,now)=>r&&/^[a-f0-9]{32}$/.test(r.id||'')&&
 /^[A-Z0-9]{2,24}$/.test(r.symbol||'')&&
 ['LONG','SHORT'].includes(r.direction)&&
 Number.isSafeInteger(r.sentAt)&&r.sentAt>0&&r.sentAt<=now&&
 r.sentAt>now-30*DAY&&r.windows&&typeof r.windows==='object';
function section(rows,now){
 const horizons={};
 for(const h of HORIZONS){
  const matured=rows.filter(r=>r.sentAt+(h+5)*MIN<=now);
  let observed=0,noData=0,pending=0,invalid=0,above=0,grossSum=0,netSum=0;
  for(const r of matured){
   const w=r.windows[h];
   if(w?.status==='NO_DATA'){noData++;continue}
   if(w?.status==='PENDING'){pending++;continue}
   if(w?.status!=='OBSERVED'||typeof w.moveBps!=='number'||
    !Number.isFinite(w.moveBps)||Math.abs(w.moveBps)>10000){invalid++;continue}
   observed++;
   grossSum+=w.moveBps;
   netSum+=w.moveBps-FORECAST_COST_HURDLE.modeledRoundTripBps;
   if(w.moveBps>FORECAST_COST_HURDLE.modeledRoundTripBps)above++;
  }
  horizons[h]={
   matured:matured.length,immature:rows.length-matured.length,
   observed,noData,pending,invalid,
   coveragePct:matured.length?rnd(100*observed/matured.length):null,
   referenceCostHurdleBps:FORECAST_COST_HURDLE.modeledRoundTripBps,
   aboveHurdleCloseCount:above,
   aboveHurdleClosePct: pct(above,observed),
   meanSignedCloseMoveBps:observed>=20?rnd(grossSum/observed):null,
   meanZeroSpreadBenchmarkBps:observed>=20?rnd(netSum/observed):null
  };
 }
 return {
  publishedAlerts:rows.length,
  distinctUtcDays:new Set(rows.map(r=>new Date(r.sentAt).toISOString().slice(0,10))).size,
  distinctSymbols:new Set(rows.map(r=>r.symbol)).size,horizons
 };
}
export function evaluateV110ForecastCostHurdle(rows,now=Date.now()){
 const base={
  mode:'V110_FORECAST_ZERO_SPREAD_COST_HURDLE',
  status:'OBSERVATIONAL_ONLY',source:'ENCRYPTED_PUBLISHED_FORECAST_ARCHIVE',
  reference:FORECAST_COST_HURDLE,horizonsMinutes:HORIZONS,
  maturityGraceMinutes:5,descriptiveMinimumObserved:20,
  noOrders:true,automaticTrading:false,live108Changed:false,
  notRealizedPnl:true,noIndependentProfitabilityProof:true,
  warning:'Forecast printed candle price is NOT an executable entry. This subtracts a hypothetical 22 bps fee/slippage round trip from subsequent signed CLOSE movement, assuming ZERO spread and fills at that reference. It omits actual spread, funding, market impact, latency, liquidation, stops, order fill probabilities, and correlated crypto exposures. Even a positive result is NOT a viable trading strategy or a validated advantage.'
 };
 if(!Array.isArray(rows)||rows.length>5000||
  !Number.isSafeInteger(now)||now<=0)return {...base,status:'INVALID_INPUT'};
 const unique=new Map();let invalid=0,duplicate=0;
 for(const r of rows){
  if(!validRow(r,now)){invalid++;continue}
  if(unique.has(r.id)){duplicate++;continue}
  unique.set(r.id,r);
 }
 const sorted=[...unique.values()].sort((a,b)=>a.sentAt-b.sentAt||a.id.localeCompare(b.id));
 const last=new Map(),spaced=[];
 for(const r of sorted){
  if(!last.has(r.symbol)||r.sentAt-last.get(r.symbol)>=30*MIN)
   spaced.push(r);
  last.set(r.symbol,r.sentAt);
 }
 return {...base,inputRows:rows.length,validUnique:sorted.length,
  invalidRows:invalid,duplicateIds:duplicate,
  all:section(sorted,now),
  byDirection:Object.fromEntries(['LONG','SHORT'].map(dir=>
   [dir,section(sorted.filter(r=>r.direction===dir),now)])),
  byStrength:Object.fromEntries(['STRONG','STANDARD','CAUTION'].map(s=>
   [s,section(sorted.filter(r=>r.strength===s),now)])),
  sameSymbolSpaced30m:section(spaced,now),
  independentValidation:false,
  interpretation:'A signed candle close exceeding this optimistic estimated fee/slippage hurdle is not a filled winning trade. This audit cannot select an algorithm, enter a trade, or estimate true expectancy.'};
}

// #408: all active markets and both directions, on the same protected journal.
// A captured entry spread is only a same-spread round-trip proxy. Missing
// actual account fees, exits, liquidation or funding must remain UNKNOWN.
export function instrumentEconomics408(forecastRows,followerRows,now,symbols,cryptoSymbols){
 const flags={notTrade:true,ordersSent:0,actualNetAfterAllCosts:null,fundingVerified:false,actualFills:false,automaticPromotion:false};
 if(!Array.isArray(forecastRows)||forecastRows.length>5000||!Array.isArray(followerRows)||followerRows.length>2000||!Number.isSafeInteger(now)||!Array.isArray(symbols)||symbols.length!==30||new Set(symbols).size!==30||!Array.isArray(cryptoSymbols)||cryptoSymbols.length!==16)return {...flags,state:'UNAVAILABLE'};
 const f=new Map(),l=new Map();
 for(const r of forecastRows)if(validRow(r,now)&&symbols.includes(r.symbol)&&!f.has(r.id))f.set(r.id,r);
 // The caller supplies existing normalized prospective follower rows; no
 // reconstructed feature from a later candle or public alert is imported.
 for(const r of followerRows)if(r&&cryptoSymbols.includes(r.symbol)&&['LONG','SHORT'].includes(r.direction)&&Number.isSafeInteger(r.frozenAt)&&r.frozenAt<=now&&/^[a-f0-9]{24}$/.test(r.id??'')&&!l.has(r.id))l.set(r.id,r);
 const spread=r=>{const d=r.depthShadow;return d?.v===1&&Number.isSafeInteger(d.t)&&d.t<=r.sentAt&&r.sentAt-d.t<=120000&&Number.isFinite(d.s)&&d.s>=0&&d.s<=100?d.s:null;};
 const summarize=(rows,kind,h)=>{let n=0,correct=0,flat=0,gross=0,erased=0,net=0,spreadN=0,spreadNet=0,missing=0,mature=0;
  for(const r of rows){const t=kind==='FORECAST'?r.sentAt:r.frozenAt;if(t+(h+(kind==='FORECAST'?5:2))*MIN>now)continue;mature++;
   const w=kind==='FORECAST'?r.windows?.[h]:r.horizons?.[h],v=kind==='FORECAST'?w?.moveBps:w?.signedBps;
   if(w?.status!=='OBSERVED'||!Number.isFinite(v)||Math.abs(v)>10000){missing++;continue;}
   n++;correct+=Number(v>0);flat+=Number(v===0);gross+=v;net+=v-FORECAST_COST_HURDLE.modeledRoundTripBps;erased+=Number(v>0&&v<=FORECAST_COST_HURDLE.modeledRoundTripBps);
   const s=kind==='FORECAST'?spread(r):null;if(s!==null){spreadN++;spreadNet+=v-FORECAST_COST_HURDLE.modeledRoundTripBps-s;}
  }
  return {candidates:rows.length,matured:mature,observed:n,missing,correct,flat,directionAccuracyPct:n?rnd(100*correct/n):null,meanGrossBps:n?rnd(gross/n):null,meanOptimisticNetBps:n?rnd(net/n):null,optimisticNetPer100USD:n?rnd(net/100):null,correctButNotProfitable:erased,entrySpreadObserved:spreadN,meanSameSpreadProxyNetBps:spreadN?rnd(spreadNet/spreadN):null,sampleOk:n>=20};};
 const report=(rows,kind)=>{const hs=kind==='FORECAST'?[5,15]:[5,10,15];return Object.fromEntries(hs.map(h=>[h,{all:summarize(rows,kind,h),LONG:summarize(rows.filter(r=>r.direction==='LONG'),kind,h),SHORT:summarize(rows.filter(r=>r.direction==='SHORT'),kind,h)}]));};
 const fs=[...f.values()],ls=[...l.values()];
 return {...flags,state:'OBSERVATIONAL_ONLY',reference:FORECAST_COST_HURDLE,forecastWindowDays:30,followerWindowDays:14,markets:symbols.length,forecast:report(fs,'FORECAST'),follower:report(ls,'FOLLOWER'),bySymbol:symbols.map(symbol=>({symbol,FORECAST:report(fs.filter(r=>r.symbol===symbol),'FORECAST'),FOLLOWER:cryptoSymbols.includes(symbol)?report(ls.filter(r=>r.symbol===symbol),'FOLLOWER'):null})),notes:'All values are signed reference CLOSE benchmarks, not executed positions. Per $100 assumes one fixed $100 notional per observation, not equity or cumulative portfolio PnL. Optimistic costs include model fee and slippage only; matched entry spread proxy does not observe exit spread. Funding/account fees unknown. Sample flags descriptive, not qualification.'};
}
