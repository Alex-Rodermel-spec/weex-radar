import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeTicker24h,tickerDisplay} from '../desktop-ticker.mjs';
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
