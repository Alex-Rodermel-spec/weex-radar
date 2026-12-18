import test from 'node:test';
import assert from 'node:assert/strict';
import {priceAggregate,bingxTimer,normalizeCandles,priceChoch} from '../api/bingx-market-preview.mjs';
import {dynamicEntryPlan} from '../lib/dynamic-entry-plan.mjs';
const M=60000,at=1800000000000;
const bar=t=>({t,o:100,h:102,l:99,c:101,v:10,b:null});
test('BingX price aggregation never invents executed flow',()=>{
 const a=Array.from({length:20},(_,i)=>bar(at-(20-i)*M));
 const b=priceAggregate(a,1,5,at,4);
 assert.equal(b.length,4);assert.equal(b[0].b,null);assert.equal(b[0].v,50);
 assert.equal(priceAggregate(a.slice(1),1,5,at,4),null);
 assert.equal(priceAggregate([...a,a[0]],1,5,at,4),null);
});
test('default WEEX timer still fails closed on absent taker volume',()=>{
 const a=Array.from({length:20},(_,i)=>bar(at-(20-i)*M));
 const row={at:at+2000,live:{time:at},mtf:{frames:{5:{end:at,dir:1}}},closedBars:a};
 assert.equal(dynamicEntryPlan(row,at+2000).reason,'MISSING_CLOSED_5M_BARS');
 const b=dynamicEntryPlan(row,at+2000,{aggregate:priceAggregate,costBps:26});
 assert.equal(b.state,'WAIT_TRIGGER');assert.equal(b.context.pressure,null);assert.equal(b.tradeReady,false);
});
test('open candles and duplicates are not accepted as closed evidence',()=>{
 const x=t=>({time:t,open:'100',high:'102',low:'99',close:'101',volume:'10'});
 const r=normalizeCandles([x(at-M),x(at-M),x(at)],'1m',at);
 assert.equal(r.bars.length,0);assert.equal(r.open,1);
});
test('CHoCH has no result for missing history',()=>{
 assert.equal(priceChoch([],5,at,1).reason,'HISTORY_MISSING');
});
