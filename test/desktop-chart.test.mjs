import test from 'node:test';
import assert from 'node:assert/strict';
import handler,{desktopCandles,INTERVALS} from '../api/desktop-chart.mjs';
function fixture(interval){
 const d=INTERVALS[interval],base=Date.UTC(2026,11,1),now=base+125*d+1000;
 const raw=Array.from({length:126},(_,i)=>[base+i*d,'100','101','99','100','10',base+(i+1)*d-1]);
 return {d,base,now,raw};
}
test('all seven intervals use closed contiguous exchange candles and proper EMA warmup',()=>{
 for(const interval of Object.keys(INTERVALS)){
  const {d,base,now,raw}=fixture(interval),r=desktopCandles(raw,interval,now);
  assert.equal(r.chart.length,75);assert.equal(r.candleCloseTime,base+125*d);
  assert.equal(r.chart.at(-1).time,base+124*d);assert.equal(r.chart.at(-1).ema20,100);assert.equal(r.chart.at(-1).ema50,100);
  assert.equal(desktopCandles(raw.filter((_,i)=>i!==80),interval,now),null);
  assert.equal(desktopCandles([...raw,raw[80]],interval,now),null);
  assert.equal(desktopCandles(raw,interval,now+3*d),null);
 }
});
test('read-only chart route rejects invalid symbols, intervals and methods before fetch',async()=>{
 for(const req of [{method:'POST',query:{}},{method:'GET',query:{symbol:'CADUSDT',interval:'1m'}},{method:'GET',query:{symbol:'BTCUSDT',interval:'3h'}},{method:'GET',query:{symbol:'BTCUSDT',interval:['1m','4h']}}]){
  let code;const res={setHeader(){},status(s){code=s;return this},json(){}};
  await handler(req,res,{fetchImpl:()=>assert.fail('unexpected fetch')});
  assert.equal(code,req.method==='POST'?405:400);
 }
});
test('desktop route makes exactly one bounded public WEEX request',async()=>{
 const {now,raw}=fixture('4h');let calls=0,code,body;
 const res={setHeader(){},status(s){code=s;return this},json(b){body=b}};
 await handler({method:'GET',query:{symbol:'BTCUSDT',interval:'4h'}},res,{now,fetchImpl:async url=>{calls++;assert.equal(url,'https://api-contract.weex.com/capi/v3/market/klines?symbol=BTCUSDT&interval=4h&limit=125');return {ok:true,text:async()=>JSON.stringify(raw)}}});
 assert.equal(calls,1);assert.equal(code,200);assert.equal(body.notTrade,true);assert.equal(body.ordersSent,0);assert.equal(body.chart.length,75);
});

test('3m aggregation uses only complete aligned WEEX minutes and preserves unknown flow',async()=>{
 const {aggregateDesktop3m}=await import('../api/desktop-chart.mjs');
 const m=60000,t=Date.UTC(2026,11,1),now=t+7*m+1000;
 const raw=Array.from({length:8},(_,i)=>[t+i*m,100+i,102+i,99+i,101+i,10,t+(i+1)*m-1,0,0,i===4?null:6]);
 const out=aggregateDesktop3m(raw,now);
 assert.equal(out.length,2);
 assert.deepEqual(out[0],[t,100,104,99,103,30,t+3*m-1,null,null,18]);
 assert.equal(out[1][9],null);
 assert.equal(aggregateDesktop3m(raw.filter((_,i)=>i!==1),now).length,1);
 assert.equal(aggregateDesktop3m([...raw,raw[1]],now).length,1);
});
