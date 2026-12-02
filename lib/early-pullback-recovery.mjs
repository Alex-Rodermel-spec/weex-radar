// Repair only missing research outcomes in the existing encrypted journal.
// Three bounded public historical reads per existing writer; no live signals,
// new cron, orders, or fabricated historical cancellation boundaries.
import {normalizeEarlyCandles} from './early-study.mjs';
import {normalizeEarlyArchiveRow,MAX_EARLY_ROWS} from './early-journal.mjs';
import {capturePullbackStudy} from './v110-pullback-entry.mjs';
import {profileSymbols} from './market-forecast-profiles.mjs';
const MIN=60000,DAY=86400000,BATCH=3;
export async function recoverEarlyPullback(archive,now=Date.now(),{fetchImpl=fetch}={}){
 if(!Array.isArray(archive)||archive.length>MAX_EARLY_ROWS)throw Error('EARLY_RECOVERY_INVALID_ARCHIVE');
 const allowed=new Set(profileSymbols());
 const pending=archive.map(r=>normalizeEarlyArchiveRow(r,now)).filter(r=>r&&
  allowed.has(r.symbol)&&r.watchType==='PRE_BREAK'&&!r.pullbackStudy&&r.sentAt<=now-110*MIN)
  .sort((a,b)=>a.sentAt-b.sentAt||a.symbol.localeCompare(b.symbol));
 if(!pending.length)return {rows:[],attempted:0,failed:0};
 const offset=(Math.floor(now/(20*MIN))*BATCH)%pending.length;
 const sample=Array.from({length:Math.min(BATCH,pending.length)},(_,i)=>pending[(offset+i)%pending.length]);
 const rows=[];let failed=0;
 await Promise.all(sample.map(async r=>{
  const first=Math.ceil((r.sentAt+1)/MIN)*MIN,last=first+29*MIN;
  try{
   const url='https://api-contract.weex.com/capi/v3/market/historyKlines?symbol='+encodeURIComponent(r.symbol)+
    '&interval=1m&startTime='+first+'&endTime='+last+'&limit=100&priceType=LAST';
   const response=await fetchImpl(url,{cache:'no-store',signal:AbortSignal.timeout(5500)});
   if(!response.ok)throw Error('history unavailable');
   const raw=await response.text();if(raw.length>150000)throw Error('history too large');
   const value=JSON.parse(raw);
   const candles=normalizeEarlyCandles(Array.isArray(value)?value:value?.data,now,90*DAY)
    .filter(c=>c.time>=first&&c.time<=last);
   const pullbackStudy=capturePullbackStudy(r,candles,now);
   if(pullbackStudy)rows.push({...r,pullbackStudy});else failed++;
  }catch{failed++}
 }));
 return {rows,attempted:sample.length,failed};
}
