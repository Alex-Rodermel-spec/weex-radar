// Public read-only one-coin investigation, never changes live signals
// or the authenticated/manual WEEX trade proposal/confirmation path.
import {forwardSnapshot,forwardOutcome} from './forward-sampled.mjs';
import {scenarioNative,replayStructureTiming} from './video-scenario-study.mjs';
import {replayMarketEntry} from './mega-market-entry.mjs';
import {normalizeBacktestCandles} from './strategy-backtest.mjs';
import {normalizeOneMinute,replayOneMinute} from './one-minute-entry-research.mjs';
const URL='https://api-contract.weex.com/capi/v3/market/klines';
const MAX_BYTES=240_000;
async function candles(symbol,interval,limit,fetchImpl=fetch){
 const url=URL+'?symbol='+encodeURIComponent(symbol)+
  '&interval='+interval+'&limit='+limit;
 const r=await fetchImpl(url,{cache:'no-store',signal:AbortSignal.timeout(10000),
  headers:{Accept:'application/json','User-Agent':'WEEX-RADAR-RESEARCH/1.0'}});
 if(!r.ok)throw Error('WEEX_KLINES_HTTP_'+r.status);
 const len=Number(r.headers?.get?.('content-length')||0);
 if(len>MAX_BYTES)throw Error('CANDLES_TOO_LARGE');
 const raw=await r.text();
 if(raw.length>MAX_BYTES)throw Error('CANDLES_TOO_LARGE');
 const value=JSON.parse(raw);
 if(!Array.isArray(value)&&!Array.isArray(value?.data))
  throw Error('BAD_WEEX_CANDLES');
 return Array.isArray(value)?value:value.data;
}
export async function handleOneMinuteResearch(req,res,symbols){
 res.setHeader('Cache-Control','public, s-maxage=120, stale-while-revalidate=120');
 res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
 const symbol=req.query?.symbol;
 if(typeof symbol!=='string'||!Array.isArray(symbols)||!symbols.includes(symbol))
  return res.status(400).json({error:'Choose one supported WEEX market'});
 try{
  if(req.query?.timing==='forward'||req.query?.timing==='outcome'){
   res.setHeader('Cache-Control','private, no-store');
   if(req.query.timing==='outcome'){
    const entryAt=Number(req.query.entryAt);
    if(!Number.isSafeInteger(entryAt)||entryAt%60000||entryAt<=0||Date.now()-entryAt>15*3600000)return res.status(400).json({error:'Invalid or too old entryAt'});
    const raw=await candles(symbol,'1m',1000),now=Date.now();
    return res.status(200).json({symbol,exchange:'WEEX',generatedAt:now,...forwardOutcome(scenarioNative(raw,1,now),entryAt,now),ordersSent:0});
   }
   const [one,h1,h4,day,week]=await Promise.allSettled([candles(symbol,'1m',1000),candles(symbol,'1h',200),candles(symbol,'4h',200),candles(symbol,'1d',60),candles(symbol,'1w',60)]);
   const val=x=>x.status==='fulfilled'?x.value:[],now=Date.now(),bars=scenarioNative(val(one),1,now);
   if(bars.length<120)throw Error('MISSING_FORWARD_FEED');
   return res.status(200).json({symbol,exchange:'WEEX',...forwardSnapshot(bars,{60:scenarioNative(val(h1),60,now),240:scenarioNative(val(h4),240,now)},val(day),val(week),now)});
  }
  if(req.query?.timing==='1'){
   const [one,h1,h4,day,week]=await Promise.allSettled([candles(symbol,'1m',1000),candles(symbol,'1h',200),candles(symbol,'4h',200),candles(symbol,'1d',60),candles(symbol,'1w',60)]);
   const val=x=>x.status==='fulfilled'?x.value:[],now=Date.now(),bars=scenarioNative(val(one),1,now);
   if(bars.length<120||now-(bars.at(-1).t+60000)>180000)throw Error('STALE_TIMING_FEED');
   return res.status(200).json({symbol,exchange:'WEEX',generatedAt:now,feed:{one:bars.length,h1:val(h1).length,h4:val(h4).length,day:val(day).length,week:val(week).length},...replayStructureTiming(bars,{60:scenarioNative(val(h1),60,now),240:scenarioNative(val(h4),240,now)},val(day),val(week)),ordersSent:0});
  }
  const [rawOne,rawFive,rawFifteen]=await Promise.all([
   candles(symbol,'1m',1000),candles(symbol,'5m',350),candles(symbol,'15m',150)
  ]);
  const now=Date.now(),one=normalizeOneMinute(rawOne,now),
   five=normalizeBacktestCandles(rawFive,'5m',now),
   fifteen=normalizeBacktestCandles(rawFifteen,'15m',now);
  if(!one.length||!five.length||!fifteen.length||
   now-one.at(-1).closeTime>3*60000||
   now-five.at(-1).closeTime>10*60000||
   now-fifteen.at(-1).closeTime>30*60000)
   throw Error('STALE_MARKETS');
  const result=replayOneMinute(one,five,fifteen);
  return res.status(200).json({
   symbol,exchange:'WEEX',generatedAt:now,
   historyHours:Number(((one.at(-1).closeTime-one[0].time)/3600000).toFixed(1)),
   ...result,
   marketSpecific:replayMarketEntry(symbol,one,five,fifteen),
   warnings:'Research outcomes cannot trigger orders. Live WEEX scanner and ntfy remain unchanged.'
  });
 }catch(e){
  console.warn('RADAR_ONE_MINUTE_RESEARCH_UNAVAILABLE '+String(e?.message||e).slice(0,90));
  return res.status(503).json({error:'WEEX 1m research temporarily unavailable; live radar unaffected.'});
 }
}
