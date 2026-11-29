// №110 prospective, read-only hypothesis: can a closed 1m candle and volume
// identify a possible 5/15-minute setup BEFORE the next bars exist?
// Never issues signals/orders. Later close movement and actually SENT 5m
// notifications are distinct outcomes; neither is proof of executable profit.
const MIN=60_000,DAY=86_400_000;
const SOURCE='V110_FUTURE_ENTRY_5_15_FROZEN_V1';
const DIRECTIONS=new Set(['LONG_BIAS','SHORT_BIAS']);
const REASONS=new Set(['PASS','INSUFFICIENT_1M_VOLUME','SMALL_OR_EXTENDED_BODY',
 'WEAK_5M_VOLUME','OPPOSING_5M','RSI_EXHAUSTED']);
const good=n=>typeof n==='number'&&Number.isFinite(n);
const round=n=>Math.round(n*100)/100;
const pct=(a,b)=>b?round(a*100/b):null;
const day=t=>new Date(t).toISOString().slice(0,10);
export const V110_FUTURE_ENTRY_POLICY=Object.freeze({
 version:'v110-future-entry-5m-15m-frozen-v1',source:SOURCE,
 horizonsMinutes:[5,15],oneMinuteVolumeRatioMin:1.25,
 fiveMinuteVolumeRatioMin:0.8,bodyBpsMin:3,bodyBpsMax:35,
 rsiLongMin:49,rsiLongMax:72,rsiShortMin:28,rsiShortMax:51,
 // Only a signed CLOSE movement from the frozen reference. Not fills/P&L.
 hypotheticalRoundTripCostBufferBps:22,
 scannedMarketsPer20m:4,cryptoUniverse:16,
 minimumObservedForDescriptiveRate:30,minimumDistinctDays:5,
 researchOnly:true,usesExisting20mJournal:true,
 extraMarketRequests:0,newCron:false,newNtfy:false,
 live108Changes:0,automaticPromotion:false,ordersSent:0
});
export function freezeV110FutureEntrySetup(d,now=Date.now()){
 if(!Number.isSafeInteger(now)||now<=0||d?.available!==true||
  d.exchange!=='WEEX'||!Array.isArray(d.timeframes)||
  d.timeframes.map(x=>x?.intervalMinutes).join(',')!=='1,5,10')return null;
 const [one,five]=d.timeframes;
 if(!DIRECTIONS.has(one.direction)||
  !Number.isSafeInteger(one.closedAt)||one.closedAt>now||
  now-one.closedAt>2*MIN||
  !Number.isSafeInteger(five.closedAt)||five.closedAt>now||
  five.closedAt!==Math.floor((now-1000)/(5*MIN))*5*MIN||
  ![one.relativeVolume,one.lastCandleBodyBps,one.rsi14,
    five.relativeVolume].every(good)||
  one.relativeVolume<0||one.relativeVolume>100||
  five.relativeVolume<0||five.relativeVolume>100||
  Math.abs(one.lastCandleBodyBps)>5000||
  one.rsi14<0||one.rsi14>100)return null;
 const sign=one.direction==='LONG_BIAS'?1:-1;
 const body=sign*one.lastCandleBodyBps;
 let reason='PASS';
 if(one.relativeVolume<V110_FUTURE_ENTRY_POLICY.oneMinuteVolumeRatioMin)
  reason='INSUFFICIENT_1M_VOLUME';
 else if(body<V110_FUTURE_ENTRY_POLICY.bodyBpsMin||
  body>V110_FUTURE_ENTRY_POLICY.bodyBpsMax)
  reason='SMALL_OR_EXTENDED_BODY';
 else if(five.relativeVolume<V110_FUTURE_ENTRY_POLICY.fiveMinuteVolumeRatioMin)
  reason='WEAK_5M_VOLUME';
 else if(five.direction!=='NEUTRAL'&&five.direction!==one.direction)
  reason='OPPOSING_5M';
 else if(one.direction==='LONG_BIAS'&&
   (one.rsi14<V110_FUTURE_ENTRY_POLICY.rsiLongMin||
    one.rsi14>V110_FUTURE_ENTRY_POLICY.rsiLongMax)||
  one.direction==='SHORT_BIAS'&&
   (one.rsi14<V110_FUTURE_ENTRY_POLICY.rsiShortMin||
    one.rsi14>V110_FUTURE_ENTRY_POLICY.rsiShortMax))
  reason='RSI_EXHAUSTED';
 return {source:SOURCE,frozenAt:now,direction:one.direction,
  status:reason==='PASS'?'POSSIBLE_IN_5_OR_15':'CONTROL_NOT_READY',
  reason,evidence:{
   oneMinuteVolumeRatio:round(one.relativeVolume),
   fiveMinuteVolumeRatio:round(five.relativeVolume),
   oneMinuteBodySignedBps:round(body),oneMinuteRsi14:round(one.rsi14)
  }};
}
export function normalizeV110FutureEntrySetup(value,row,now=Date.now()){
 if(value===null)return null;
 if(!value||value.source!==SOURCE||!DIRECTIONS.has(value.direction)||
  value.direction!==row.direction||value.frozenAt!==row.frozenAt||
  !Number.isSafeInteger(value.frozenAt)||value.frozenAt>now||
  !REASONS.has(value.reason)||
  value.status!==(value.reason==='PASS'?'POSSIBLE_IN_5_OR_15':'CONTROL_NOT_READY')||
  !value.evidence||![
   value.evidence.oneMinuteVolumeRatio,value.evidence.fiveMinuteVolumeRatio,
   value.evidence.oneMinuteBodySignedBps,value.evidence.oneMinuteRsi14
  ].every(good))return undefined;
 const e=value.evidence;
 if(e.oneMinuteVolumeRatio<0||e.oneMinuteVolumeRatio>100||
  e.fiveMinuteVolumeRatio<0||e.fiveMinuteVolumeRatio>100||
  Math.abs(e.oneMinuteBodySignedBps)>5000||
  e.oneMinuteRsi14<0||e.oneMinuteRsi14>100)return undefined;
 return {source:SOURCE,frozenAt:value.frozenAt,direction:value.direction,
  status:value.status,reason:value.reason,
  evidence:{oneMinuteVolumeRatio:round(e.oneMinuteVolumeRatio),
   fiveMinuteVolumeRatio:round(e.fiveMinuteVolumeRatio),
   oneMinuteBodySignedBps:round(e.oneMinuteBodySignedBps),
   oneMinuteRsi14:round(e.oneMinuteRsi14)}};
}
export function summarizeV110FutureEntryStudy(rows,confirmedRows=[],now=Date.now()){
 const base={mode:'V110_FUTURE_ENTRY_5M_15M_SHADOW',
  policy:V110_FUTURE_ENTRY_POLICY,status:'COLLECTING',
  recommendation:'RESEARCH_ONLY_DO_NOT_PROMOTE',accuracyValidated:false,
  profitValidated:false,live108Changes:0,ordersSent:0,phoneAlerts:0,
  note:'Fixed volume/body/RSI criteria frozen BEFORE future closes. Signed 5/15m close movement >=22bps is only a hypothetical cost-buffer proxy, not an actual entry, net P&L, or proof that a 5m scanner signal occurred. Matches count only confirmed notifications actually SENT, not all scanner candidates. Unsent events and missing data are not invented wins or failures.'};
 if(!Array.isArray(rows)||rows.length>3500||
  !Array.isArray(confirmedRows)||confirmedRows.length>1200||
  !Number.isSafeInteger(now)||now<=0)return {...base,status:'INVALID_INPUT'};
 const clean=[],seen=new Set();
 for(const row of rows){
  if(!row||typeof row.id!=='string'||seen.has(row.id)||
   !DIRECTIONS.has(row.direction)||!Number.isSafeInteger(row.frozenAt)||
   row.frozenAt>now||row.frozenAt<=now-14*DAY||
   !row.horizons||!row.entrySetup)continue;
  const setup=normalizeV110FutureEntrySetup(row.entrySetup,row,now);
  if(!setup)continue;
  seen.add(row.id);clean.push({...row,entrySetup:setup});
 }
 const sent=confirmedRows.filter(r=>
  r&&typeof r.symbol==='string'&&['LONG','SHORT'].includes(r.direction)&&
  Number.isSafeInteger(r.sentAt)&&r.sentAt<=now);
 const byGroup=(group,h)=>{
  const mature=group.filter(r=>r.frozenAt+(h+2)*MIN<=now);
  const observed=mature.filter(r=>r.horizons[h]?.status==='OBSERVED'&&
   good(r.horizons[h].signedBps));
  const days=new Set(observed.map(r=>day(r.frozenAt))).size;
  const favorable=observed.filter(r=>r.horizons[h].signedBps>0).length;
  const costBuffer=observed.filter(r=>r.horizons[h].signedBps>=
   V110_FUTURE_ENTRY_POLICY.hypotheticalRoundTripCostBufferBps).length;
  // Presence of an actual published 5m notification, not a reconstructed
  // historical phoneGate or proof of a profitable fill.
  const hasSent=mature.filter(r=>sent.some(n=>
   n.symbol===r.symbol&&
   n.direction===(r.direction==='LONG_BIAS'?'LONG':'SHORT')&&
   n.sentAt>r.frozenAt&&n.sentAt<=r.frozenAt+h*MIN)).length;
  const enough=observed.length>=V110_FUTURE_ENTRY_POLICY.minimumObservedForDescriptiveRate&&
   days>=V110_FUTURE_ENTRY_POLICY.minimumDistinctDays;
  return {matured:mature.length,observed:observed.length,
   pending:mature.filter(r=>r.horizons[h]?.status==='PENDING').length,
   noData:mature.filter(r=>r.horizons[h]?.status==='NO_DATA').length,
   favorable,withHypotheticalCostBuffer:costBuffer,
   matchingActuallySent5mNotices:hasSent,distinctUtcDays:days,
   favorablePct:enough?pct(favorable,observed.length):null,
   costBufferPct:enough?pct(costBuffer,observed.length):null,
   meanSignedBps:enough?round(observed.reduce((sum,r)=>
    sum+r.horizons[h].signedBps,0)/observed.length):null};
 };
 const groups={
  possible:clean.filter(r=>r.entrySetup.status==='POSSIBLE_IN_5_OR_15'),
  control:clean.filter(r=>r.entrySetup.status==='CONTROL_NOT_READY')
 };
 const panels=Object.fromEntries(Object.entries(groups).map(([name,records])=>[
  name,{total:records.length,
   byDirection:Object.fromEntries(['LONG_BIAS','SHORT_BIAS'].map(dir=>[
    dir,{5:byGroup(records.filter(r=>r.direction===dir),5),
         15:byGroup(records.filter(r=>r.direction===dir),15)}
   ])),
   horizons:{5:byGroup(records,5),15:byGroup(records,15)}
  }
 ]));
 // First failed gate only: overlapping failures are not independently measured.
 // Retain the frozen candidate/control decision, never reclassify using outcomes.
 const rejectionDiagnostics=Object.fromEntries([...REASONS].map(reason=>{
  const records=clean.filter(r=>r.entrySetup.reason===reason);
  const outcomes=Object.fromEntries([5,15].map(h=>{
   const observed=records.filter(r=>r.frozenAt+(h+2)*MIN<=now&&
    r.horizons[h]?.status==='OBSERVED'&&good(r.horizons[h].signedBps));
   const days=new Set(observed.map(r=>day(r.frozenAt))).size;
   const strong=observed.filter(r=>r.horizons[h].signedBps>=50).length;
   const veryStrong=observed.filter(r=>r.horizons[h].signedBps>=100).length;
   const adverse=observed.filter(r=>r.horizons[h].signedBps<=-50).length;
   const enough=observed.length>=30&&days>=5;
   return [h,{observed:observed.length,distinctUtcDays:days,
    strongDirectionalClose:strong,veryStrongDirectionalClose:veryStrong,
    adverseAtLeast50Bps:adverse,
    strongDirectionalPct:enough?pct(strong,observed.length):null}];
  }));
  return [reason,{total:records.length,horizons:outcomes}];
 }));
 const days=new Set(clean.map(r=>day(r.frozenAt))).size;
 return {...base,rejectionDiagnostics,
  rejectionDiagnosticsNote:'First failed frozen gate only. Future close >=50/100bps is descriptive, not a missed executable trade. No threshold changes or promotion.',
  archivedSamples:clean.length,
  candidateCount:groups.possible.length,controlCount:groups.control.length,
  distinctUtcDays:days,panels,
  note:base.note+' Study is sampled four crypto symbols every 20m, NOT a 24/7 all-market phone watcher.'};
}
