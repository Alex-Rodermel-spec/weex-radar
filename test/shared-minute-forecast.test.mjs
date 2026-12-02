import test from 'node:test';
import assert from 'node:assert/strict';
import {packSharedFive,readSharedForecast,sharedForecastReader} from '../lib/shared-minute-forecast.mjs';
const MIN=60000,FIVE=5*MIN,t=Date.UTC(2026,11,2,9),now=t+2000;
function fixture(){
 const all=Array.from({length:625},(_,i)=>{
  const p=100+i*.005+Math.sin(i/3)*.035;
  const time=t-(625-i)*MIN;
  return {time,closeTime:time+MIN,open:p,high:p+.03,low:p-.03,close:p+.005,volume:100+i%7};
 });
 const five=Array.from({length:125},(_,i)=>{
  const a=all.slice(i*5,i*5+5);
  return {time:a[0].time,closeTime:a[4].closeTime,open:a[0].open,
   high:Math.max(...a.map(b=>b.high)),low:Math.min(...a.map(b=>b.low)),close:a[4].close,
   volume:a.reduce((s,b)=>s+b.volume,0)};
 });
 return {one:all.slice(-125),five:packSharedFive(five)};
}
test('shared 1m and 5m fully closed snapshot builds the existing forecast',()=>{
 const {one,five}=fixture();
 const r=readSharedForecast('DOGEUSDT',one,five,now);
 assert.equal(r.available,true);
 assert.equal(r.sharedCycle,true);
 assert.equal(r.exchange,'WEEX');
 assert.equal(r.timeframes[0].closedAt,t);
 assert.equal(r.timeframes[1].closedAt,t);
 assert.equal(r.timeframes[2].closedAt,t);
});
test('stale, inconsistent, future and missing candles fail closed',()=>{
 const {one,five}=fixture();
 assert.throws(()=>readSharedForecast('DOGEUSDT',one,five,now+MIN),/SHARED_CLOSED/);
 assert.throws(()=>readSharedForecast('DOGEUSDT',one,five,t-1),/SHARED_CLOSED/);
 assert.throws(()=>readSharedForecast('DOGEUSDT',one.filter((_,i)=>i!==90),five,now),/SHARED_CLOSED/);
 const bad=five.map(a=>[...a]);bad.at(-1)[2]+=2;bad.at(-1)[4]+=1;
 assert.throws(()=>readSharedForecast('DOGEUSDT',one,bad,now),/SHARED_TIMEFRAME_PRICE_MISMATCH/);
});
test('reader never mixes symbols or Bybit and never falls back to another fetch',async()=>{
 const {one,five}=fixture();
 const map=new Map([['DOGEUSDT',one],['BTCUSDT',one]]);
 const reader=sharedForecastReader(map,[{symbol:'DOGEUSDT',exchange:'WEEX',status:'ok',forecastBars5m:five},
  {symbol:'BTCUSDT',exchange:'Bybit',status:'ok',forecastBars5m:five}]);
 assert.equal((await reader('DOGEUSDT',{now})).symbol,'DOGEUSDT');
 await assert.rejects(reader('BTCUSDT',{now}),/SHARED_CLOSED/);
 await assert.rejects(reader('ETHUSDT',{now}),/SHARED_CLOSED/);
});
