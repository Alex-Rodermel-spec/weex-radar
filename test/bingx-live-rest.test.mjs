import test from 'node:test';
import assert from 'node:assert/strict';
import {buildLiveRest} from '../bingx-live-rest.mjs';
const now=1796784605000,t=Math.floor(now/300000)*300000,symbol='BTCUSDT',interval='5m',raw=[{time:t,open:'100',high:'102',low:'99',close:'101',volume:'3'}],quote={symbol:'BTC-USDT',price:'101.5',time:now-50};
test('BingX REST current candle and independently timestamped price only',()=>{const x=buildLiveRest({symbol,interval,raw,quote,observedAt:now});assert.equal(x.bar.close,101);assert.equal(x.price.price,101.5);assert.equal(x.signalPermission,false);assert.equal(x.bar.forming,true);assert.throws(()=>buildLiveRest({symbol,interval,raw:[{...raw[0],time:t-300000}],quote,observedAt:now}),/OPEN_CANDLE/);assert.throws(()=>buildLiveRest({symbol,interval,raw,quote:{...quote,symbol:'ETH-USDT'},observedAt:now}),/LIVE_PRICE/);assert.throws(()=>buildLiveRest({symbol,interval,raw,quote:{...quote,time:now-16000},observedAt:now}),/LIVE_PRICE/)});
