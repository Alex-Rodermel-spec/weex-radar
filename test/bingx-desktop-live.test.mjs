import test from 'node:test';
import assert from 'node:assert/strict';
import {createBingxLive,parseBingxLive,quoteTint,supportsLive} from '../bingx-desktop-live.mjs';
import {displayRows} from '../desktop-live.mjs';
import {liveContract,tradfiSessionActive} from '../bingx-live-symbols.mjs';
import {DESKTOP_TRADFI} from '../bingx-desktop-markets.mjs';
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


test('captured BingX swap kline array uses top-level symbol and T=open time',()=>{
 const now=1796786760493,start=1796786700000;
 const frame={code:0,dataType:'BTC-USDT@kline_5m',s:'BTC-USDT',data:[{c:'46909.5',o:'46977.0',h:'46983.9',l:'46874.4',v:'38.5005',T:start}]};
 const r=parseBingxLive(frame,'BTCUSDT','5m',now);
 assert.equal(r.kind,'bar');assert.equal(r.bar.time,start);assert.equal(r.bar.close,46909.5);assert.equal(r.bar.at,now);
 assert.equal(parseBingxLive({...frame,s:'ETH-USDT'},'BTCUSDT','5m',now),null);
 assert.equal(parseBingxLive(frame,'ETHUSDT','5m',now),null);
 assert.equal(parseBingxLive(frame,'BTCUSDT','1m',now),null);
 assert.equal(parseBingxLive(frame,'BTCUSDT','5m',start+300000),null);
 assert.equal(parseBingxLive({...frame,data:[...frame.data,...frame.data]},'BTCUSDT','5m',now),null);
});

test('quote tint follows ticks, equal stays stable, symbol and source reset',()=>{
 let s=quoteTint(null,'BTCUSDT','BINGX_WS',{price:100,at:1});assert.equal(s.color,'');
 s=quoteTint(s,'BTCUSDT','BINGX_WS',{price:101,at:2});assert.equal(s.color,'green');
 s=quoteTint(s,'BTCUSDT','BINGX_WS',{price:101,at:3});assert.equal(s.color,'green');
 assert.equal(quoteTint(s,'BTCUSDT','BINGX_WS',{price:99,at:2}),s);
 s=quoteTint(s,'BTCUSDT','BINGX_WS',{price:99,at:4});assert.equal(s.color,'red');
 s=quoteTint(s,'ETHUSDT','BINGX_WS',{price:10,at:5});assert.equal(s.color,'');
 s=quoteTint(s,'ETHUSDT','BINGX_REST',{price:11,at:6});assert.equal(s.color,'');
 assert.equal(quoteTint(s,'ETHUSDT','BINGX_WS',null),null);
});

test('all 25 exact symbols subscribe only selected contract, reject late foreign frames',async()=>{
 const names='BTC ETH XRP ALGO SOL BNB DOGE HYPE 1000SHIB ZEC 1000PEPE ADA LINK SUI AVAX TRX XAUT'.split(' ').map(x=>x+'USDT');
 const now=1796782805000,t=Math.floor(now/300000)*300000,sockets=[];
 const c=createBingxLive({clock:()=>now,makeSocket:()=>{const sent=[];const s={sent,send(x){sent.push(JSON.parse(x))},close(){this.closed=true}};sockets.push(s);return s},decode:async x=>x,onUpdate:()=>{},onStatus:()=>{}});
 for(const symbol of [...names,...Object.keys(DESKTOP_TRADFI)]){assert.ok(supportsLive(symbol));const old=sockets.at(-1);c.start(symbol,'5m');const ws=sockets.at(-1);ws.onopen();const s=liveContract(symbol);assert.deepEqual(ws.sent.map(x=>x.dataType),[s+'@kline_5m',s+'@lastPrice']);assert.equal(c.snapshot().bar,null);assert.equal(c.snapshot().price,null);
 const frame=JSON.stringify({code:0,dataType:s+'@kline_5m',s,data:[{T:t,o:'100',h:'101',l:'99',c:'100',v:'3'}]});
 if(old){assert.equal(old.closed,true);await old.onmessage({data:frame});assert.equal(c.snapshot().bar,null)}
 await ws.onmessage({data:frame});await ws.onmessage({data:JSON.stringify({code:0,dataType:s+'@lastPrice',data:{s,E:now,c:'100'}})});assert.equal(c.snapshot().diagnostic.barUpdates,1);assert.equal(c.snapshot().diagnostic.priceUpdates,1);assert.equal(c.snapshot().symbol,symbol);
 }for(const s of ['KO','AUD','JPY','CADUSDT','__proto__'])assert.equal(supportsLive(s),false);
});

test('TradFi session guard is symbol specific, fails closed at session end or stale schedule',()=>{const t=1796833800000,d={symbol:'XAU',contract:DESKTOP_TRADFI.XAU,marketState:'OPEN',session:'REGULAR',observedAt:t,sessionEnd:t+120000};assert.equal(tradfiSessionActive(d,'XAU',t+1000),true);assert.equal(tradfiSessionActive(d,'XAG',t+1000),false);assert.equal(tradfiSessionActive(d,'XAU',t+91000),false);assert.equal(tradfiSessionActive({...d,sessionEnd:t+1000},'XAU',t+1000),false);assert.equal(tradfiSessionActive({...d,marketState:'MARKET_CLOSED'},'XAU',t+1000),false)});
