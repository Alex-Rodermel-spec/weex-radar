// Read-only audit of ACTUALLY SENT independent ntfy 1m/5m/10m forecasts.
// Uses the existing private forecast topic and closed WEEX 1m candles; never
// changes phone notifications, scanning, trading, secrets or cron cadence.
// Individual observations are persisted only in the existing encrypted journal.
import {captureTimingGrid,normalizeTimingGrid} from './v110-entry-timing-grid.mjs';
import {replayForecastPullback,normalizeForecastPullback,forecastPullbackStudy} from './forecast-pullback-confirmation.mjs';
import {captureStrongClosePath,normalizeStrongClosePath,mergeStrongClosePath} from './v110-strong-close-path.mjs';
import {forecastTopic} from './forecast-ntfy.mjs';
import {readV110DepthClick,validateV110Depth} from './v110-depth-capture.mjs';
import {marketForecastProfile} from './market-forecast-profiles.mjs';
import {forecastHypothesisAudit} from './forecast-hypotheses.mjs';
import {forecastQualityShadowAudit} from './forecast-quality-gate.mjs';
import {forecastHourlyStudy} from './forecast-hourly-study.mjs';
import {forecastTimingAudit} from './forecast-timing-audit.mjs';
import {forecastLeadWindowAudit} from './forecast-lead-window-audit.mjs';
import {strongTimingShadowAudit} from './forecast-strong-timing-shadow.mjs';
import {_test as radar} from '../api/signals.mjs';

export const FORECAST_HORIZONS=Object.freeze([1,5,10,15,20,30]);
export const FIVE_MINUTE_CLOSES=Object.freeze([1,2,3]);
export const MAX_FORECAST_ROWS=5000; // >=14 days at max 2 forecasts per 10-minute bucket
const MIN=60000,FIVE=5*MIN,DAY=86400000;
// The *observable* release window begins after confirmed production readiness.
// Individual archived ntfy notices do NOT carry a build SHA: timestamp cohorts
// are proxies, not proof of which version evaluated a candidate.
const SAFEGUARD_PRODUCTION_AFTER=Date.UTC(2026,10,12,14,35,0);
const FORECAST_MARKET_GROUPS=Object.freeze([
 'MAJOR_CRYPTO','ALT_CRYPTO','MEME_CRYPTO','METALS','FX_DERIVED','EQUITY_DERIVED'
]);
// Recover forecasts after a paused archive job; unavailable old candles remain NO_DATA.
const BACKFILL_LOOKBACK=12*60*MIN;
const MAX_HISTORY_BYTES=250000;
const ROUND=(n,dec=2)=>Number(n.toFixed(dec));
const validNumber=n=>typeof n==='number'&&Number.isFinite(n);
const price=n=>validNumber(n)&&n>0;
const STRENGTH=new Set(['STRONG','STANDARD','CAUTION']);
const STATUS=new Set(['OBSERVED','PENDING','NO_DATA']);
const V2_TIMING=new Set(['LATE','CLEAR','UNKNOWN']);
const V5_DIRECTIONS=new Set(['LONG','SHORT','MIXED']);
// Publication-time V5 receipt; NEVER infer it from historical price or
// recompute using current market candles after the alert.
const V5_LINE=/^📊 1М \/ 5М \/ 10М — направление совпало \(10М построен из 5М\)\. · 🧪 V5: (LONG|SHORT|MIXED)$/mu;
// Calendar date in Europe/Berlin, including daylight-saving changes.
// Never label a rolling 24-hour window as "today".
const berlinCalendar=new Intl.DateTimeFormat('en-GB',{
 timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'
});
export function berlinDayKey(timestamp){
 if(!Number.isSafeInteger(timestamp)||timestamp<0)return null;
 const parts=Object.fromEntries(berlinCalendar.formatToParts(new Date(timestamp))
  .filter(x=>['day','month','year'].includes(x.type)).map(x=>[x.type,x.value]));
 return parts.year+'-'+parts.month+'-'+parts.day;
}
const V2_LINE=/^🧪 V2: (возможное опоздание — не догоняй цену|явных признаков опоздания не найдено \(не гарантия\)|недостаточно данных для оценки опоздания)$/mu;
const V2_VALUES={'возможное опоздание — не догоняй цену':'LATE',
 'явных признаков опоздания не найдено (не гарантия)':'CLEAR',
 'недостаточно данных для оценки опоздания':'UNKNOWN'};
// Accept legacy plain/round titles PLUS color-square arrow titles.
// Reject mismatched arrows or sides to preserve past journal observations.
const TITLE=/^🔮 (🟣 СИЛЬНЫЙ ПРОГНОЗ|🔵 ОБЫЧНЫЙ ПРОГНОЗ|🟡 ПОВЫШЕННЫЙ РИСК) · ([A-Z0-9]{2,24}) (?:(?:🟢 |🟩 ⬆️ )?(LONG)|(?:🔴 |🟥 ⬇️ )?(SHORT))$/u;
// New minimal binary owner notices; old colorful archives stay supported.
const BINARY_TITLE=/^(?:🔴 НЕ ВХОДИ|🔮 ПРОГНОЗ) · ([A-Z0-9]{2,24}) (?:(?:🟩 ⬆️ )(LONG)|(?:🟥 ⬇️ )(SHORT))$/u;
const BINARY_STRENGTH=/^🧪 Сила: (STRONG|STANDARD|CAUTION)$/mu;
const REF=/^Цена 1М:\s*(\d+(?:\.\d+)?)\s+USDT\b/mu;
const LABEL={'🟣 СИЛЬНЫЙ ПРОГНОЗ':'STRONG','🔵 ОБЫЧНЫЙ ПРОГНОЗ':'STANDARD','🟡 ПОВЫШЕННЫЙ РИСК':'CAUTION'};

