// №110: read-only magnitude audit ACROSS existing follower, early,
// published forecast and confirmed-entry direction archives.
// Scored from existing FROZEN publication/reference and strictly LATER
// closed 1m prices already in the encrypted journal. No new data collection,
// alerts, filtering, orders, thresholds for #108 or FOLLOW.
const MIN=60_000;
const STRONG=50, VERY_STRONG=100; // signed bps: 0.5% and 1.0%
const COST_PROXY=22; // 8+8 bps taker fees + 3+3 bps slippage, round trip
const SOURCES=Object.freeze([
 {key:'followerCandidates',stamp:'frozenAt',field:'horizons',
  measure:'signedBps',sides:['LONG','SHORT'],horizons:[5,10,15]},
 {key:'earlyVsAlignedResearch',stamp:'frozenAt',field:'horizons',
  measure:'signedBps',sides:['LONG_BIAS','SHORT_BIAS'],horizons:[5,10,15]},
 {key:'publishedForecastAlerts',stamp:'sentAt',field:'windows',
  measure:'moveBps',sides:['LONG','SHORT'],horizons:[5,10,15,30]},
 {key:'confirmed108Alerts',stamp:'sentAt',field:'windows',
  measure:'moveBps',sides:['LONG','SHORT'],horizons:[5,10,15,30]}
]);
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const clock=n=>Number.isSafeInteger(n)&&n>0;
const round=n=>Math.round(n*10)/10;
const dayFmt=new Intl.DateTimeFormat('en-CA',{
 timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'
});
const day=t=>{
 const p=Object.fromEntries(dayFmt.formatToParts(new Date(t)).map(x=>[x.type,x.value]));
 return p.year+'-'+p.month+'-'+p.day;
};
const pct=(a,b)=>b?round(a*100/b):null;

