// Public read-only one-coin investigation, never changes live signals
// or the authenticated/manual WEEX trade proposal/confirmation path.
import {replayMarketEntry,evaluateMarketReversal} from './mega-market-entry.mjs';
import {normalizeBacktestCandles} from './strategy-backtest.mjs';
import {normalizeOneMinute,replayOneMinute} from './one-minute-entry-research.mjs';
const URL='https://api-contract.weex.com/capi/v3/market/klines';
const MAX_BYTES=240_000;
// Historical WEEX endpoint accepts at most 100 bars. Explicit on-demand
// research only, no cron. Exact nonoverlapping pages, reject wrong dates.
export function historicalPages(interval,limit,asOf){
 const step=Number.parseInt(interval,10)*60000;
 if(!['1m','5m','15m'].includes(interval)||!Number.isSafeInteger(limit)||limit<1||limit>1000||!Number.isSafeInteger(asOf))throw Error('BAD_HISTORY_RANGE');
 const end=Math.floor((asOf-1000)/step)*step-step;
 const start=end-(limit-1)*step, pages=[];
 for(let first=start;first<=end;first+=100*step){
  const count=Math.min(100,Math.floor((end-first)/step)+1);
  pages.push({start:first,end:first+(count-1)*step,count});
 }
 return pages;
}
async function requestCandles(url,fetchImpl){
 const r=await fetchImpl(url,{cache:'no-store',signal:AbortSignal.timeout(10000),
  headers:{Accept:'application/json','User-Agent':'WEEX-RADAR-RESEARCH/1.0'}});
 if(!r.ok)throw Error('WEEX_KLINES_HTTP_'+r.status);
 const len=Number(r.headers?.get?.('content-length')||0);
 if(len>MAX_BYTES)throw Error('CANDLES_TOO_LARGE');
 const raw=await r.text();
 if(raw.length>MAX_BYTES)throw Error('CANDLES_TOO_LARGE');
 const value=JSON.parse(raw);
 if(!Array.isArray(value)&&!Array.isArray(value?.data))throw Error('BAD_WEEX_CANDLES');
 return Array.isArray(value)?value:value.data;
}
export async function candles(symbol,interval,limit,fetchImpl=fetch,asOf=null){
 const query='?symbol='+encodeURIComponent(symbol)+'&interval='+interval;
 if(asOf===null)return requestCandles(URL+query+'&limit='+limit,fetchImpl);
 const rows=[];
 for(const p of historicalPages(interval,limit,asOf)){
  const result=await requestCandles(URL.replace('/klines','/historyKlines')+query+
   '&startTime='+p.start+'&endTime='+p.end+'&limit='+p.count+'&priceType=LAST',fetchImpl);
  const bounded=result.filter(r=>Array.isArray(r)&&Number(r[0])>=p.start&&Number(r[0])<=p.end);
  if(new Set(bounded.map(r=>Number(r[0]))).size!==p.count)throw Error('HISTORICAL_PAGE_INCOMPLETE');
  rows.push(...bounded);
 }
 return rows;
}
export async function handleOneMinuteResearch(req,res,symbols){
 res.setHeader('Cache-Control','public, s-maxage=120, stale-while-revalidate=120');
 res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
 const symbol=req.query?.symbol;
 if(typeof symbol!=='string'||!Array.isArray(symbols)||!symbols.includes(symbol))
  return res.status(400).json({error:'Choose one supported WEEX market'});
 const current=Date.now(),rawAsOf=req.query?.asOf;
 const asOf=rawAsOf===undefined?null:typeof rawAsOf==='string'&&/^\d{13}$/.test(rawAsOf)?Number(rawAsOf):NaN;
 if(asOf!==null&&(!Number.isSafeInteger(asOf)||asOf>current||asOf<current-14*86400000))return res.status(400).json({error:'Invalid research endpoint date'});
 try{
  const [rawOne,rawFive,rawFifteen]=await Promise.all([
   candles(symbol,'1m',1000,fetch,asOf),candles(symbol,'5m',350,fetch,asOf),candles(symbol,'15m',150,fetch,asOf)
  ]);
  const now=asOf??Date.now(),one=normalizeOneMinute(rawOne,now),
   five=normalizeBacktestCandles(rawFive,'5m',now),
   fifteen=normalizeBacktestCandles(rawFifteen,'15m',now);
  if(!one.length||!five.length||!fifteen.length||
   now-one.at(-1).closeTime>3*60000||
   now-five.at(-1).closeTime>10*60000||
   now-fifteen.at(-1).closeTime>30*60000)
   throw Error('STALE_MARKETS');
  const result=replayOneMinute(one,five,fifteen);
  return res.status(200).json({
   symbol,exchange:'WEEX',generatedAt:Date.now(),replayAsOf:now,
   historyHours:Number(((one.at(-1).closeTime-one[0].time)/3600000).toFixed(1)),
   ...result,
   marketSpecific:replayMarketEntry(symbol,one,five,fifteen),
   ...(req.query?.experiment==='liquidity-sweep'?{marketReversal:replayMarketEntry(symbol,one,five,fifteen,{evaluator:evaluateMarketReversal})}:{}),
   warnings:'Research outcomes cannot trigger orders. Live WEEX scanner and ntfy remain unchanged.'
  });
 }catch(e){
  console.warn('RADAR_ONE_MINUTE_RESEARCH_UNAVAILABLE '+String(e?.message||e).slice(0,90));
  return res.status(503).json({error:'WEEX 1m research temporarily unavailable; live radar unaffected.'});
 }
}
