import test from 'node:test';
import assert from 'node:assert/strict';
import {pressureBars,pressureSnapshot,pressureReplay,normalizeOpenInterest,handlePressure} from '../lib/pressure-research.mjs';
const m=60000,base=Date.UTC(2026,11,5),now=base+120*m+1000;
const raw=Array.from({length:120},(_,i)=>[base+i*m,'100','101','99','100','10',base+(i+1)*m-1,'1000',10,i%10<5?'4':'7','0']);
test('valid closed taker volume, no duplicate or malformed data',()=>{
 const b=pressureBars(raw,now),s=pressureSnapshot(b);
 assert.equal(b.length,120);assert.equal(s.buy5,70);assert.equal(s.previousBuy5,40);assert.equal(s.deltaPp,30);assert.equal(s.accelerating,true);assert.equal(s.state,'WEAK_PRICE_RESPONSE');
 assert.equal(pressureSnapshot(pressureBars([...raw,raw.at(-1)],now)),null);
 const bad=raw.map(x=>[...x]);bad[119][9]='11';
 assert.equal(pressureBars(bad,now).length,119);
 assert.equal(pressureBars([...raw,[base+120*m,100,101,99,100,10,base+121*m-1,0,0,7]],now).length,120);
});
test('replay fixed anchors and no optimistic fills',()=>{
 const r=pressureReplay(pressureBars(raw,now));
 assert.ok(r.all.anchors>0);assert.ok(r.all.models.flow.n>0);
 assert.equal(r.all.models.flow.horizons[15].meanNetProxyBps,-26);
 assert.equal(r.readyForPromotion,false);assert.equal(r.delayMinutes,1);
});
test('OI validation requires same market and fresh timestamp',()=>{
 assert.deepEqual(normalizeOpenInterest({symbol:'ETHUSDT',openInterest:'100',time:now-1000},'ETHUSDT',now),{contracts:100,at:now-1000});
 assert.equal(normalizeOpenInterest({symbol:'BTCUSDT',openInterest:'100',time:now},'ETHUSDT',now),null);
 assert.equal(normalizeOpenInterest({symbol:'ETHUSDT',openInterest:'100',time:now-130000},'ETHUSDT',now),null);
});
test('OI outage is unknown, not invented or used to block flow data',async()=>{
 const fetchImpl=async url=>url.includes('openInterest')?{ok:false}:{ok:true,text:async()=>JSON.stringify(raw)};
 let status,body;
 const res={setHeader(){},status(s){status=s;return this},json(b){body=b;return this}};
 await handlePressure({method:'GET',query:{symbol:'ETHUSDT'}},res,['ETHUSDT'],{fetchImpl,clock:()=>now});
 assert.equal(status,200);assert.equal(body.openInterest,null);assert.equal(body.liquidations,null);assert.equal(body.notTrade,true);assert.equal(body.ordersSent,0);
});