export const V110_SYSTEM_STRONG_MOVE_POLICY=Object.freeze({
 version:'v110-system-strong-move-closed-forward-v2-symbol-panels',
 evaluatedSystems:SOURCES.map(x=>x.key),
 horizonMinutes:[5,10,15,30],
 horizonAvailability:Object.fromEntries(SOURCES.map(x=>[x.key,x.horizons])),
 strongSignedCloseMoveBps:STRONG,
 veryStrongSignedCloseMoveBps:VERY_STRONG,
 minimumObservedForPercent:30,minimumDistinctBerlinDays:5,
 priceBasis:'FROZEN_REFERENCE_TO_FUTURE_CLOSED_1M_CANDLE_CLOSE',
 costProxyRoundTripBps:COST_PROXY,
 costProxyComponents:{feeBpsEachSide:8,slippageBpsEachSide:3,
  observedSpreadIncluded:false,fundingIncluded:false},
 actualIntrabarPeakKnown:false,actualExecutionFillKnown:false,
 alreadySentAlertsOnlyForPublishedGroups:true,
 followerCandidatesNotNecessarilySent:true,
 earlyResearchSampledMarketsPer20m:4,
 marketGroupsNotDirectlyComparable:true,
 noAdditionalMarketRequests:true,noAdditionalStorage:true,
 noNewCron:true,noNewAlerts:true,noTradeGateChanges:true,
 noOrders:true,automaticPromotion:false,
 independentPredictiveEdgeProven:false
});
function normalize(rows,src,now){
 if(!Array.isArray(rows)||rows.length>10000)return {rows:[],invalidInput:true};
 const seen=new Set(),clean=[];
 for(const r of rows){
  if(!r||typeof r.id!=='string'||r.id.length<10||
   seen.has(r.id)||!src.sides.includes(r.direction)||
   !clock(r[src.stamp])||r[src.stamp]>now||
   typeof r.symbol!=='string'||!/^[A-Z0-9]{2,24}$/.test(r.symbol)||
   !r[src.field]||typeof r[src.field]!=='object')continue;
  seen.add(r.id);clean.push(r);
 }
 return {rows:clean,invalidInput:false};
}
function panel(rows,src,now){
 const horizons={};
 for(const h of src.horizons){
  // Wait two additional closed minutes before calling a horizon mature.
  const mature=rows.filter(r=>r[src.stamp]+(h+2)*MIN<=now);
  const observed=mature.filter(r=>{
   const w=r[src.field][h];
   return w?.status==='OBSERVED'&&finite(w[src.measure])&&
    Math.abs(w[src.measure])<=10000;
  });
  const noData=mature.filter(r=>r[src.field][h]?.status==='NO_DATA').length;
  const pending=mature.filter(r=>r[src.field][h]?.status==='PENDING').length;
  const unknown=mature.length-observed.length-noData-pending;
  const signed=observed.map(r=>r[src.field][h][src.measure]);
  const n=observed.length;
  const days=new Set(observed.map(r=>day(r[src.stamp]))).size;
  const strong=signed.filter(b=>b>=STRONG).length;
  const veryStrong=signed.filter(b=>b>=VERY_STRONG).length;
  const aboveCost=signed.filter(b=>b>COST_PROXY).length;
  const weakPositive=signed.filter(b=>b>0&&b<STRONG).length;
  const adverse=signed.filter(b=>b<0).length;
  const severeAdverse=signed.filter(b=>b<=-STRONG).length;
  const enough=n>=30&&days>=5;
  const mean=n?signed.reduce((sum,b)=>sum+b,0)/n:null;
  horizons[h]={matured:mature.length,observed:n,
   missingOrPending:mature.length-n,noData,pending,unknown,
   distinctBerlinDays:days,
   strongDirectionalClose:strong,veryStrongDirectionalClose:veryStrong,
   aboveCostProxy:aboveCost,
   smallFavorableClose:weakPositive,adverseClose:adverse,
   adverseAtLeast50Bps:severeAdverse,
   strongDirectionalPct:enough?pct(strong,n):null,
   veryStrongDirectionalPct:enough?pct(veryStrong,n):null,
   meanSignedBps:enough?round(mean):null,
   meanAfter22bpsProxy:enough?round(mean-COST_PROXY):null,
   observedCoveragePct:pct(n,mature.length)};
 }
 return {frozenOrSent:rows.length,horizons};
}
function bySymbol(rows,src,now){
 const symbols=[...new Set(rows.map(r=>r.symbol))].sort();
 return Object.fromEntries(symbols.map(symbol=>{
  const market=rows.filter(r=>r.symbol===symbol);
  return [symbol,{
   ...panel(market,src,now),
   byDirection:Object.fromEntries(src.sides.map(side=>[
    side,panel(market.filter(r=>r.direction===side),src,now)
   ]))
  }];
 }));
}
export function summarizeV110SystemStrongMoves({
 followerRows=[],earlyControlRows=[],forecastRows=[],confirmedRows=[]
}={},now=Date.now()){
 const base={mode:'V110_SYSTEM_WIDE_STRONG_MOVE_SHADOW',
  status:'RESEARCH_ONLY',policy:V110_SYSTEM_STRONG_MOVE_POLICY,
  noTrade:true,ordersSent:0,live108Changed:false,
  followerNoticesChanged:false,forecastNoticesChanged:false,
  accuracyValidated:false,profitabilityValidated:false,
  note:'A right-direction tiny move is NOT called strong. A 50bps (0.5%) signed future CLOSE is strong and 100bps (1%) is very strong. Per-symbol and per-direction panels use only each source\'s supported horizons. A 22bps cost proxy subtracts 8+8bps fees and 3+3bps slippage but excludes observed spread, funding, market impact and execution. It does NOT prove onset, intrabar amplitude, executable fill, net profit or prediction skill. Follower and early candidates include unsent hypothetical cases; only forecast and #108 groups represent published messages. Groups have different sampling and must not be pooled as an accuracy estimate.'};
 if(!clock(now))return {...base,status:'INVALID_INPUT'};
 const input={
  followerCandidates:followerRows,
  earlyVsAlignedResearch:earlyControlRows,
  publishedForecastAlerts:forecastRows,
  confirmed108Alerts:confirmedRows
 };
 const bySystem={};let invalid=false;
 for(const src of SOURCES){
  const x=normalize(input[src.key],src,now);
  invalid ||= x.invalidInput;
  bySystem[src.key]={
   ...panel(x.rows,src,now),
   byDirection:Object.fromEntries(src.sides.map(d=>[
    d,panel(x.rows.filter(r=>r.direction===d),src,now)
   ])),
   bySymbol:bySymbol(x.rows,src,now)
  };
 }
 return {...base,status:invalid?'INVALID_INPUT':'RESEARCH_ONLY',
  bySystem,readyForPromotion:false};
}
