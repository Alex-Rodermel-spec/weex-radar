import test from 'node:test';
import assert from 'node:assert/strict';
import {completedForecastBars} from '../lib/standalone-forecast.mjs';
import {replayFilterOutcomes,handleForecastFilterReplay,FILTER_REPLAY_POLICY,actualForecastGate,continuationShadow,replayExtendedFilterAudit,isolatedGateAudit,signedStrength,replayStrengthAudit}
 from '../lib/forecast-filter-replay.mjs';
const MIN=60_000,FIVE=5*MIN;
const now=Date.UTC(2026,10,12,16,37,30);
function raw(step){
 const end=Math.floor(now/step)*step;
 return Array.from({length:125},(_,i)=>{
  const time=end-(125-i)*step;
  const close=100-(125-i-1)*step/MIN*.012;
  const open=close-.004;
  return [time,open,close+.018,open-.018,close,150+i%5];
 });
}
function res(){
 return {code:0,body:null,headers:{},setHeader(k,v){this.headers[k]=v;return this},
  status(v){this.code=v;return this},json(v){this.body=v;return this}};
}
test('closed WEEX 1m and 5m replay: matched future 5/15/30m assessments for four variants',()=>{
 const one=completedForecastBars(raw(MIN),MIN,now);
 const five=completedForecastBars(raw(FIVE),FIVE,now);
 assert.equal(one.length,125);
 assert.equal(five.length,125);
 const q=replayFilterOutcomes(one,five,{symbol:'BTCUSDT',now});
 assert.equal(q.available,true);
 assert.equal(q.group,'MAJOR_CRYPTO');
 assert.ok(q.snapshots>0&&q.snapshots<=10);
 assert.equal(q.ordersSent,0);
 assert.equal(q.noLookahead,true);
 for(const k of ['live','emaRsi','emaBollinger','fiveMinutePriority','v5','actualGates','continuationShadow']){
  const m=q.models[k];
  assert.equal(m.totalSnapshots,q.snapshots);
  assert.equal(m.at30m.observed,m.candidates);
  assert.ok(m.at5m.favorablePct===null||m.at5m.favorablePct>=0);
  assert.equal(m.at15m.observed,m.candidates);
  assert.ok(m.firstFavorable10bps.reached<=m.candidates);
 }
 assert.equal(FILTER_REPLAY_POLICY.maxMarketRequestsPerCall,2);
 assert.equal(FILTER_REPLAY_POLICY.ordersSent,0);
 assert.equal(q.models.v5.totalSnapshots,q.snapshots);
 assert.equal(q.models.v5.at5m.observed,q.models.v5.candidates);
});
test('incomplete or unsupported history cannot produce fictional backtest wins',()=>{
 const one=completedForecastBars(raw(MIN),MIN,now);
 const five=completedForecastBars(raw(FIVE),FIVE,now);
 assert.equal(replayFilterOutcomes(one.slice(-50),five,{symbol:'BTCUSDT',now}).available,false);
 assert.equal(replayFilterOutcomes(one,five,{symbol:'NOTAREALMARKET',now}).available,false);
});
test('route is GET-only, validates WEEX symbol, fetches only two public candle intervals',async()=>{
 const requests=[];
 const fetchImpl=async url=>{
  requests.push(String(url));
  return {ok:true,headers:{get:()=>null},
   text:async()=>JSON.stringify(raw(url.includes('interval=1m')?MIN:FIVE))};
 };
 const response=res();
 await handleForecastFilterReplay({method:'GET',query:{symbol:'XAUUSDT'}},
  response,['XAUUSDT'],{fetchImpl,now});
 assert.equal(response.code,200,JSON.stringify(response.body).slice(0,300));
 assert.equal(response.body.group,'METALS');
 assert.equal(response.body.available,true);
 assert.equal(response.body.ordersSent,0);
 assert.equal(response.headers['Cache-Control'],'no-store');
 assert.equal(requests.length,2);
 assert.ok(requests.every(x=>x.startsWith('https://api-contract.weex.com/')&&
  x.includes('/market/klines?')&&x.includes('limit=125')));
 const deny=res();
 await handleForecastFilterReplay({method:'GET',query:{symbol:'INVALID'}},
  deny,['XAUUSDT'],{fetchImpl,now});
 assert.equal(deny.code,400);
 assert.equal(requests.length,2);
 const post=res();
 await handleForecastFilterReplay({method:'POST',query:{symbol:'XAUUSDT'}},
  post,['XAUUSDT'],{fetchImpl,now});
 assert.equal(post.code,405);
 assert.equal(requests.length,2);
});