// Public ntfy timestamps are SECOND-resolution; the reference is the rounded
// 1m candle close printed in the alert, NOT a confirmed executable market quote.
export function parsePublishedForecast(row,topic,now=Date.now(),env=process.env){
 if(row?.event!=='message'||row.topic!==topic||
  !/^[a-f0-9]{32}$/.test(row.sequence_id||'')||
  !Number.isSafeInteger(row.time)||typeof row.title!=='string'||
  typeof row.message!=='string'||row.message.length>3000)return null;
 const t=row.title.match(TITLE),binary=row.title.match(BINARY_TITLE);
 const ref=row.message.match(REF),binaryStrength=row.message.match(BINARY_STRENGTH);
 const line=row.message.match(V2_LINE),v5Receipt=row.message.match(V5_LINE);
 const sentAt=row.time*1000,reference=ref?Number(ref[1]):null;
 const symbol=t?t[2]:binary?.[1];
 const strength=t?LABEL[t[1]]:binaryStrength?.[1];
 if((!t&&!binary)||(binary&&!binaryStrength)||!STRENGTH.has(strength)||
  !price(reference)||sentAt>now+5000||
  sentAt<now-BACKFILL_LOOKBACK||!radar.FORECAST_SYMBOLS.includes(symbol))return null;
 return {id:row.sequence_id,symbol,
  direction:t?(t[3]||t[4]):(binary[2]||binary[3]),
  strength,reference,sentAt,
  v5Direction:v5Receipt?v5Receipt[1]:null,
  depthShadow:readV110DepthClick(row.click,{id:row.sequence_id,sentAt,env}),
  v2Timing:strength==='CAUTION'?null:(line?V2_VALUES[line[1]]:null)};
}
function validCandle(row,now,maxAge=125*MIN){
 if(!Array.isArray(row)||row.length<6)return null;
 const [time,open,high,low,close,volume]=row.slice(0,6).map(Number);
 if(!Number.isSafeInteger(time)||time%MIN!==0||
  time+MIN>now-1000||time<now-maxAge||
  ![open,high,low,close,volume].every(validNumber)||
  !price(open)||!price(close)||!price(low)||high<Math.max(open,low,close)||
  low>Math.min(open,close)||volume<0)return null;
 return {time,closeTime:time+MIN,close};
}
export function normalizeForecastMinutes(raw,now=Date.now(),maxAge=125*MIN){
 if(!Array.isArray(raw)||raw.length>500)return [];
 const map=new Map();
 for(const x of raw){
  const c=validCandle(x,now,maxAge);
  if(c)map.set(c.time,c);
 }
 return [...map.values()].sort((a,b)=>a.time-b.time);
}
function empty(status='PENDING'){return {status,moveBps:null}}
// Measure how far the market had ALREADY moved in the forecast direction
// over 1/3/5/15/30/60 minutes preceding the ntfy publication. All candles must
// be fully closed BEFORE the message and chronological with no missing bar.
function priorMomentum(forecast,map,minutes){
 const boundary=Math.floor(forecast.sentAt/MIN)*MIN,side=forecast.direction==='LONG'?1:-1;
 let previous=null,latest=null;
 for(let i=minutes;i>=0;i--){
  const c=map.get(boundary-(i+1)*MIN);
  if(!c||!price(c.close))return null;
  if(previous!==null&&c.time!==previous+MIN)return null;
  if(i===minutes)previous=c.time;
  else previous=c.time;
  if(i===minutes)latest=c.close;
  if(i===0&&Math.abs(c.close-forecast.reference)/forecast.reference>0.005)return null;
 }
 return ROUND(side*(forecast.reference-latest)/latest*10000);
}
// The FIRST fully subsequent 1m candle starts at the minute boundary strictly
// after publication. Horizon 10 is its tenth completed bar, rather than a
// look-ahead into the still-forming 16:10 candle.
export function evaluatePublishedForecast(forecast,candles,now=Date.now()){
 const start=Math.ceil((forecast.sentAt+1)/MIN)*MIN;
 const side=forecast.direction==='LONG'?1:-1;
 const map=new Map((candles||[]).map(c=>[c.time,c]));
 const windows={},onsetThresholdBps=10;
 let firstFavorable10bpsMinute=null,firstAdverse10bpsMinute=null;
 let contiguous=true;
 const changes=[];
 for(let minute=1;minute<=30;minute++){
  const closeTime=start+minute*MIN;
  const candle=map.get(start+(minute-1)*MIN);
  if(closeTime>now-1000){
   changes.push(null);
   continue;
  }
  if(!candle||!price(candle.close)){contiguous=false;changes.push(null);continue}
  if(!contiguous){changes.push(null);continue}
  const bps=side*(candle.close-forecast.reference)/forecast.reference*10000;
  changes.push(ROUND(bps));
  if(firstFavorable10bpsMinute===null&&bps>=onsetThresholdBps)
   firstFavorable10bpsMinute=minute;
  if(firstAdverse10bpsMinute===null&&bps<=-onsetThresholdBps)
   firstAdverse10bpsMinute=minute;
 }
 for(const horizon of FORECAST_HORIZONS){
  const due=start+horizon*MIN;
  windows[horizon]=due>now-1000?empty():
   changes[horizon-1]===null?empty('NO_DATA'):
   {status:'OBSERVED',moveBps:changes[horizon-1]};
 }
 // Check the first three 5-minute chart closing boundaries which are fully
 // AFTER publication. The send-minute candle itself is deliberately excluded.
 const firstFiveClose=Math.ceil((start+MIN)/FIVE)*FIVE;
 const aligned5m={};
 for(const i of FIVE_MINUTE_CLOSES){
  const boundary=firstFiveClose+(i-1)*FIVE;
  const index=Math.round((boundary-start)/MIN)-1;
  aligned5m[i]=boundary>now-1000?empty():
   index<0||changes[index]===null?empty('NO_DATA'):
   {status:'OBSERVED',moveBps:changes[index]};
 }
 return {...forecast,windows,aligned5m,entryTimingGrid:captureTimingGrid(changes),strongClosePath:captureStrongClosePath(changes),
  forecastPullback:replayForecastPullback(changes,forecast.direction),
  // Pre-alert movements are observations, not executable entry prices.
  preMove1mBps:priorMomentum(forecast,map,1),
  preMove3mBps:priorMomentum(forecast,map,3),
  preMove5mBps:priorMomentum(forecast,map,5),
  preMove15mBps:priorMomentum(forecast,map,15),
  preMove30mBps:priorMomentum(forecast,map,30),
  preMove60mBps:priorMomentum(forecast,map,60),
  firstFavorable10bpsMinute,firstAdverse10bpsMinute};
}
const keyOf=x=>x.id;
export function normalizeForecastArchiveRow(row,now=Date.now()){
 if(!row||!/^[a-f0-9]{32}$/.test(row.id||'')||
  !radar.FORECAST_SYMBOLS.includes(row.symbol)||!['LONG','SHORT'].includes(row.direction)||
  !STRENGTH.has(row.strength)||!price(row.reference)||
  !Number.isSafeInteger(row.sentAt)||row.sentAt<=now-90*DAY||
  row.sentAt>now+5000||!row.windows)return null;
 const windows={};
 for(const h of FORECAST_HORIZONS){
  // Older encrypted archives lack a 20m field. Preserve those records
  // without pretending 20m was observed; historical candles can fill it.
  const w=h===20&&row.windows[h]===undefined?empty('NO_DATA'):row.windows[h];
  if(!w||!STATUS.has(w.status)||
    (w.status==='OBSERVED'&&(!validNumber(w.moveBps)||Math.abs(w.moveBps)>1e6)))
   return null;
  windows[h]=w.status==='OBSERVED'?{status:'OBSERVED',moveBps:ROUND(w.moveBps)}:empty(w.status);
 }
 const onset=v=>Number.isInteger(v)&&v>=1&&v<=30?v:null;
 const pre=v=>validNumber(v)&&Math.abs(v)<=1e6?ROUND(v):null;
 const aligned5m={};
 for(const i of FIVE_MINUTE_CLOSES){
  const w=row.aligned5m?.[i]??empty('NO_DATA'); // legacy entries lack aligned closes
  if(!STATUS.has(w.status)||w.status==='OBSERVED'&&
    (!validNumber(w.moveBps)||Math.abs(w.moveBps)>1e6))return null;
  aligned5m[i]=w.status==='OBSERVED'?{status:'OBSERVED',moveBps:ROUND(w.moveBps)}:empty(w.status);
 }
 return {id:row.id,symbol:row.symbol,direction:row.direction,
  strength:row.strength,reference:ROUND(row.reference,10),
  v2Timing:row.strength==='CAUTION'?null:
   V2_TIMING.has(row.v2Timing)?row.v2Timing:null,
  sentAt:row.sentAt,windows,aligned5m,
  ...(normalizeTimingGrid(row.entryTimingGrid)?{entryTimingGrid:normalizeTimingGrid(row.entryTimingGrid)}:{}),
  ...(normalizeStrongClosePath(row.strongClosePath)?{strongClosePath:normalizeStrongClosePath(row.strongClosePath)}:{}),
  ...(normalizeForecastPullback(row.forecastPullback)?{forecastPullback:normalizeForecastPullback(row.forecastPullback)}:{}),
  v5Direction:V5_DIRECTIONS.has(row.v5Direction)?row.v5Direction:null,
  depthShadow:validateV110Depth(row.depthShadow,row.sentAt),
  preMove1mBps:pre(row.preMove1mBps),
  preMove3mBps:pre(row.preMove3mBps),
  preMove5mBps:pre(row.preMove5mBps),
  preMove15mBps:pre(row.preMove15mBps),
  preMove30mBps:pre(row.preMove30mBps),
  preMove60mBps:pre(row.preMove60mBps),
  firstFavorable10bpsMinute:onset(row.firstFavorable10bpsMinute),
  firstAdverse10bpsMinute:onset(row.firstAdverse10bpsMinute)};
}
export function mergeForecastArchive(previous,current,now=Date.now()){
 if(!Array.isArray(previous)||!Array.isArray(current)||
  previous.length>MAX_FORECAST_ROWS||current.length>100)
  throw Error('FORECAST_ARCHIVE_SIZE_LIMIT');
 const map=new Map(),counts={added:0,updated:0,dropped:0};
 for(const entry of previous){
  const row=normalizeForecastArchiveRow(entry,now);
  if(row)map.set(keyOf(row),row);else counts.dropped++;
 }
 for(const item of current){
  const row=normalizeForecastArchiveRow(item,now);
  if(!row)continue;
  const old=map.get(keyOf(row));
  if(!old){map.set(keyOf(row),row);counts.added++;continue}
  // Once an actual closed-candle result is measured, later polling must
  // NEVER erase it with PENDING/NO_DATA as the short WEEX history rotates.
  const windows={...old.windows};let changed=false;
  for(const h of FORECAST_HORIZONS){
   if(old.windows[h].status==='OBSERVED')continue;
   if(row.windows[h].status==='OBSERVED'||
      old.windows[h].status==='PENDING'&&row.windows[h].status==='NO_DATA'){
    if(JSON.stringify(windows[h])!==JSON.stringify(row.windows[h])){
     windows[h]=row.windows[h];changed=true;
    }
   }
  }
  const aligned5m={...old.aligned5m};
  for(const i of FIVE_MINUTE_CLOSES){
   if(old.aligned5m[i].status==='OBSERVED')continue;
   if(row.aligned5m[i].status==='OBSERVED'||
      old.aligned5m[i].status==='PENDING'&&row.aligned5m[i].status==='NO_DATA'){
    if(JSON.stringify(aligned5m[i])!==JSON.stringify(row.aligned5m[i])){
     aligned5m[i]=row.aligned5m[i];changed=true;
    }
   }
  }
  // Keep an authenticated, pre-notice book feature, never a new post-notice one.
  const depthShadow=old.depthShadow??row.depthShadow;
  if(!old.depthShadow&&row.depthShadow)changed=true;
  // Historical candle repair cannot relabel a forecast. Only preserve a
  // genuine V2 line recorded in its original ntfy message.
  const v2Timing=old.v2Timing??row.v2Timing;
  if(v2Timing!==old.v2Timing)changed=true;
  // Only a receipt published with the ORIGINAL notification can label V5.
  // Backfilling prices cannot change a pre-notice V5 decision.
  const v5Direction=old.v5Direction??row.v5Direction;
  if(v5Direction!==old.v5Direction)changed=true;
  const preMove1mBps=old.preMove1mBps??row.preMove1mBps;
  const preMove3mBps=old.preMove3mBps??row.preMove3mBps;
  if(preMove1mBps!==old.preMove1mBps||preMove3mBps!==old.preMove3mBps)changed=true;
  const preMove5mBps=old.preMove5mBps??row.preMove5mBps;
  const preMove15mBps=old.preMove15mBps??row.preMove15mBps;
  const preMove30mBps=old.preMove30mBps??row.preMove30mBps;
  const preMove60mBps=old.preMove60mBps??row.preMove60mBps;
  if(preMove5mBps!==old.preMove5mBps||
     preMove15mBps!==old.preMove15mBps||
     preMove30mBps!==old.preMove30mBps||
     preMove60mBps!==old.preMove60mBps)changed=true;
  const fav=old.firstFavorable10bpsMinute??row.firstFavorable10bpsMinute;
  const adv=old.firstAdverse10bpsMinute??row.firstAdverse10bpsMinute;
  if(fav!==old.firstFavorable10bpsMinute||adv!==old.firstAdverse10bpsMinute)changed=true;
  const strongClosePath=mergeStrongClosePath(old.strongClosePath,row.strongClosePath);
  if(JSON.stringify(strongClosePath)!==JSON.stringify(old.strongClosePath??null))changed=true;
  const entryTimingGrid=old.entryTimingGrid??row.entryTimingGrid;
  if(!old.entryTimingGrid&&entryTimingGrid)changed=true;
  const forecastPullback=old.forecastPullback??row.forecastPullback;
  if(!old.forecastPullback&&forecastPullback)changed=true;
  if(changed){map.set(keyOf(row),{...old,windows,aligned5m,v2Timing,
    ...(entryTimingGrid?{entryTimingGrid}:{}),
    ...(forecastPullback?{forecastPullback}:{}),
    ...(strongClosePath?{strongClosePath}:{}),
    v5Direction,depthShadow,
    preMove1mBps,preMove3mBps,preMove5mBps,preMove15mBps,
    preMove30mBps,preMove60mBps,
   firstFavorable10bpsMinute:fav,firstAdverse10bpsMinute:adv});counts.updated++}
 }
 const sorted=[...map.values()].sort((a,b)=>b.sentAt-a.sentAt);
 const overflow=Math.max(0,sorted.length-MAX_FORECAST_ROWS);
 return {rows:sorted.slice(0,MAX_FORECAST_ROWS),
  changed:Object.values(counts).some(Boolean)||overflow>0,
  ...counts,dropped:counts.dropped+overflow};
}
function stats(rows,h,field='windows'){
 const w=rows.map(r=>r[field]?.[h]??empty('NO_DATA'));
 const observed=w.filter(x=>x.status==='OBSERVED');
 const good=observed.filter(x=>x.moveBps>0).length,
  bad=observed.filter(x=>x.moveBps<0).length;
 return {observed:observed.length,favorable:good,adverse:bad,
  flat:observed.length-good-bad,
  pending:w.filter(x=>x.status==='PENDING').length,
  noData:w.filter(x=>x.status==='NO_DATA').length,
  favorablePct:observed.length?ROUND(100*good/observed.length,1):null,
  meanDirectionBps:observed.length?ROUND(observed.reduce((sum,x)=>sum+x.moveBps,0)/observed.length):null};
}
function beforeStats(rows,field){
 const values=rows.map(r=>r[field]).filter(validNumber);
 return {observed:values.length,
  meanDirectionBps:values.length?ROUND(values.reduce((sum,x)=>sum+x,0)/values.length):null,
  already10bps:values.filter(n=>n>=10).length,
  already30bps:values.filter(n=>n>=30).length,
  already100bps:values.filter(n=>n>=100).length,
  already200bps:values.filter(n=>n>=200).length,
  already10bpsPct:values.length?ROUND(values.filter(n=>n>=10).length/values.length*100,1):null};
}
// Only fully resolved 30m paths belong in the denominator. This measures
// first 0.10% movement AFTER publishing, not proven lead time or fill profit.
function firstMove30mStudy(rows){
 const complete=rows.filter(r=>r.windows?.[30]?.status==='OBSERVED');
 const reached=complete.filter(r=>Number.isSafeInteger(r.firstFavorable10bpsMinute)&&
  r.firstFavorable10bpsMinute>=1&&r.firstFavorable10bpsMinute<=30);
 const times=reached.map(r=>r.firstFavorable10bpsMinute).sort((a,b)=>a-b);
 const median=times.length?times.length%2?times[Math.floor(times.length/2)]:
  (times[times.length/2-1]+times[times.length/2])/2:null;
 const favorableFirst=complete.filter(r=>
  Number.isSafeInteger(r.firstFavorable10bpsMinute)&&
  (!Number.isSafeInteger(r.firstAdverse10bpsMinute)||
   r.firstFavorable10bpsMinute<r.firstAdverse10bpsMinute)).length;
 const adverseFirst=complete.filter(r=>
  Number.isSafeInteger(r.firstAdverse10bpsMinute)&&
  (!Number.isSafeInteger(r.firstFavorable10bpsMinute)||
   r.firstAdverse10bpsMinute<r.firstFavorable10bpsMinute)).length;
 return {complete30m:complete.length,reached10bps:reached.length,
  reachedPct:complete.length?ROUND(100*reached.length/complete.length,1):null,
  noFavorable10bps:complete.length-reached.length,
  in1to5:times.filter(n=>n<=5).length,
  in6to10:times.filter(n=>n>=6&&n<=10).length,
  in11to15:times.filter(n=>n>=11&&n<=15).length,
  in16to20:times.filter(n=>n>=16&&n<=20).length,
  in21to30:times.filter(n=>n>=21&&n<=30).length,
  medianMinutesIfReached:median,
  favorableBeforeAdverse:favorableFirst,
  adverseBeforeFavorable:adverseFirst,
  sameMinuteOrNeither:complete.length-favorableFirst-adverseFirst,
  definition:'First subsequent closed minute at least 0.10% favorable; not proof the move started after notification or a trade entry.'};
}
// One identical denominator and 30m horizon for each predeclared market group.
// Statistical quality varies with volatility: the fixed 0.1% event alone is
// descriptive, not a comparable trade-target across asset categories.
function marketGroupBreakdown(rows){
 return Object.fromEntries(FORECAST_MARKET_GROUPS.map(group=>{
  const members=rows.filter(r=>marketForecastProfile(r.symbol)?.group===group);
  const section={total:members.length,
   symbols:[...new Set(members.map(r=>r.symbol))].sort(),
   at5m:stats(members,5),at15m:stats(members,15),at30m:stats(members,30),
   before5m:beforeStats(members,'preMove5mBps'),
   before30m:beforeStats(members,'preMove30mBps'),
   before60m:beforeStats(members,'preMove60mBps'),
   firstMove30m:firstMove30mStudy(members),
   byStrength:Object.fromEntries(['STRONG','STANDARD','CAUTION'].map(level=>{
    const a=members.filter(r=>r.strength===level);
    return [level,{total:a.length,at5m:stats(a,5),at30m:stats(a,30)}];
   }))};
  return [group,section];
 }));
}
// Independent V5 tags are read ONLY from the original published notification.
// MIXED is an ABSTENTION, not an opposite prediction or a loss. Missing legacy
// tags are NEVER reconstructed from price action after the notification.
export function v5ReceiptAgreement(row){
 if(!V5_DIRECTIONS.has(row?.v5Direction))return 'NOT_RECORDED';
 if(row.v5Direction==='MIXED')return 'MIXED';
 return row.v5Direction===row.direction?'AGREES':'OPPOSES';
}
function v5ReceiptCohorts(rows){
 return Object.fromEntries(['AGREES','MIXED','OPPOSES','NOT_RECORDED'].map(key=>{
  const cohort=rows.filter(r=>v5ReceiptAgreement(r)===key);
  return [key,{total:cohort.length,at5m:stats(cohort,5),
   at15m:stats(cohort,15),
   byV4Direction:Object.fromEntries(['LONG','SHORT'].map(side=>{
    const selected=cohort.filter(r=>r.direction===side);
    return [side,{total:selected.length,at5m:stats(selected,5),
     at15m:stats(selected,15)}];
   }))}];
 }));
}
export function summarizeForecastArchive(rows,now=Date.now()){
 // Local Berlin midnight to now. Forecasts after now are never observed.
 const todayDate=berlinDayKey(now);
 const todays=rows.filter(r=>r.sentAt<=now&&berlinDayKey(r.sentAt)===todayDate);
 const today={
  dateBerlin:todayDate,timeZone:'Europe/Berlin',total:todays.length,
  at5m:stats(todays,5),at10m:stats(todays,10),at15m:stats(todays,15),
   at20m:stats(todays,20),
  byDirection:Object.fromEntries(['LONG','SHORT'].map(dir=>{
   const subset=todays.filter(r=>r.direction===dir);
   return [dir,{total:subset.length,at5m:stats(subset,5),
    at15m:stats(subset,15)}];
  })),
  byStrength:Object.fromEntries(['STRONG','STANDARD','CAUTION'].map(level=>{
   const subset=todays.filter(r=>r.strength===level);
   return [level,{total:subset.length,at5m:stats(subset,5),
    at15m:stats(subset,15)}];
  })),
  v2Timing:Object.fromEntries(['LATE','CLEAR','UNKNOWN'].map(state=>[
   state,todays.filter(r=>r.v2Timing===state).length
  ])),
  v5ReceiptCohorts:v5ReceiptCohorts(todays)
 };
 const periods={};
 for(const days of [1,30,90]){
  const selected=rows.filter(r=>r.sentAt>now-days*DAY&&r.sentAt<=now);
  const byStrength={};
  for(const kind of ['STRONG','STANDARD','CAUTION']){
   const subset=selected.filter(r=>r.strength===kind);
   byStrength[kind]={total:subset.length,
    at5m:stats(subset,5),at10m:stats(subset,10),at15m:stats(subset,15),
    alignedFirst5m:stats(subset,1,'aligned5m'),
    alignedSecond5m:stats(subset,2,'aligned5m'),
    alignedThird5m:stats(subset,3,'aligned5m'),
    before5m:beforeStats(subset,'preMove5mBps'),
    before15m:beforeStats(subset,'preMove15mBps'),
    before30m:beforeStats(subset,'preMove30mBps'),
    before60m:beforeStats(subset,'preMove60mBps'),
    firstMove30m:firstMove30mStudy(subset),
    byDirection:Object.fromEntries(['LONG','SHORT'].map(side=>{
     const a=subset.filter(r=>r.direction===side);
     return [side,{total:a.length,at5m:stats(a,5),at15m:stats(a,15),
      before5m:beforeStats(a,'preMove5mBps'),
      firstMove30m:firstMove30mStudy(a)}];
    }))};
  }
  // Compare only forecasts with the SAME measured horizon, split by direction.
  // Unknown candles remain NO_DATA and never enter a directional hit-rate.
  const byDirection={};
  for(const side of ['LONG','SHORT']){
   const subset=selected.filter(r=>r.direction===side);
   byDirection[side]={total:subset.length,
    ...Object.fromEntries(FORECAST_HORIZONS.map(h=>['at'+h+'m',stats(subset,h)])),
    alignedFirst5m:stats(subset,1,'aligned5m'),
    before15m:beforeStats(subset,'preMove15mBps'),
    before30m:beforeStats(subset,'preMove30mBps'),
    before60m:beforeStats(subset,'preMove60mBps')};
  }
  // V2 is a message-time, shadow-only classification. Old alerts and CAUTION
  // are excluded from the tested cohort, not backfilled from later prices.
  const v2Eligible=selected.filter(r=>r.strength==='STRONG'||r.strength==='STANDARD');
  const byV2Timing={};
  for(const key of ['LATE','CLEAR','UNKNOWN','NOT_RECORDED']){
   const subset=v2Eligible.filter(r=>key==='NOT_RECORDED'?
    !V2_TIMING.has(r.v2Timing):r.v2Timing===key);
   const strength={};
   for(const level of ['STRONG','STANDARD']){
    const rows=subset.filter(r=>r.strength===level);
    strength[level]={total:rows.length,at5m:stats(rows,5),at15m:stats(rows,15)};
   }
   byV2Timing[key]={total:subset.length,
    at5m:stats(subset,5),at10m:stats(subset,10),at15m:stats(subset,15),
    byStrength:strength};
  }
  const onset=selected.filter(r=>r.firstFavorable10bpsMinute!==null&&
   r.firstFavorable10bpsMinute!==undefined);
  periods[days]={total:selected.length,
   ...(days===1?{
    byMarketGroup:marketGroupBreakdown(selected),
    postSafeguardCohort:(()=>{
     const cohort=selected.filter(r=>r.sentAt>=SAFEGUARD_PRODUCTION_AFTER);
     return {cutoffUtc:new Date(SAFEGUARD_PRODUCTION_AFTER).toISOString(),
      labeling:'Approximate time cohort, NOT persisted build version',
      count:cohort.length,at5m:stats(cohort,5),at15m:stats(cohort,15),
      at30m:stats(cohort,30),byMarketGroup:marketGroupBreakdown(cohort),
      firstMove30m:firstMove30mStudy(cohort)};
    })()
   }:{}),
   ...Object.fromEntries(FORECAST_HORIZONS.map(h=>['at'+h+'m',stats(selected,h)])),
   aligned5m:Object.fromEntries(FIVE_MINUTE_CLOSES.map(i=>['close'+i,stats(selected,i,'aligned5m')])),
   before5m:beforeStats(selected,'preMove5mBps'),
   before15m:beforeStats(selected,'preMove15mBps'),
   before30m:beforeStats(selected,'preMove30mBps'),
   before60m:beforeStats(selected,'preMove60mBps'),
   byStrength,byDirection,byV2Timing,
   v5ReceiptCohorts:v5ReceiptCohorts(selected),
   hypothesisAudit:forecastHypothesisAudit(selected,now),
   qualityShadowGate:forecastQualityShadowAudit(selected,now),
    berlinTimeOfDay:forecastHourlyStudy(selected,now),
    timingAudit:forecastTimingAudit(selected,now),
    leadWindowAudit:forecastLeadWindowAudit(selected,now),
    strongTimingShadow:strongTimingShadowAudit(selected,now),
   firstFavorable10bps:{observed:onset.length,
    within5:onset.filter(r=>r.firstFavorable10bpsMinute<=5).length,
    from6to9:onset.filter(r=>r.firstFavorable10bpsMinute>=6&&r.firstFavorable10bpsMinute<=9).length,
    from10to15:onset.filter(r=>r.firstFavorable10bpsMinute>=10&&r.firstFavorable10bpsMinute<=15).length,
    from15to19:onset.filter(r=>r.firstFavorable10bpsMinute>=15&&r.firstFavorable10bpsMinute<=19).length,
     from20to30:onset.filter(r=>r.firstFavorable10bpsMinute>=20&&r.firstFavorable10bpsMinute<=30).length,
     after15:onset.filter(r=>r.firstFavorable10bpsMinute>15).length}};
 }
 return {archivedForecasts:rows.length,today,windows:periods,pullbackConfirmation:forecastPullbackStudy(rows,now),source:'Actually published, separate WEEX ntfy forecasts',
  definition:'Direction measured using the printed, rounded 1m reference close and fully subsequent closed 1m bars; horizon is bar count after publishing, not exact execution time.',
   timingHypothesis:'15–19 minute count is the first subsequent fully closed 1m candle reaching +10bps (0.1%) in the forecast direction. It is not proof of foresight or the true onset of a market move.',
  onsetDefinition:'First subsequent closed 1m candle at least 10 basis points (0.10%) beyond reference in forecast direction; not the instant a market move began.',
  fiveMinuteDefinition:'Aligned 5m closes are the next three 5-minute chart closing boundaries containing at least one fully subsequent 1m candle; price is compared to the forecast alert reference, not a trade fill.',
  v5ReceiptDefinition:'V4 vs V5 agreement is classified ONLY from the ORIGINAL published ntfy message, not from future candles. MIXED means V5 abstained; OPPOSES means V5 picked the opposite direction. Favorable percentages use only OBSERVED closed-candle outcomes and are descriptive, not independent evidence of profitable improvement.',
  v2Definition:'V2 timing comes exclusively from the original forecast ntfy line. LATE/CLEAR/UNKNOWN reflect a non-calibrated shadow review at send time, NOT future accuracy; older messages are NOT_RECORDED and CAUTION is not classified. Group results are descriptive and must be assessed by strength and coin before comparing.',
  priorMovementDefinition:'5m/15m/30m/60m pre-movement is price change in the forecast direction based entirely on already closed WEEX 1m bars BEFORE ntfy publication; positive means part of the trend had already occurred.',
  caveat:'Observational directional movement only, NOT fill/profit/win-rate after fees. Archive starts only after rollout; missing historical alerts or candle gaps cannot be inferred.'};
}
async function privateRecentForecasts(now,fetchImpl,env){
 const topic=forecastTopic(env);
 if(!topic)throw Error('FORECAST_TOPIC_UNAVAILABLE');
 const map=new Map();
 async function readTopic(t){
  const response=await fetchImpl('https://ntfy.sh/'+encodeURIComponent(t)+'/json?poll=1&since=12h',{
   cache:'no-store',signal:AbortSignal.timeout(6500),headers:{Accept:'application/x-ndjson'}});
  if(!response.ok)throw Error('FORECAST_NTFY_HISTORY_'+response.status);
  const body=await response.text();
  if(body.length>MAX_HISTORY_BYTES)throw Error('FORECAST_HISTORY_LARGE');
  for(const line of body.split(/\r?\n/)){
   let row;try{row=JSON.parse(line)}catch{continue}
   const f=parsePublishedForecast(row,t,now,env);
   if(f)map.set(f.id,f);
  }
 }
 // Bounded transition only: retain outstanding old-channel outcomes.
 const old=forecastTopic(env,{legacy:true});
 const legacy=old!==topic&&now>=Date.UTC(2026,11,4,0)&&now<Date.UTC(2026,11,5,12);
 await Promise.all([readTopic(topic),...(legacy?[readTopic(old).catch(()=>{})]:[])]);
 return [...map.values()].sort((a,b)=>b.sentAt-a.sentAt).slice(0,100);
}
async function minuteCandles(symbol,now,fetchImpl){
 const response=await fetchImpl('https://api-contract.weex.com/capi/v3/market/klines?symbol='+
  encodeURIComponent(symbol)+'&interval=1m&limit=125',{
  cache:'no-store',signal:AbortSignal.timeout(7000),
  headers:{Accept:'application/json','User-Agent':'WEEX-RADAR-FORECAST-AUDIT/1.0'}});
 if(!response.ok)throw Error('FORECAST_WEEX_HTTP_'+response.status);
 const body=await response.text();
 if(body.length>240000)throw Error('FORECAST_WEEX_TOO_LARGE');
 const value=JSON.parse(body);
 return normalizeForecastMinutes(Array.isArray(value)?value:value?.data,now);
}
export async function recentForecastResearch(now=Date.now(),{
 fetchImpl=fetch,env=process.env
}={}){
 const recent=await privateRecentForecasts(now,fetchImpl,env);
 const markets=new Map(),symbols=[...new Set(recent.map(r=>r.symbol))],failed=new Set();
 let next=0;
 async function worker(){
  while(next<symbols.length){
   const symbol=symbols[next++];
   try{markets.set(symbol,await minuteCandles(symbol,now,fetchImpl))}
   catch{failed.add(symbol)}
  }
 }
 await Promise.all(Array.from({length:Math.min(6,symbols.length)},()=>worker()));
 // A failed WEEX market must not retroactively declare forecasts wrong.
 const rows=recent.filter(r=>!failed.has(r.symbol)).map(r=>
  evaluatePublishedForecast(r,markets.get(r.symbol),now));
 return {rows,seen:recent.length,missingMarkets:failed.size};
}


