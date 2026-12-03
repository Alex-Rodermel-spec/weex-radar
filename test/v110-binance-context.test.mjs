import test from 'node:test';
import assert from 'node:assert/strict';
import {BINANCE_CRYPTO,normalizeBinanceContext,collectBinanceContext,normalizeBinanceSpot,collectBinanceSpotContext} from '../lib/v110-binance-context.mjs';
const now=Date.UTC(2026,11,3,14,30);
const symbol='ALGOUSDT';
const ticker={symbol,lastPrice:'0.105',priceChangePercent:'25',quoteVolume:'1000000',closeTime:now-1000};
const book={symbol,bidPrice:'0.1049',askPrice:'0.1051',bidQty:'500',askQty:'200',time:now-1000};
const mark={symbol,markPrice:'0.105',indexPrice:'0.104',lastFundingRate:'-0.0001',time:now-1000};
test('only mapped crypto assets, fresh independent values and asynchronous WEEX comparison',()=>{
 const r=normalizeBinanceContext({ticker:[ticker],book:[book],mark:[mark]},now,[{symbol,exchange:'WEEX',timeframes:[{price:0.104,closedAt:now-2000,direction:'LONG_BIAS'}]}]);
 const a=r.markets.find(x=>x.symbol===symbol);
 assert.equal(BINANCE_CRYPTO.length,16);assert.equal(r.observed,1);
 assert.equal(a.ticker.change24hPct,25);assert.equal(a.funding.fundingRatePct,-0.01);
 assert.ok(a.book.topQuoteImbalancePct>0);assert.equal(a.comparison.nonSimultaneous,true);
 assert.equal(r.changesLiveSignals,false);assert.equal(r.ordersSent,0);
 assert.equal(r.markets.filter(x=>x.status==='UNAVAILABLE').length,15);
});
test('stale future crossed malformed duplicate and unmatched data fail closed',()=>{
 const r=normalizeBinanceContext({ticker:[ticker,ticker,{...ticker,symbol:'UNKNOWN'}],book:[{...book,bidPrice:'0.11'}],mark:[{...mark,time:now+3000}]},now);
 assert.equal(r.observed,0);
 const s=normalizeBinanceContext({ticker:[{...ticker,closeTime:now-120001}],book:[{...book,bidQty:null}],mark:[{...mark,lastFundingRate:null}]},now);
 assert.equal(s.observed,0);
});
test('exactly three public GET requests, restricted endpoint is not bypassed',async()=>{
 const calls=[];
 const r=await collectBinanceContext({clock:()=>now,fetchImpl:async(url,opts)=>{
  calls.push([url,opts.method]);
  if(url.endsWith('/24hr'))return {ok:true,text:async()=>JSON.stringify([ticker])};
  return {ok:false,status:451};
 }});
 assert.equal(calls.length,3);assert.ok(calls.every(([u,m])=>u.startsWith('https://fapi.binance.com/')&&m==='GET'));
 assert.equal(r.status,'PARTIAL');assert.equal(r.feeds.book,'HTTP_451');assert.equal(r.observed,1);
 const unavailable=await collectBinanceContext({clock:()=>now,fetchImpl:async()=>({ok:false,status:451})});
 assert.equal(unavailable.status,'UNAVAILABLE');assert.equal(unavailable.observed,0);
});

test('spot data is explicitly distinct from futures and multiplier tokens normalized',()=>{
 const symbol='SHIBUSDT',row={symbol,lastPrice:'0.00001',openPrice:'0.000009',quoteVolume:'50000',closeTime:now-1000};
 const b={symbol,bidPrice:'0.0000099',askPrice:'0.0000101',bidQty:'50000',askQty:'20000'};
 const r=normalizeBinanceSpot({ticker:[row],book:[b],fast:[{...row,openTime:now-91000}]},now,[{symbol:'1000SHIBUSDT',exchange:'WEEX',timeframes:[{price:0.01,closedAt:now-2000,direction:'LONG_BIAS'}]}]);
 const a=r.markets.find(x=>x.symbol==='1000SHIBUSDT');
 assert.equal(r.exchange,'BINANCE_SPOT');assert.equal(a.units,1000);assert.equal(a.ticker.comparablePrice,0.01);assert.equal(a.rolling.actualWindowSeconds,90);
 assert.equal(a.funding,null);assert.equal(a.book.exchangeTimeVerified,false);assert.equal(a.comparison.spotVsFutures,true);
});
test('spot uses documented public API only and discovers listed symbols before rolling batch',async()=>{
 const calls=[];const r=await collectBinanceSpotContext({clock:()=>now,fetchImpl:async(url,opts)=>{
  calls.push([url,opts.method]);
  if(url.includes('24hr'))return {ok:true,text:async()=>JSON.stringify([{...ticker,openPrice:'0.1'}])};
  if(url.includes('bookTicker'))return {ok:true,text:async()=>JSON.stringify([book])};
  assert.deepEqual(JSON.parse(new URL(url).searchParams.get('symbols')),['ALGOUSDT']);
  return {ok:true,text:async()=>JSON.stringify([{...ticker,openPrice:'0.104',openTime:now-91000}])};
 }});
 assert.equal(calls.length,3);assert.ok(calls.every(([u,m])=>u.startsWith('https://data-api.binance.vision/')&&m==='GET'));
 assert.equal(r.observed,1);assert.equal(r.status,'PARTIAL');assert.equal(r.markets.find(x=>x.symbol==='ALGOUSDT').funding,null);
});
