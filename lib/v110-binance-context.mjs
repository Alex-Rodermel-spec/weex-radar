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
export async function handleBinanceContext(req,res){
 res.setHeader('Cache-Control','public, s-maxage=60');
 res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
 const data=await collectBinanceContext();
 return res.status(data.status==='UNAVAILABLE'?503:200).json(data);
}
