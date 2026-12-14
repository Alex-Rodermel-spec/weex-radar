// Binance USD-M public market context, isolated from WEEX entry/alert gates.
// All-market batch calls only. No account keys, orders, proxies or retries.
// A quote snapshot is not a liquidation feed, full depth or a lead/lag proof.
export const BINANCE_CRYPTO=Object.freeze(['BTCUSDT','ETHUSDT','XRPUSDT','SOLUSDT','ALGOUSDT','1000SHIBUSDT','DOGEUSDT','ZECUSDT','1000PEPEUSDT','HYPEUSDT','BNBUSDT','ADAUSDT','LINKUSDT','SUIUSDT','AVAXUSDT','TRXUSDT']);
const HOST='https://fapi.binance.com';
const FEEDS={ticker:'/fapi/v1/ticker/24hr',book:'/fapi/v1/ticker/bookTicker',mark:'/fapi/v1/premiumIndex'};
const finite=Number.isFinite,round=(v,n=4)=>Number(v.toFixed(n));
const num=v=>typeof v==='string'&&v.trim()!==''||typeof v==='number'?Number(v):NaN;
const pos=v=>finite(v)&&v>0;
const fresh=(t,now)=>Number.isSafeInteger(t)&&t<=now+2000&&now-t<=120000;
function index(rows){
 const map=new Map(),duplicates=new Set();
 for(const r of rows){
  if(!BINANCE_CRYPTO.includes(r?.symbol))continue;
  if(map.has(r.symbol))duplicates.add(r.symbol);
  map.set(r.symbol,r);
 }
 for(const s of duplicates)map.delete(s);
 return map;
}
export function normalizeBinanceContext(feeds,now,weex=[]){
 const t=index(feeds.ticker??[]),b=index(feeds.book??[]),m=index(feeds.mark??[]);
 const markets=BINANCE_CRYPTO.map(symbol=>{
  const tr=t.get(symbol),br=b.get(symbol),mr=m.get(symbol);
  const p=num(tr?.lastPrice),chg=num(tr?.priceChangePercent),qv=num(tr?.quoteVolume);
  const bid=num(br?.bidPrice),ask=num(br?.askPrice),bq=num(br?.bidQty),aq=num(br?.askQty);
  const mark=num(mr?.markPrice),idx=num(mr?.indexPrice),fund=num(mr?.lastFundingRate);
  const ticker=fresh(tr?.closeTime,now)&&pos(p)&&finite(chg)&&finite(qv)&&qv>=0?
   {lastPrice:p,change24hPct:chg,quoteVolume24h:qv,closeTime:tr.closeTime}:null;
  const book=fresh(br?.time,now)&&pos(bid)&&pos(ask)&&ask>=bid&&pos(bq)&&pos(aq)?
   {bid,ask,bidQty:bq,askQty:aq,spreadBps:round(10000*(ask-bid)/((bid+ask)/2)),topQuoteImbalancePct:round(100*(bid*bq-ask*aq)/(bid*bq+ask*aq)),time:br.time}:null;
  const funding=fresh(mr?.time,now)&&pos(mark)&&pos(idx)&&finite(fund)?
   {markPrice:mark,indexPrice:idx,fundingRatePct:round(fund*100,6),markIndexBps:round(10000*(mark/idx-1)),time:mr.time}:null;
  const w=weex.find(x=>x.symbol===symbol&&x.exchange==='WEEX')?.timeframes?.[0];
  const comparison=ticker&&w&&fresh(w.closedAt,now)&&pos(w.price)&&Math.abs(ticker.closeTime-w.closedAt)<=90000?
   {weexClosed1mPrice:w.price,weexClosedAt:w.closedAt,weexDirection:w.direction,binanceLastVsWeexClosedBps:round(10000*(ticker.lastPrice/w.price-1)),nonSimultaneous:true}:null;
  return {symbol,status:ticker||book||funding?'OBSERVED':'UNAVAILABLE',ticker,book,funding,comparison};
 });
 return {mode:'V110_BINANCE_CROSS_MARKET_SHADOW',observedAt:now,exchange:'BINANCE_USDM',expected:BINANCE_CRYPTO.length,observed:markets.filter(x=>x.status==='OBSERVED').length,markets,ordersSent:0,changesLiveSignals:false,warning:'Public snapshots only; top-of-book is not full depth, 24h volume is not minute volume, funding is not liquidation data. Comparisons are asynchronous, not executable spreads or validated leading signals.'};
}
export async function collectBinanceContext({fetchImpl=fetch,clock=Date.now,weex=[]}={}){
 const results=await Promise.all(Object.entries(FEEDS).map(async ([name,path])=>{
  try{
   const r=await fetchImpl(HOST+path,{method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(2200),headers:{Accept:'application/json'}});
   if(!r.ok)return [name,{status:'HTTP_'+r.status,rows:[]}];
   if(Number(r.headers?.get?.('content-length')||0)>1000000)throw Error('LIMIT');
   const raw=await r.text();
   if(raw.length>1000000)throw Error('LIMIT');
   const rows=JSON.parse(raw);
   if(!Array.isArray(rows)||rows.length>3000)throw Error('FORMAT');
   return [name,{status:'FETCHED',rows}];
  }catch{return [name,{status:'UNAVAILABLE',rows:[]}]}
 }));
 const out=normalizeBinanceContext(Object.fromEntries(results.map(([k,v])=>[k,v.rows])),clock(),weex);
 return {...out,feeds:Object.fromEntries(results.map(([k,v])=>[k,v.status])),status:out.observed===0?'UNAVAILABLE':out.observed===out.expected&&results.every(([,v])=>v.status==='FETCHED')?'OBSERVED':'PARTIAL'};
}
import {collectSpotStudy} from './spot-absorption-study.mjs';
// Separate SPOT public-only API, explicitly documented by Binance.
// Not a route around a Futures restriction; no Futures fields are fabricated.
const SPOT_HOST='https://data-api.binance.vision';
const SPOT_MAP=Object.freeze(Object.fromEntries(BINANCE_CRYPTO.map(s=>[s,
 s==='1000SHIBUSDT'?['SHIBUSDT',1000]:s==='1000PEPEUSDT'?['PEPEUSDT',1000]:[s,1]])));
