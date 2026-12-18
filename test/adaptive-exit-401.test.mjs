import test from 'node:test';
import assert from 'node:assert/strict';
import {replayProfitExit,PROFIT_ARMS,RECHECK_ARMS401} from '../lib/scenario-profit-capture.mjs';
import {replayRecordedExit401,exitTotals401} from '../lib/closed-exit-replay-375.mjs';
const M=60000,first=1800000000000;
const candle=(i,o,c=o,h=Math.max(o,c)+.01,l=Math.min(o,c)-.01)=>({t:first+i*M,o,h,l,c});
function rising(d=1){
 const closes=Array.from({length:120},(_,i)=>100+d*.04*(i+1));
 return closes.map((c,i)=>candle(i,i?closes[i-1]:100,c));
}
function seed(d=1){return {d,first,stop:100-d*3,target:100+d*6,cost:26};}
const arm='RECHECK20_120';
test('fixed adaptive catalog never changes legacy profit capture arms',()=>{
 assert.deepEqual(PROFIT_ARMS,['ORIGINAL','PROFIT_LOCK','SMART_EXIT','TRAILING']);
 assert.deepEqual(Object.keys(RECHECK_ARMS401),['RECHECK10_120','RECHECK20_120','RECHECK40_120']);
 assert.equal(replayProfitExit(seed(),rising().slice(0,30),arm,{horizon:30}),null);
});
for(const d of [1,-1]){
 test('causal profitable '+d+' position can remain active past H30 and is bounded at H120',()=>{
  const bars=rising(d),p=seed(d);
  const a=replayProfitExit(p,bars.slice(0,30),arm,{horizon:120,allowActive:true});
  assert.equal(a.status,'ACTIVE');assert.equal(a.extended,true);
  const b=replayProfitExit(p,bars,arm,{horizon:120});
  assert.equal(b.reason,'TIME');assert.equal(b.exitAt,first+120*M);assert.equal(b.extended,true);assert.ok(b.netBps>a.netBps);
 });
 test('weak '+d+' scenario resolves at next open, not decision close; no lookahead',()=>{
  const bars=Array.from({length:120},(_,i)=>candle(i,100,100));
  bars[30]=candle(30,100-d*.2,100-d*.3);
  const a=replayProfitExit(seed(d),bars.slice(0,30),arm,{horizon:120,allowActive:true});
  assert.equal(a.status,'ACTIVE');assert.equal(a.extended,false);
  const b=replayProfitExit(seed(d),bars,arm,{horizon:120});
  assert.equal(b.reason,'RECHECK_EXIT_NEXT_OPEN');assert.equal(b.exitAt,first+30*M);assert.equal(b.exit,bars[30].o);
 });
 test('after extension '+d+' protection only affects later bar; gap stop uses actual open',()=>{
  const bars=rising(d);bars[30]=candle(30,100-d*.5,100-d*.5);
  const r=replayProfitExit(seed(d),bars,arm,{horizon:120});
  assert.equal(r.reason,'STOP_GAP');assert.equal(r.exitAt,first+30*M);assert.equal(r.exit,bars[30].o);
 });
}
test('unchanged TP and stop-first ambiguity in initial bracket',()=>{
 const bars=rising();bars[0]=candle(0,100,101,107,96);
 const r=replayProfitExit(seed(),bars,arm,{horizon:120});
 assert.equal(r.reason,'STOP');assert.equal(r.exit,97);assert.equal(r.extended,false);
});
test('matched comparison uses logged fill, all modeled costs and rejects path mismatch',()=>{
 const bars=rising(),base=bars[29].c;
 const t={symbol:'BTCUSDT',direction:'LONG',arm:'DELAY_0',entryAt:first,plannedEntryAt:first,entryPrice:100,stop:97,target:106,exitAt:first+30*M,exitPrice:base,notional:20,costBps:26,reason:'TIME',netBeforeFunding:20*((base/100-1)-.0026)};
 const r=replayRecordedExit401(t,bars);assert.equal(r.state,'MEASURED');
 assert.ok(Math.abs(r.out.BASE_30.net-t.netBeforeFunding)<1e-10);
 assert.ok(r.out[arm].net>r.out.BASE_30.net);assert.equal(exitTotals401([r]).RECHECK20_120.extended,1);
 assert.equal(replayRecordedExit401({...t,exitPrice:101},bars).state,'BASELINE_MISMATCH');
 assert.equal(replayRecordedExit401(t,bars.slice(1)).state,'MISSING_PATH');
 assert.equal(replayRecordedExit401({...t,executionPolicy397:'TRAILING'},bars).state,'PLAN_UNAVAILABLE');
});