// Bounded archive repair: only already published, AES-GCM-archived forecasts.
// WEEX historyKlines is public read-only (weight 5, max 100 bars per request).
// Six requests per existing 20-minute journal run; never opens an order, changes
// a forecast, increases the cron cadence or stores unencrypted individual rows.
const RECOVERY_BATCH=6,RECOVERY_CONCURRENCY=3,RECOVERY_MAX_AGE=90*DAY;
function needsHistoricalCandles(row,now){
 const r=normalizeForecastArchiveRow(row,now);
 if(!r||r.sentAt>now-125*MIN)return false; // the regular short-window collector owns recent rows
 // Recover 1m/3m ONLY for fresh forward-study cohorts (bounded to 12h),
 // never replay all 90 days of stored history just for newly added fields.
 const missingFastTiming=r.sentAt>=Date.parse('2026-11-11T23:00:00.000Z')&&
  r.sentAt>=now-12*60*MIN&&
  (r.preMove1mBps===null||r.preMove3mBps===null);
 const missingLongTiming=r.sentAt>=now-12*60*MIN&&
  (r.preMove30mBps===null||r.preMove60mBps===null);
 const missingTimingGrid=r.sentAt>=now-14*DAY-35*MIN&&!normalizeTimingGrid(r.entryTimingGrid);
 return missingTimingGrid||missingFastTiming||missingLongTiming||
  r.preMove5mBps===null||r.preMove15mBps===null||
  [5,10,15,20,30].some(h=>r.windows[h].status!=='OBSERVED')||
  FIVE_MINUTE_CLOSES.some(h=>r.aligned5m[h].status!=='OBSERVED');
}
async function historicalForecastCandles(row,now,fetchImpl){
 // 62 minutes BEFORE and 31 AFTER the alert fit in one 100-bar page.
 // This is still at most the existing six historical requests per 20m writer.
 const beginning=Math.floor(row.sentAt/MIN)*MIN-62*MIN;
 const first=Math.ceil((row.sentAt+1)/MIN)*MIN;
 const ending=Math.min(first+31*MIN,Math.floor(now/MIN)*MIN-MIN);
 if(ending<beginning)return [];
 const url='https://api-contract.weex.com/capi/v3/market/historyKlines?symbol='+
  encodeURIComponent(row.symbol)+'&interval=1m&startTime='+beginning+
  '&endTime='+ending+'&limit=100&priceType=LAST';
 const response=await fetchImpl(url,{cache:'no-store',signal:AbortSignal.timeout(5500),
  headers:{Accept:'application/json','User-Agent':'WEEX-RADAR-HISTORY-REPAIR/1.0'}});
 if(!response.ok)throw Error('FORECAST_HISTORY_HTTP_'+response.status);
 const body=await response.text();
 if(body.length>150000)throw Error('FORECAST_HISTORY_TOO_LARGE');
 const value=JSON.parse(body);
 // If the exchange silently ignores time bounds and returns today's candles,
 // they are rejected. Missing historical bars must NEVER become fake wins.
 return normalizeForecastMinutes(Array.isArray(value)?value:value?.data,now,RECOVERY_MAX_AGE)
  .filter(c=>c.time>=beginning&&c.time<=ending);
}
export async function recoverArchivedForecasts(archive,now=Date.now(),{
 fetchImpl=fetch,budget=RECOVERY_BATCH
}={}){
 if(!Array.isArray(archive)||archive.length>MAX_FORECAST_ROWS||!Number.isInteger(budget)||budget<1||budget>RECOVERY_BATCH)
  throw Error('FORECAST_RECOVERY_INVALID_ARCHIVE');
 const candidates=archive.filter(r=>needsHistoricalCandles(r,now))
  .sort((a,b)=>a.sentAt-b.sentAt||a.id.localeCompare(b.id));
 if(!candidates.length)return {rows:[],attempted:0,failed:0};
 // Rotate the bounded slice between writer runs so an unavailable old candle
 // cannot starve all later observations. Do not persist a recovery cursor.
 const cycle=Math.floor(now/(20*MIN));
 const missingGrid=candidates.filter(r=>r.sentAt>=now-14*DAY-35*MIN&&!normalizeTimingGrid(r.entryTimingGrid));
 const others=candidates.filter(r=>!missingGrid.includes(r));
 // Reserve most capacity for the current training window, but keep a fair
 // rotating historical repair slot. Never increase the request budget.
 const gridCount=Math.min(missingGrid.length,others.length?Math.max(1,budget-1):budget);
 const rotating=(rows,count)=>Array.from({length:Math.min(count,rows.length)},(_,i)=>rows[(cycle*count+i)%rows.length]);
 const sample=[...rotating(missingGrid,gridCount),...rotating(others,budget-gridCount)];
 // Keep the original request selection, bounds and concurrency. Reuse an
 // already fetched page for other missing grids of the SAME market only.
 // Cap the result at 24 rows (confirmed collector can supply up to 70 more;
 // the shared archive merge accepts at most 100 current rows).
 const pages=Array(sample.length).fill(null),failed={count:0};let next=0;
 async function worker(){
  while(next<sample.length){
   const index=next++,f=sample[index];
   try{
    const candles=await historicalForecastCandles(f,now,fetchImpl);
    if(candles.length)pages[index]={f,candles};
   }catch{failed.count++} // Never log market prices or private archived signals.
  }
 }
 await Promise.all(Array.from({length:Math.min(RECOVERY_CONCURRENCY,sample.length)},()=>worker()));
 const rows=pages.filter(Boolean).map(({f,candles})=>evaluatePublishedForecast(f,candles,now));
 const selectedIds=new Set(sample.map(r=>r.id));
 const missingBySymbol=new Map();
 for(const r of missingGrid){
  if(selectedIds.has(r.id))continue;
  if(!missingBySymbol.has(r.symbol))missingBySymbol.set(r.symbol,[]);
  missingBySymbol.get(r.symbol).push(r);
 }
 let reused=0;
 for(const page of pages.filter(Boolean)){
  if(rows.length>=24)break;
  const {f,candles}=page;
  const firstTime=candles[0].time,lastTime=candles.at(-1).time;
  for(const candidate of missingBySymbol.get(f.symbol)??[]){
   if(rows.length>=24)break;
   if(selectedIds.has(candidate.id))continue;
   const start=Math.ceil((candidate.sentAt+1)/MIN)*MIN;
   if(start<firstTime||start+29*MIN>lastTime)continue;
   const evaluated=evaluatePublishedForecast(candidate,candles,now);
   const grid=normalizeTimingGrid(evaluated.entryTimingGrid);
   if(!grid)continue; // requires all 30 consecutive, completed minutes.
   // Never retrofit a timing grid that contradicts an already recorded
   // endpoint. A small tolerance covers the original two-decimal rounding.
   if([5,10,15,20,30].some(h=>candidate.windows?.[h]?.status==='OBSERVED'&&
    Math.abs(candidate.windows[h].moveBps-grid[h/5-1])>0.02))continue;
   // Only add the missing grid; keep every other archived observation intact.
   rows.push({...candidate,entryTimingGrid:grid});
   selectedIds.add(candidate.id);reused++;
  }
 }
 return {rows,attempted:sample.length,failed:failed.count,reused};
}
