import test from 'node:test';
import assert from 'node:assert/strict';
import {createBingxPaper,paperRow,aggregateBingxPaper} from '../bingx-paper-scenario.mjs';
const m=60000,t=1800000000000;
const old=Array.from({length:20},(_,i)=>({t:t-(20-i)*m,o:100,h:101,l:99,c:100,v:10}));
const candle=(j,o=101.2,h=102,l=101,c=101.4)=>({t:t+j*m,o,h,l,c,v:10});
function packet(n,extra=[],d=1,symbol='BTCUSDT'){
 const at=t+n*m,flip=b=>({...b,o:200-b.o,c:200-b.c,h:200-b.l,l:200-b.h});
 const bars=[...old,...extra].slice(-45).map(b=>d===1?{...b}:flip(b));
 return {exchange:'BingX',symbol,notTrade:true,observedAt:at+1000,closedAt:at,displayFrameSource:'BINGX_CLOSED_PRICE_ONLY',evidence:{closedOnly:true,sameExchangeTimeframeCloseMatched:true},paperClosedMinutes:{exchange:'BingX',symbol,through:at,bars},displayFrames:{5:{end:Math.floor(at/(5*m))*5*m,dir:d},15:{end:Math.floor(at/(15*m))*15*m,dir:d}}};
}
const mem=()=>{const x=new Map();return {getItem:k=>x.get(k),setItem:(k,v)=>x.set(k,v)}};
for(const dir of [1,-1])test('BingX paper entry persists through reload and tracks goals '+dir,()=>{
 const s=mem();let p=createBingxPaper(s),bars=[];
 let step=(j)=>{let b=packet(j,bars,dir);assert.equal(p.update(b,'BTCUSDT',b.observedAt+1),true);return p.view('BTCUSDT',b.observedAt+1);};
 const a=step(0),start=a.scenario.entry,stop=a.scenario.stop;
 assert.equal(a.state,'WAIT_TRIGGER');
 bars.push(candle(0,100.5,102,100,101.4));assert.equal(step(1).state,'WAIT_ENTRY');
 bars.push(candle(1),candle(2));assert.equal(step(3).state,'WAIT_ENTRY');
 p=createBingxPaper(s);assert.equal(step(3).state,'WAIT_ENTRY');assert.equal(p.view('ETHUSDT',t+3*m+1001),null);
 bars.push(candle(3));const f=step(4);assert.equal(f.state,'ACTIVE');assert.equal(f.scenario.paperEntry,dir===1?101.2:98.8);
 bars.push(candle(4));let b=step(5);assert.equal(b.scenario.entry,start);assert.equal(b.scenario.stop,stop);assert.equal(b.stats.entered,1);
 bars.push(candle(5,102,106,101.1,105));b=step(6);assert.equal(b.state,'EXIT');assert.equal(b.scenario.tp1Reached,true);assert.ok(b.scenario.netBps>0);
 for(let i=6;i<33;i++)bars.push(candle(i));b=step(33);assert.equal(b.state,'COMPLETE');assert.equal(b.stats.entered,1);assert.equal(b.lastOutcome.exit,b.scenario.take2);assert.equal(b.tradeReady,false);assert.equal(b.ordersSent,0);
});
test('Reject cross-exchange/cross-symbol, stale, duplicate or unclosed evidence',()=>{
 const n=packet(0),now=t+2000;assert.ok(paperRow(n,'BTCUSDT',now));
 assert.equal(paperRow({...n,exchange:'WEEX'},'BTCUSDT',now),null);
 assert.equal(paperRow(n,'ETHUSDT',now),null);
 assert.equal(paperRow(n,'BTCUSDT',now+11000),null);
 n.paperClosedMinutes.bars[5].t=n.paperClosedMinutes.bars[4].t;
 assert.equal(paperRow(n,'BTCUSDT',now),null);
 assert.equal(aggregateBingxPaper(n.paperClosedMinutes.bars,1,5,t),null);
});
test('New device does not invent an earlier fill; offline gap cancels before trigger',()=>{
 const p=createBingxPaper(mem()),a=packet(0);assert.ok(p.update(a,'BTCUSDT',a.observedAt));
 const z=packet(2,[candle(0),candle(1)]);assert.ok(p.update(z,'BTCUSDT',z.observedAt));
 const v=p.view('BTCUSDT',z.observedAt);
 assert.equal(v.state,'CANCELLED');assert.equal(v.stats.entered,0);assert.equal(v.scenario.reason,'OBSERVATION_GAP');
});
