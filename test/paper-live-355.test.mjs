import test from 'node:test';import assert from 'node:assert/strict';
import {livePaperView,createPaperLiveFeed} from '../paper-live-view.mjs';
const t=1800000000000,now=t+2000;
const pos=(id,symbol,d=1)=>({id,symbol,d,entryAt:t-60000,entryPrice:100,notional:50,cost:30,mark:100,markNetBeforeFunding:-.15,stop:d===1?98:102,target:d===1?104:96});
const data=(positions=[pos('a','BTCUSDT')])=>({state:'FRESH',completedAt:t,unifiedPilot:{policy:'weex-unified-paper-347-v1',notTrade:true,ordersSent:0,initial:250,balanceBeforeFunding:249,equityBeforeFunding:249-positions.length*.15,positions}});
const quote=(symbol,price,source='WS',at=now)=>({symbol,price,source,at});
test('LIVE PnL uses actual notional and costs for both directions, no ledger mutation',()=>{
 const d=data([pos('a','BTCUSDT'),pos('b','ETHUSDT',-1)]),before=JSON.stringify(d),q=new Map([['BTCUSDT',quote('BTCUSDT',102)],['ETHUSDT',quote('ETHUSDT',98)]]);
 const v=livePaperView(d,q,now);assert.equal(v.state,'LIVE');assert.equal(v.liveCount,2);assert.ok(Math.abs(v.net-1.7)<1e-8);assert.ok(Math.abs(v.equity-250.7)<1e-8);assert.equal(JSON.stringify(d),before);
});
test('partial, stale, future and wrong symbol quotes cannot masquerade as full LIVE',()=>{
 const d=data([pos('a','BTCUSDT'),pos('b','ETHUSDT')]),q=new Map([['BTCUSDT',quote('BTCUSDT',101)],['ETHUSDT',quote('BTCUSDT',105)]]);
 const v=livePaperView(d,q,now);assert.equal(v.state,'PARTIAL');assert.equal(v.equity,d.unifiedPilot.equityBeforeFunding);assert.equal(v.positions[1].source,'SNAPSHOT');
 assert.equal(livePaperView(d,q,now+13000).state,'SNAPSHOT');assert.equal(livePaperView(d,q,t+181000).state,'STALE_SNAPSHOT');
 q.set('BTCUSDT',quote('BTCUSDT',105,'WS',now+5000));assert.equal(livePaperView(d,q,now).liveCount,0);
});
test('touching TP or SL is display only, no close, old quote before entry rejected',()=>{
 const d=data(),q=new Map([['BTCUSDT',quote('BTCUSDT',104)]]);assert.equal(livePaperView(d,q,now).positions[0].level,'TP');assert.equal(d.unifiedPilot.positions.length,1);
 q.set('BTCUSDT',quote('BTCUSDT',97));assert.equal(livePaperView(d,q,now).positions[0].level,'SL');
 q.set('BTCUSDT',quote('BTCUSDT',97,'WS',t-61000));assert.equal(livePaperView(d,q,now).positions[0].source,'SNAPSHOT');
});
test('one multi-symbol socket, wrong and obsolete events ignored; stop closes feed',async()=>{
 const sockets=[],requests=[];let v;class Socket{constructor(url){this.url=url;sockets.push(this);}send(s){this.sent=JSON.parse(s);}close(){this.closed=true;}}
 const f=createPaperLiveFeed({Socket,clock:()=>now,fetchImpl:async(url)=>{requests.push(url);return {ok:false};},paint:x=>v=x});
 f.setSnapshot(data([pos('a','BTCUSDT'),pos('b','ETHUSDT')]));assert.equal(sockets.length,0);
 f.setEnabled(true);assert.equal(sockets.length,1);const s=sockets[0];s.onopen();assert.deepEqual(s.sent.params,['BTCUSDT@kline_1m_LAST_PRICE','ETHUSDT@kline_1m_LAST_PRICE']);
 const packet=symbol=>({data:JSON.stringify({e:'kline',s:symbol,p:'LAST_PRICE',E:now,d:[{s:symbol,i:'1m',t,T:t+60000-1,o:100,h:102,l:99,c:101,v:2,V:1}]})});
 s.onmessage(packet('ADAUSDT'));assert.equal(v.liveCount,0);s.onmessage(packet('BTCUSDT'));assert.equal(v.liveCount,1);const old=s.onmessage;
 f.setSnapshot(data([pos('b','ETHUSDT')]));assert.equal(s.closed,true);old(packet('BTCUSDT'));assert.equal(v.liveCount,0);assert.equal(sockets.length,2);
 f.stop();assert.equal(sockets[1].closed,true);await Promise.resolve();assert.ok(requests.every(x=>x.startsWith('/api/desktop-chart?live=1')));
});
test('REST fallback is per-symbol and delayed responses cannot repaint removed positions',async()=>{
 let v,resolve;const f=createPaperLiveFeed({Socket:null,clock:()=>now,fetchImpl:()=>new Promise(r=>resolve=r),paint:x=>v=x});
 f.setSnapshot(data());f.setEnabled(true);const old=resolve;f.setSnapshot(data([]));
 old({ok:true,json:async()=>({symbol:'BTCUSDT',interval:'1m',available:true,notTrade:true,ordersSent:0,live:{time:t,at:now,forming:true,source:'REST',close:105}})});
 await Promise.resolve();await Promise.resolve();assert.equal(v.state,'NO_POSITIONS');f.stop();
});
