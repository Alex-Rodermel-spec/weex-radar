// №110 only: measure first CLOSED 1m price thresholds using already fetched
// post-publication candles. Not intrabar onset, execution price or profit.
const H=[5,10,15,30],MIN=60000,DAY=86400000;
const keys=['f50','f100','a50'];
export function captureStrongClosePath(changes){
 let n=0,f50=null,f100=null,a50=null;
 for(const bps of changes.slice(0,30)){
  if(typeof bps!=='number'||!Number.isFinite(bps))break;
  n++;
  if(f50===null&&bps>=50)f50=n;
  if(f100===null&&bps>=100)f100=n;
  if(a50===null&&bps<=-50)a50=n;
 }
 return n?{n,f50,f100,a50}:null;
}
export function normalizeStrongClosePath(p){
 if(!p||!Number.isInteger(p.n)||p.n<1||p.n>30||
  !keys.every(k=>p[k]===null||Number.isInteger(p[k])&&p[k]>=1&&p[k]<=p.n))return null;
 if(p.f100!==null&&(p.f50===null||p.f100<p.f50)||
  p.a50!==null&&(p.a50===p.f50||p.a50===p.f100))return null;
 return {n:p.n,f50:p.f50,f100:p.f100,a50:p.a50};
}
// Never erase completed observations when short WEEX history rotates.
// A later complete prefix may extend, but not rewrite earlier first hits.
export function mergeStrongClosePath(oldPath,newPath){
 const old=normalizeStrongClosePath(oldPath),fresh=normalizeStrongClosePath(newPath);
 if(!old)return fresh;
 if(!fresh||fresh.n<=old.n)return old;
 for(const k of keys){
  const expected=fresh[k]!==null&&fresh[k]<=old.n?fresh[k]:null;
  if(expected!==old[k])return old;
 }
 return fresh;
}
const pct=(n,d)=>d>=20?Math.round(1000*n/d)/10:null;
const hit=(p,k,h)=>p[k]!==null&&p[k]<=h;
function summarize(rows,now){
 return Object.fromEntries(H.map(h=>{
  // A full contiguous prefix is needed for *all* outcomes including NONE.
  const due=rows.filter(r=>Math.ceil((r.sentAt+1)/MIN)*MIN+h*MIN<=now-1000);
  const observed=due.filter(r=>r.path&&r.path.n>=h);
  const strong=observed.filter(r=>hit(r.path,'f50',h));
  const veryStrong=observed.filter(r=>hit(r.path,'f100',h));
  const adverse=observed.filter(r=>hit(r.path,'a50',h));
  const favorableFirst=strong.filter(r=>!hit(r.path,'a50',h)||r.path.f50<r.path.a50);
  const adverseFirst=adverse.filter(r=>!hit(r.path,'f50',h)||r.path.a50<r.path.f50);
  const histogram=Array.from({length:h},(_,i)=>strong.filter(r=>r.path.f50===i+1).length);
  return [h,{matured:due.length,observed:observed.length,unknown:due.length-observed.length,
   pending:rows.length-due.length,distinctUtcDays:new Set(observed.map(r=>Math.floor(r.sentAt/DAY))).size,
   reached50bps:strong.length,reached100bps:veryStrong.length,adverse50bps:adverse.length,
   favorableFirst:favorableFirst.length,adverseFirst:adverseFirst.length,
   reached50Pct:pct(strong.length,observed.length),reached100Pct:pct(veryStrong.length,observed.length),
   first50bpsByMinute:histogram}];
 }));
}
export function summarizeStrongClosePaths(rows,now=Date.now(),cohort='FORECAST'){
 const isConfirmed=cohort==='CONFIRMED';
 const base={mode:isConfirmed?'V110_CONFIRMED_FIRST_STRONG_CLOSED_MINUTE':
  'V110_FORECAST_FIRST_STRONG_CLOSED_MINUTE',
  cohort:isConfirmed?'CONFIRMED':'FORECAST',researchOnly:true,
  targetsBps:[50,100],adverseBps:50,horizons:H,liveChanges:0,ordersSent:0,
  minimumForDescriptivePct:20,additionalMarketRequests:0,additionalCron:0,
  note:'First fully subsequent 1m CLOSE to reach threshold from published reference; excludes publication-minute candle. Not exact onset, intrabar peak, executable fill or profit. Old rows with no path are UNKNOWN, never losses. No new historical backfill requests.'};
 if(!Array.isArray(rows)||rows.length>5000||!Number.isSafeInteger(now))return {...base,status:'INVALID_INPUT'};
 const seen=new Set(),valid=[];
 for(const r of rows){
  if(!r||!Number.isSafeInteger(r.sentAt)||r.sentAt>now||
   !/^[A-Z0-9]{2,30}$/.test(r.symbol||'')||!['LONG','SHORT'].includes(r.direction)||
   typeof r.id!=='string'||seen.has(r.id))continue;
  seen.add(r.id);valid.push({symbol:r.symbol,direction:r.direction,sentAt:r.sentAt,
   path:normalizeStrongClosePath(r.strongClosePath)});
 }
 const symbols=[...new Set(valid.map(r=>r.symbol))].sort();
 return {...base,status:valid.some(r=>r.path)?'COLLECTING':'NO_PATH_DATA',
  published:valid.length,withAnyPath:valid.filter(r=>r.path).length,
  all:summarize(valid,now),
  bySymbol:Object.fromEntries(symbols.map(symbol=>{
   const market=valid.filter(r=>r.symbol===symbol);
   return [symbol,{all:summarize(market,now),byDirection:Object.fromEntries(
    ['LONG','SHORT'].map(side=>[side,summarize(market.filter(r=>r.direction===side),now)]))}];
  }))};
}
