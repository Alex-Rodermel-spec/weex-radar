// One read-only forecast built from the same cycle's EARLY 1m and RADAR 5m.
// No exchange requests, no fallback to Bybit, no stale or future candles.
import {buildStandaloneForecast} from './standalone-forecast.mjs';
const MIN=60000,FIVE=5*MIN;
function validate(rows,step,now,min){
 if(!Array.isArray(rows)||rows.length<min||rows.length>125)return false;
 const expected=Math.floor((now-1000)/step)*step;
 return rows.at(-1)?.closeTime===expected&&rows.every((b,i)=>
  b&&Number.isSafeInteger(b.time)&&b.time%step===0&&b.closeTime===b.time+step&&
  b.closeTime<=now-1000&&(!i||b.time===rows[i-1].closeTime)&&
  [b.open,b.high,b.low,b.close,b.volume].every(Number.isFinite)&&
  b.low>0&&b.open>=b.low&&b.close>=b.low&&b.high>=Math.max(b.open,b.close)&&b.volume>=0);
}
// Compact representation limits the internal response size. Never include a
// quote, private account information, secret, or exchange order.
export function packSharedFive(rows){
 return Array.isArray(rows)&&rows.length<=125?rows.map(b=>
  [b.time,b.open,b.high,b.low,b.close,b.volume]):null;
}
function unpackFive(rows){
 if(!Array.isArray(rows)||rows.length>125||rows.some(b=>!Array.isArray(b)||b.length!==6))return null;
 return rows.map(([time,open,high,low,close,volume])=>({time,closeTime:time+FIVE,open,high,low,close,volume}));
}
export function readSharedForecast(symbol,one,fivePacked,now=Date.now()){
 const five=unpackFive(fivePacked);
 if(!Number.isSafeInteger(now)||!validate(one,MIN,now,65)||!validate(five,FIVE,now,101))
  throw Error('SHARED_CLOSED_CONTEXT_UNAVAILABLE');
 // Require the last five minute close to agree with the minute feed.
 const matching=one.find(b=>b.closeTime===five.at(-1).closeTime);
 if(!matching||Math.abs(matching.close-five.at(-1).close)>Math.max(1e-10,matching.close*1e-7))
  throw Error('SHARED_TIMEFRAME_PRICE_MISMATCH');
 const d=buildStandaloneForecast(one,five,now,symbol);
 if(!d.available)throw Error('SHARED_FORECAST_UNAVAILABLE');
 return {...d,symbol,exchange:'WEEX',sharedCycle:true};
}
export function sharedForecastReader(oneBySymbol,marketRows){
 const fiveBySymbol=new Map(Array.isArray(marketRows)?marketRows.filter(r=>r?.status==='ok'&&r.exchange==='WEEX'&&Array.isArray(r.forecastBars5m)).map(r=>[r.symbol,r.forecastBars5m]):[]);
 return async(symbol,{now}={})=>readSharedForecast(symbol,oneBySymbol instanceof Map?oneBySymbol.get(symbol):null,fiveBySymbol.get(symbol),now);
}
