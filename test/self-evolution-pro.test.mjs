import test from 'node:test';
import assert from 'node:assert/strict';
import {PRO_ARMS,evaluatePro,stepPro,proSummary} from '../lib/self-evolution-pro.mjs';
const M=60000,DAY=1440*M,T=Date.parse('2026-12-11T15:00:00Z'),symbol='BTCUSDT';
const candle=(t,o=100,c=100,l=Math.min(o,c)-.01,h=Math.max(o,c)+.01)=>({t,o,c,l,h});
const row=(slot,side='LONG',news='UNKNOWN',source='RADAR')=>({slot,observedAt:slot+1000,rows:[{id:source+slot+side,symbol,source,direction:side,at:slot,decisionAt:slot+1000,entryAt:slot+2*M,sessionPreference:'IN_MODEL_SESSION',receipts:{FORECAST:'ALIGNED',FOLLOWER:'ALIGNED'},news}]});
const idx=k=>PRO_ARMS.indexOf(k);
test('delay arms use their own actual entry price and identical 15m hold; unknown news never enters',()=>{
 const first=T+2*M,p={first,d:1,arms:{RECEIPTS:true},sources:['RADAR'],receipts:{FORECAST:'ALIGNED',FOLLOWER:'ALIGNED'}};
 const bars=Array.from({length:30},(_,i)=>candle(first+i*M,100+i,100+i+1));
 const q=evaluatePro(p,bars);
 assert.ok(Math.abs(q[idx('D0')][1]-(1500-26))<1e-8);
 assert.ok(Math.abs(q[idx('D15')][1]-(10000*(130/115-1)-26))<1e-8);
 assert.equal(q[idx('D0')][2],q[idx('D0')][1]-10);
 assert.equal(q[idx('NEWS')][0],0);assert.equal(q[idx('ALL_THREE')][0],1);
 assert.equal(evaluatePro(p,bars.slice(0,29)),null);
});
test('pullback waits for adverse move and closed reclaim; next open, no perfect hindsight price',()=>{
 const p={first:T,d:1,arms:{}},bars=Array.from({length:30},(_,i)=>candle(T+i*M,100,100));
 bars[0]=candle(T,100,99.9,99.8,100.01);
 bars[1]=candle(T+M,99.9,100.1,99.8,100.2);
 bars[2]=candle(T+2*M,100.2,100.2);
 const q=evaluatePro(p,bars);
 assert.equal(q[idx('PULLBACK')][0],1);assert.ok(Math.abs(q[idx('PULLBACK')][1]-(10000*(100/100.2-1)-26))<1e-8);
});
test('separate cohorts, future-only entry, duplicate cycle, absent path counted as missing',()=>{
 let s=stepPro(null,[row(T)],[],T,T+2000);
 assert.equal(s.pending.length,1);assert.equal(s.pending[0].key,'CRYPTO_LONG');
 assert.equal(Object.keys(proSummary(s).cohorts).length,8);
 assert.equal(proSummary(s).cohorts.CRYPTO_LONG.metrics.D0.expected,1);
 assert.equal(proSummary(s).cohorts.CRYPTO_LONG.metrics.D0.newsUnknown,1);
 assert.equal(proSummary(s).cohorts.CRYPTO_SHORT.metrics.D0.expected,0);
 assert.deepEqual(stepPro(s,[row(T)],[],T,T+2000),s);
 s=stepPro(s,[],[],T+35*M,T+35*M+2000);
 assert.equal(s.pending.length,0);assert.equal(proSummary(s).cohorts.CRYPTO_LONG.metrics.D0.measured,0);
 assert.equal(proSummary(s).ordersSent,0);assert.equal(proSummary(s).changesLiveSignals,false);
});
test('opposite directions are rejected and stale inputs never backfill a trade',()=>{
 const a=row(T);a.rows.push(...row(T,'SHORT').rows);
 let s=stepPro(null,[a],[],T,T+2000);assert.equal(s.conflicts,1);assert.equal(s.pending.length,0);
 s=stepPro(s,[row(T-M)],[],T+M,T+M+2000);assert.equal(s.pending.length,0);
});
test('insufficient data cannot select a challenger after training or holdout',()=>{
 let s=stepPro(null,[],[],T,T+1000);
 s=stepPro(s,[],[],s.epoch+7*DAY,s.epoch+7*DAY+1000);
 assert.equal(proSummary(s).phase,'HOLDOUT');assert.equal(s.frozen.CRYPTO_LONG,null);
 s=stepPro(s,[],[],s.epoch+14*DAY,s.epoch+14*DAY+1000);
 assert.equal(s.selected.CRYPTO_LONG,'D0');
 s=stepPro(s,[],[],s.epoch+21*DAY,s.epoch+21*DAY+1000);
 assert.equal(proSummary(s).phase,'TRAIN');assert.equal(s.previous.CRYPTO_LONG.reason,'NO_CHALLENGER');
});