test('actual replay cannot turn mere alignment into delivery approval',()=>{
 assert.equal(actualForecastGate({},now),'MIXED_OR_INVALID_CONTEXT');
 const q=replayFilterOutcomes(completedForecastBars(raw(MIN),MIN,now),completedForecastBars(raw(FIVE),FIVE,now),{symbol:'BTCUSDT',now});
 assert.equal(Object.values(q.gateReasons).reduce((a,b)=>a+b,0),q.snapshots);
 assert.equal(q.models.actualGates.candidates,q.gateReasons.PRECISION_CANDIDATE??0);
 assert.ok(q.models.continuationShadow.candidates<=q.snapshots-q.models.actualGates.candidates);
});
test('continuation hypothesis recognizes symmetric retreat and recovery, rejects chase and gaps',()=>{
 for(const sign of [1,-1]){
  const direction=sign===1?'LONG_BIAS':'SHORT_BIAS';
  const bars=[0,1,0.8,0,0.3,0.6].map((x,i)=>({close:100+sign*x,closeTime:now-(5-i)*MIN}));
  const d={timeframes:[{direction,atr14:1,relativeVolume:1,closedAt:now},{direction},{direction}]};
  assert.equal(continuationShadow(d,bars),direction);
  assert.equal(continuationShadow(d,[...bars.slice(0,5),{...bars[5],close:100+sign*3}]),'MIXED');
  assert.equal(continuationShadow(d,bars.filter((_,i)=>i!==2)),'MIXED');
  assert.equal(continuationShadow({...d,timeframes:[{...d.timeframes[0],relativeVolume:0.1},...d.timeframes.slice(1)]},bars),'MIXED');
 }
});


test('extended audit uses fixed 30m anchors, costs and identical baseline admission',async()=>{
 const raw500=step=>{
  const end=Math.floor(now/step)*step;
  return Array.from({length:500},(_,i)=>{
   const t=end-(500-i)*step,close=100-(500-i-1)*step/MIN*.002;
   return [t,close-.001,close+.01,close-.011,close,150+i%5];
  });
 };
 const one=completedForecastBars(raw500(MIN),MIN,now),five=completedForecastBars(raw500(FIVE),FIVE,now);
 const q=replayExtendedFilterAudit(one,five,{symbol:'BTCUSDT',now});
 assert.equal(q.available,true);
 assert.ok(q.snapshots>=8&&q.snapshots<=13);
 assert.equal(Object.values(q.gateReasons).reduce((a,b)=>a+b,0),q.snapshots);
 assert.equal(q.all.baseline.n,q.gateReasons.PRECISION_CANDIDATE??0);
 for(const k of ['omitVolume','omitExhaustionRsi','omitWeak5mEvidence']){
  assert.ok(q.all[k].n>=q.all.baseline.n);
  assert.ok(q.all[k].n<=q.snapshots);
 }
 for(const v of Object.values(q.all)){
  const h=v.horizons[15];
  if(v.n)assert.ok(Math.abs(h.meanGrossBps-h.meanNetProxyBps-26)<.02);
  else assert.equal(h.meanNetProxyBps,null);
 }
 assert.equal(q.readyForPromotion,false);
 assert.equal(q.liveChanges,0);
 const denied=isolatedGateAudit({symbol:'BTCUSDT'},now);
 assert.equal(denied.baseline,false);assert.equal(denied.omitVolume,false);
 assert.equal(denied.omitExhaustionRsi,false);assert.equal(denied.omitWeak5mEvidence,false);
 const requests=[],response=res();
 await handleForecastFilterReplay({method:'GET',query:{symbol:'BTCUSDT',audit:'1'}},
  response,['BTCUSDT'],{now,fetchImpl:async url=>{
   requests.push(url);
   return {ok:true,headers:{get:()=>null},text:async()=>JSON.stringify(raw500(url.includes('interval=1m')?MIN:FIVE))};
  }});
 assert.equal(response.code,200);
 assert.equal(response.body.protocol,'fixed-extended-filter-audit-v1');
 assert.equal(requests.length,2);
 assert.ok(requests.every(x=>x.includes('limit=500')));
});

test('signed strength bounded symmetric and unknown inputs not scored',()=>{
 const frame={ema20:102,ema50:100,price:104,atr14:1,rsi14:90};
 const mirror={ema20:98,ema50:100,price:96,atr14:1,rsi14:10};
 assert.equal(signedStrength({available:true,timeframes:[frame,frame]}),100);
 assert.equal(signedStrength({available:true,timeframes:[mirror,mirror]}),-100);
 assert.equal(signedStrength({available:true,timeframes:[frame,{...frame,atr14:0}]}),null);
 assert.equal(signedStrength({available:false}),null);
});
test('strength replay keeps timing alternatives on the same anchors and never promotes',()=>{
 const raw500=step=>{
  const end=Math.floor(now/step)*step;
  return Array.from({length:500},(_,i)=>{
   const t=end-(500-i)*step,close=100-(500-i-1)*step/MIN*.002;
   return [t,close-.001,close+.01,close-.011,close,150+i%5];
  });
 };
 const one=completedForecastBars(raw500(MIN),MIN,now),five=completedForecastBars(raw500(FIVE),FIVE,now);
 const r=replayStrengthAudit(one,five,{symbol:'BTCUSDT',now});
 assert.equal(r.available,true);assert.ok(r.all.snapshots>0);
 for(const p of [r.all,r.holdout]){
  assert.ok(p.risingBeforePrice.n<=p.baseline.n);
  for(const g of [p.baseline,p.risingBeforePrice]){
   for(const t of [0,5,10,15])assert.equal(g.delays[t].n,g.n);
   assert.equal(g.pullback.touched,g.pullback.afterTouch.n);
   assert.ok(g.pullback.within5<=g.pullback.within10&&g.pullback.within10<=g.pullback.within15);
  }
 }
 assert.equal(r.ordersSent,0);assert.equal(r.readyForPromotion,false);
});
