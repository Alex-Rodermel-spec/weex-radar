import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeTicker24h,tickerDisplay,parseTickerMessage,candleTicker24h} from '../desktop-ticker.mjs';
import handler from '../api/desktop-chart.mjs';
const now=1797021300000;
const row={symbol:'EURUSDT',openPrice:'1.07',lastPrice:'1.0794',closeTime:now,priceChangePercent:'0.008785'};
test('24h uses actual rolling reference independent of chart and ratio units',()=>{
 const t=normalizeTicker24h([row],'EURUSDT',now);assert.ok(Math.abs(t.changePct-0.8785046728972)<1e-10);
 assert.deepEqual(tickerDisplay(t,'EURUSDT',now),{text:'24ч +0,88%',tone:'green',at:now});
 const down=normalizeTicker24h({data:[{...row,lastPrice:'1.06'}]},'EURUSDT',now);
 assert.equal(tickerDisplay(down,'EURUSDT',now).tone,'red');
});
test('stale, malformed, missing, duplicate and wrong-symbol values are not zero',()=>{
 for(const r of [[{...row,closeTime:now-180001}],[{...row,openPrice:''}],[{...row,lastPrice:0}],[row,row],[{...row,symbol:'BTCUSDT'}]])assert.equal(normalizeTicker24h(r,'EURUSDT',now),null);
 const t=normalizeTicker24h([row],'EURUSDT',now);
 assert.equal(tickerDisplay(t,'BTCUSDT',now).text,'24ч —');assert.equal(tickerDisplay(t,'EURUSDT',now+180001).text,'24ч —');
});
test('ticker route uses only public market data and preserves independent chart API',async()=>{
 const result={};const res={setHeader(){},status(s){result.status=s;return this;},json(v){result.body=v;return this;}};
 const fetchImpl=async(url)=>{assert.equal(url,'https://api-contract.weex.com/capi/v3/market/ticker/24hr?symbol=EURUSDT');return {ok:true,headers:new Headers(),text:async()=>JSON.stringify([row])};};
 await handler({method:'GET',query:{symbol:'EURUSDT',interval:'1m',ticker:'1'}},res,{fetchImpl,now});
 assert.equal(result.status,200);assert.equal(result.body.ordersSent,0);assert.equal(result.body.ticker.symbol,'EURUSDT');
 await handler({method:'GET',query:{symbol:'EURUSDT',interval:'1m',ticker:'1'}},res,{fetchImpl,now:now+180001});assert.equal(result.status,503);assert.equal(result.body.available,false);
});

test('WS ticker uses same-symbol actual event time and rolling prices',()=>{
 const m={e:'ticker',s:'EURUSDT',E:now,d:[{o:'1.07',c:'1.0794',P:'0.88',C:now+600000}]};
 assert.equal(tickerDisplay(parseTickerMessage(m,'EURUSDT',now),'EURUSDT',now).text,'24ч +0,88%');
 assert.equal(parseTickerMessage(m,'BTCUSDT',now),null);
 assert.equal(parseTickerMessage({...m,E:now-180001},'EURUSDT',now),null);
});
const M=300000,D=86400000,end=Math.floor((now-1000)/M)*M;
const bars=Array.from({length:289},(_,i)=>{const t=end-D-M+i*M,c=100+i/288;return [t,c,c,c,c,10,t+M-1];});
test('fallback uses exactly 24h of closed 5m prices, rejects holes and future values',()=>{
 const t=candleTicker24h(bars,'BTCUSDT',now);
 assert.ok(Math.abs(t.changePct-1)<1e-10);
 assert.equal(tickerDisplay(t,'BTCUSDT',now).text,'24ч (5М) +1,00%');
 assert.equal(candleTicker24h(bars.slice(1),'BTCUSDT',now),null);
 assert.equal(candleTicker24h(bars.filter((_,i)=>i!==100),'BTCUSDT',now),null);
 assert.equal(candleTicker24h([...bars,bars[5]],'BTCUSDT',now),null);
});
test('live route falls back only to verified closed 24h path on failed official ticker',async()=>{
 const result={},urls=[];const res={setHeader(){},status(s){result.status=s;return this;},json(v){result.body=v;return this;}};
 const fetchImpl=async url=>{urls.push(url);return url.includes('ticker/24hr')?{ok:false,status:404}:{ok:true,headers:new Headers(),text:async()=>JSON.stringify(bars)};};
 await handler({method:'GET',query:{symbol:'BTCUSDT',interval:'1m',ticker:'1'}},res,{fetchImpl,now});
 assert.equal(result.status,200);assert.equal(result.body.ticker.source,'WEEX_24H_CLOSED_5M');assert.equal(result.body.primaryFailure,'HTTP_404');assert.equal(urls.length,2);
});