async function publicSpotFeed(path,fetchImpl){
 try{
  const r=await fetchImpl(SPOT_HOST+path,{method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(1800),headers:{Accept:'application/json'}});
  if(!r.ok)return {status:'HTTP_'+r.status,rows:[]};
  if(Number(r.headers?.get?.('content-length')||0)>2000000)throw Error('LIMIT');
  const raw=await r.text();
  if(raw.length>2000000)throw Error('LIMIT');
  const rows=JSON.parse(raw);
  if(!Array.isArray(rows)||rows.length>6000)throw Error('FORMAT');
  return {status:'FETCHED',rows};
 }catch{return {status:'UNAVAILABLE',rows:[]}}
}
export function normalizeBinanceSpot(feeds,now,weex=[]){
 const map=rows=>{const out=new Map(),dup=new Set();
  for(const r of rows??[]){if(!Object.values(SPOT_MAP).some(([s])=>s===r?.symbol))continue;
   if(out.has(r.symbol))dup.add(r.symbol);out.set(r.symbol,r);}
  for(const s of dup)out.delete(s);return out;};
 const t=map(feeds.ticker),b=map(feeds.book),fast=map(feeds.fast);
 const markets=BINANCE_CRYPTO.map(symbol=>{
  const [spotSymbol,units]=SPOT_MAP[symbol],tr=t.get(spotSymbol),br=b.get(spotSymbol),fr=fast.get(spotSymbol);
  const p=num(tr?.lastPrice),op=num(tr?.openPrice),qv=num(tr?.quoteVolume);
  const ticker=fresh(tr?.closeTime,now)&&pos(p)&&pos(op)&&finite(qv)&&qv>=0?
   {lastPrice:p,comparablePrice:p*units,change24hPct:round(100*(p/op-1)),quoteVolume24h:qv,closeTime:tr.closeTime}:null;
  const bid=num(br?.bidPrice),ask=num(br?.askPrice),bq=num(br?.bidQty),aq=num(br?.askQty);
  const book=pos(bid)&&pos(ask)&&ask>=bid&&pos(bq)&&pos(aq)?
   {bid,ask,bidQty:bq,askQty:aq,spreadBps:round(10000*(ask-bid)/((bid+ask)/2)),topQuoteImbalancePct:round(100*(bid*bq-ask*aq)/(bid*bq+ask*aq)),receiptAt:now,exchangeTimeVerified:false}:null;
  const fp=num(fr?.lastPrice),fo=num(fr?.openPrice),fv=num(fr?.quoteVolume);
  const rolling=fresh(fr?.closeTime,now)&&Number.isSafeInteger(fr?.openTime)&&fr.closeTime-fr.openTime>=59000&&fr.closeTime-fr.openTime<=121000&&pos(fp)&&pos(fo)&&finite(fv)&&fv>=0?
   {changePct:round(100*(fp/fo-1)),quoteVolume:fv,openTime:fr.openTime,closeTime:fr.closeTime,actualWindowSeconds:Math.round((fr.closeTime-fr.openTime)/1000)}:null;
  const w=weex.find(x=>x.symbol===symbol&&x.exchange==='WEEX')?.timeframes?.[0];
  const comparison=ticker&&w&&fresh(w.closedAt,now)&&pos(w.price)&&Math.abs(ticker.closeTime-w.closedAt)<=90000?
   {weexClosed1mPrice:w.price,weexClosedAt:w.closedAt,weexDirection:w.direction,binanceSpotVsWeexFuturesBps:round(10000*(ticker.comparablePrice/w.price-1)),nonSimultaneous:true,spotVsFutures:true}:null;
  return {symbol,spotSymbol,units,status:ticker||book||rolling?'OBSERVED':'UNAVAILABLE',ticker,book,rolling,funding:null,comparison};
 });
 return {mode:'V110_BINANCE_SPOT_CROSS_MARKET_SHADOW',exchange:'BINANCE_SPOT',observedAt:now,expected:BINANCE_CRYPTO.length,observed:markets.filter(x=>x.status==='OBSERVED').length,markets,ordersSent:0,changesLiveSignals:false,warning:'SPOT only, no funding, futures OI or liquidations. Best quotes have local receipt time only, not exchange event time. Rolling 1m requested window may be up to 2m. Spot/futures asynchronous comparison is not a trade or established lead/lag.'};
}
export async function collectBinanceSpotContext({fetchImpl=fetch,clock=Date.now,weex=[]}={}){
 const [ticker,book]=await Promise.all([
  publicSpotFeed('/api/v3/ticker/24hr?type=MINI',fetchImpl),
  publicSpotFeed('/api/v3/ticker/bookTicker',fetchImpl)]);
 // Discover actual listed spot symbols first. Unknown symbols cannot invalidate
 // the entire batch. No per-symbol retries or probing of restricted endpoints.
 const supported=new Set(ticker.rows.map(x=>x?.symbol));
 const symbols=Object.values(SPOT_MAP).map(([s])=>s).filter(s=>supported.has(s));
 const fast=symbols.length?await publicSpotFeed('/api/v3/ticker?'+new URLSearchParams({symbols:JSON.stringify(symbols),windowSize:'1m',type:'MINI'}),fetchImpl):{status:'NOT_REQUESTED',rows:[]};
 const out=normalizeBinanceSpot({ticker:ticker.rows,book:book.rows,fast:fast.rows},clock(),weex);
 return {...out,feeds:{ticker:ticker.status,book:book.status,rolling:fast.status},status:out.observed===0?'UNAVAILABLE':out.observed===out.expected&&[ticker,book,fast].every(x=>x.status==='FETCHED')?'OBSERVED':'PARTIAL'};
}

export async function readSpotAbsorption(symbol,at,fetchImpl=fetch,includePoc=false){
 if(!BINANCE_CRYPTO.includes(symbol))return null;
 const [spotSymbol,units]=SPOT_MAP[symbol];
 return collectSpotStudy(symbol,spotSymbol,units,at,path=>publicSpotFeed(path,fetchImpl),{includePoc});
}
export async function handleBinanceContext(req,res){
 res.setHeader('Cache-Control','public, s-maxage=60');
 res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
 const market=req.query?.market??'spot';
 if(!['spot','futures'].includes(market))return res.status(400).json({error:'Unsupported Binance market'});
 if(req.query?.study==='absorption'){
  if(market!=='spot'||!BINANCE_CRYPTO.includes(req.query?.symbol))return res.status(400).json({error:'Unsupported study symbol'});
  const data=await readSpotAbsorption(req.query.symbol,Math.floor(Date.now()/60000)*60000,fetch,req.query?.poc==='1');
  return res.status(data?.state==='OBSERVED'?200:503).json(data);
 }
 const data=await (market==='futures'?collectBinanceContext():collectBinanceSpotContext());
 return res.status(data.status==='UNAVAILABLE'?503:200).json(data);
}
