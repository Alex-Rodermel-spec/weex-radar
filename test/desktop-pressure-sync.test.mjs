import test from 'node:test';
import assert from 'node:assert/strict';
import {candlePressure,pressureDelta,synchronizedPressure} from '../desktop-pressure-sync.mjs';
const t=1800000000000,d=300000,now=t+12000;
const b={time:t-d,open:100,close:101,volume:100,takerBuyVolume:20};
const l={time:t,open:101,close:100,volume:100,takerBuyVolume:80,at:t+10000,source:'REST',forming:true};
test('same candle divergence is not data mismatch; separates rolling context',()=>{
 const p=synchronizedPressure([b],l,'5m',now);
 assert.equal(p.closed.state,'OPPOSED');assert.equal(p.closed.end,t);
 assert.equal(p.current.state,'OPPOSED');assert.equal(p.current.start,t);
 assert.equal(synchronizedPressure([b],l,'5m',now,false).current,null);
 assert.equal(synchronizedPressure([{...b,time:t-2*d}],l,'5m',now).current,null);
 assert.equal(candlePressure({...b,takerBuyVolume:null},'5m',now),null);
 assert.equal(candlePressure({...b,takerBuyVolume:101},'5m',now),null);
 assert.equal(candlePressure(l,'5m',now),null);
});
test('incremental flow uses only same candle and same feed; rejects resets and stale',()=>{
 const prev={...l,at:t+5000,volume:80,takerBuyVolume:70,close:101};
 const p=pressureDelta(prev,l,'5m',now);
 assert.equal(p.buy,50);assert.equal(p.volumePerSecond,4);
 assert.equal(pressureDelta({...prev,source:'WS'},l,'5m',now),null);
 assert.equal(pressureDelta({...prev,takerBuyVolume:60,volume:90},l,'5m',now),null);
 assert.equal(pressureDelta(prev,l,'5m',now+20000),null);
});
