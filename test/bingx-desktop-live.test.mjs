import test from 'node:test';
import assert from 'node:assert/strict';
import {createBingxLive,parseBingxLive} from '../bingx-desktop-live.mjs';
import {displayRows} from '../desktop-live.mjs';
import {matchEarlyRadar} from '../lib/bingx-early-lead.mjs';
test('BingX live BTC ETH BTC, stale and late decoded packets, disconnect preserves closed history',async()=>{
 let now=1796782805000;const t=Math.floor(now/300000)*300000,sockets=[],updates=[];
 const c=createBingxLive({clock:()=>now,makeSocket:()=>{const s={send(){},close(){}};sockets.push(s);return s},decode:async x=>x,onUpdate:(b,p)=>updates.push([b,p]),onStatus:()=>{}});
 const msg=(s,p)=>JSON.stringify({dataType:s+'@kline_5m',data:{s,K:{t,T:t+299999,o:p,h:p+1,l:p-1,c:p,v:1}}});
 const price=(s,p)=>JSON.stringify({dataType:s+'@lastPrice',data:{s,c:p,E:now,e:'lastPriceUpdate'}});
 c.start('BTCUSDT','5m');const b=sockets.at(-1);await b.onmessage({data:msg('BTC-USDT',100)});await b.onmessage({data:price('BTC-USDT',100)});assert.equal(c.snapshot().bar.close,100);
 c.start('ETHUSDT','5m');const e=sockets.at(-1);assert.equal(c.snapshot().bar,null);await b.onmessage({data:msg('BTC-USDT',999)});await e.onmessage({data:msg('BTC-USDT',999)});assert.equal(c.snapshot().bar,null);await e.onmessage({data:msg('ETH-USDT',10)});assert.equal(c.snapshot().bar.close,10);
 c.start('BTCUSDT','5m');const b2=sockets.at(-1);await e.onmessage({data:msg('ETH-USDT',999)});assert.equal(c.snapshot().bar,null);await b2.onmessage({data:msg('BTC-USDT',101)});await b2.onmessage({data:price('BTC-USDT',101)});const closed=[{time:t-300000,close:99}];assert.equal(displayRows(closed,c.snapshot().bar,'5m',now).length,2);
 now+=16000;assert.equal(c.snapshot().bar,null);assert.equal(c.snapshot().price,null);b2.onerror();assert.deepEqual(displayRows(closed,c.snapshot().bar,'5m',now),closed);
 assert.equal(parseBingxLive(JSON.parse(msg('BTC-USDT',100)),'ETHUSDT','5m',now),null);
});
test('EARLY replay counts 60s matched, unconfirmed, pending, missed separately',()=>{
 const r=matchEarlyRadar([{at:0,direction:'LONG'},{at:60000,direction:'SHORT'},{at:1900000,direction:'LONG'}],[{at:60000,direction:'LONG'},{at:1000000,direction:'LONG'}],0,2000000);
 assert.equal(r.matched60,1);assert.equal(r.unconfirmed,1);assert.equal(r.pending,1);assert.equal(r.missed,1);
});

test('Swap lastPrice accepts exchange T or E timestamp',()=>{const now=1796782805000;const m={code:0,dataType:'BTC-USDT@lastPrice',data:{e:'lastPriceUpdate',E:now,s:'BTC-USDT',c:'47069.1'}};assert.equal(parseBingxLive(m,'BTCUSDT','5m',now).price,47069.1);delete m.data.E;m.data.T=now;assert.equal(parseBingxLive(m,'BTCUSDT','5m',now).price,47069.1);delete m.data.T;assert.equal(parseBingxLive(m,'BTCUSDT','5m',now),null)});
