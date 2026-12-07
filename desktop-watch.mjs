// UI-only technical context from the existing 31-market RADAR scan.
// No additional market requests, no live gates, no probability or entry permission.
export function marketWatch(x,now){
 const empty=(label)=>({label,side:null,rank:0,kind:'UNAVAILABLE'});
 if(!x||x.status!=='ok')return empty('NO DATA');
 if(x.exchange!=='WEEX')return empty('РЕЗЕРВ');
 if(!Number.isSafeInteger(now)||!Number.isSafeInteger(x.candleCloseTime)||x.candleCloseTime>now||now-x.candleCloseTime>360000)return empty('УСТАРЕЛ');
 if(['LONG','SHORT'].includes(x.direction)&&Number.isFinite(x.expiresAt)&&x.expiresAt>now)
  return {label:'RADAR? '+x.direction,side:x.direction,rank:0,kind:'RADAR'};
 const a=x.indicators,b=x.shadowIndicators;
 if(!a||!b?.available||!['UP','DOWN'].includes(a.trend15)||!Number.isFinite(a.rsi)||a.rsi<0||a.rsi>100||![b.plusDI14,b.minusDI14,b.priceVsVwapPct].every(Number.isFinite))return empty('NO CONTEXT');
 const votes=[a.trend15==='UP'?1:-1,a.rsi>=55?1:a.rsi<=45?-1:0,Math.sign(b.plusDI14-b.minusDI14),Math.sign(b.priceVsVwapPct)];
 const long=votes.filter(v=>v===1).length,short=votes.filter(v=>v===-1).length;
 if(Math.max(long,short)<3)return {label:'NEUTRAL',side:null,rank:0,kind:'NEUTRAL'};
 const side=long>short?'LONG':'SHORT',rank=Math.max(long,short);
 return {label:side+' WATCH',side,rank,kind:'WATCH'};
}
export function rankWatches(entries,now,limit=5){
 const ranked=entries.map(x=>({symbol:x.symbol,...marketWatch(x,now)})).filter(x=>x.kind==='WATCH')
  .sort((a,b)=>b.rank-a.rank);
 if(!Number.isInteger(limit)||limit<=0)return [];
 const boundary=ranked[Math.min(limit,ranked.length)-1]?.rank;
 // Include all ties at the cutoff. No invented predictive priority.
 return ranked.filter(x=>x.rank>=boundary);
}

// Check the full-market snapshot every minute, including current quotes.
// 5m/15m indicator candles remain closed; a new request is not a new candle.
export const SCAN_MIN_GAP_MS=60000;
export function overviewDue(now,lastAttempt){
 return Number.isSafeInteger(now)&&Number.isSafeInteger(lastAttempt)&&lastAttempt>=0&&lastAttempt<=now&&now-lastAttempt>=SCAN_MIN_GAP_MS;
}
export function freshWeexRow(x,now){
 return x?.status==='ok'&&x.exchange==='WEEX'&&Number.isSafeInteger(now)&&Number.isSafeInteger(x.candleCloseTime)&&x.candleCloseTime<=now&&now-x.candleCloseTime<=360000;
}

// Candidate strip mirrors only current RADAR candidates, not technical WATCH votes.
export function radarCandidates(rows,now){return rows.map(x=>({symbol:x.symbol,...marketWatch(x,now)})).filter(x=>x.kind==='RADAR');}
