import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PRECISION_AB_POLICY,emptyPrecisionAbState,validPrecisionAbState,
 stepPrecisionAb,precisionAbDueSymbols,summarizePrecisionAb}
 from '../lib/v110-precision-ab.mjs';
const MIN=60_000,t=Date.UTC(2026,10,28,17,0,0);
const candidate=(symbol='BTCUSDT',decision='PHONE_LONG_SHORT',other={})=>({
 symbol,direction:'LONG',candleCloseTime:t-30_000,observedAt:t,
 entryMid:100,entrySpreadBps:2,
 phoneDecision:decision,...other
});
const q=(p,at)=>({bid:p-0.01,ask:p+0.01,time:at});
test('same initial reference; OLD includes new-rejected candidates; duplicate never replayed',()=>{
 const a=stepPrecisionAb(null,[candidate(),candidate('ETHUSDT','WEAK_VOLUME'),
  candidate('XRPUSDT','COST_RISK')],{},t);
 assert.equal(a.totalCandidates,2);
 assert.equal(a.legacyEligible,2);
 assert.equal(a.newEligible,1);
 assert.equal(a.pending.length,2);
 assert.equal(a.history.length,0);
 assert.equal(a.pending.find(x=>x.symbol==='ETHUSDT').newEligible,false);
 assert.equal(a.pending.find(x=>x.symbol==='BTCUSDT').entryMid,100);
 const b=stepPrecisionAb(a,[candidate()],{},t+30_000);
 assert.equal(b.totalCandidates,2,'no duplicate within same candle');
 assert.equal(b.pending.length,2);
 assert.deepEqual(precisionAbDueSymbols(b,t+5*MIN),['BTCUSDT','ETHUSDT']);
 assert.equal(b.pending[0].windows[5].status,'PENDING');
 assert.equal(PRECISION_AB_POLICY.autoPromotion,false);
});
test('future quotes only at matured 5 and 15 minutes; net uses bid/ask + fees + slippage',()=>{
 const a=stepPrecisionAb(null,[candidate(),candidate('ETHUSDT','EXTENDED_UNCONFIRMED')],{},t);
 const early=stepPrecisionAb(a,[],{BTCUSDT:q(110,t+4*MIN)},t+4*MIN);
 assert.equal(early.pending[0].windows[5].status,'PENDING','future cannot be scored early');
 const after5=stepPrecisionAb(early,[],{
  BTCUSDT:q(100.5,t+5*MIN),ETHUSDT:q(99.8,t+5*MIN)},t+5*MIN);
 assert.equal(after5.pending.length,2);
 assert.equal(after5.pending[0].windows[5].status,'OBSERVED');
 assert.ok(after5.pending[0].windows[5].netBps>0);
 assert.ok(after5.pending[1].windows[5].netBps<0);
 assert.equal(after5.pending[0].windows[15].status,'PENDING');
 const after15=stepPrecisionAb(after5,[],{
  BTCUSDT:q(100.7,t+15*MIN),ETHUSDT:q(99.7,t+15*MIN)},t+15*MIN);
 assert.equal(after15.pending.length,0);
 assert.equal(after15.history.length,2);
 assert.equal(after15.completed,2);
 assert.equal(after15.history[0].windows[15].status,'OBSERVED');
 assert.equal(after15.history[1].windows[15].status,'OBSERVED');
 assert.equal(summarizePrecisionAb(after15).profitabilityProven,false);
});
test('missing or late quote is NO_DATA, never false loss or fabricated win',()=>{
 let s=stepPrecisionAb(null,[candidate()],{},t);
 s=stepPrecisionAb(s,[],{BTCUSDT:q(150,t+5*MIN-50_000)},t+5*MIN);
 assert.equal(s.pending[0].windows[5].status,'PENDING');
 s=stepPrecisionAb(s,[],{},t+8*MIN);
 assert.equal(s.pending[0].windows[5].status,'NO_DATA');
 s=stepPrecisionAb(s,[],{BTCUSDT:q(99,t+15*MIN)},t+15*MIN);
 const stat=summarizePrecisionAb(s).byHorizon;
 assert.equal(stat[5].legacy.noData,1);
 assert.equal(stat[5].legacy.observed,0);
 assert.equal(stat[15].legacy.observed,1);
 assert.equal(s.pending.length,0);
});
test('after 20 independent samples stats separate precise vs excluded, never assume profits',()=>{
 const rows=Array.from({length:30},(_,i)=>candidate(
  'PAIR'+i+'USDT',i<20?'PHONE_LONG_SHORT':'VWAP_OPPOSING'));
 let s=stepPrecisionAb(null,rows,{},t);
 assert.equal(s.totalCandidates,30);
 const quotes=()=>Object.fromEntries(rows.map((r,i)=>[
  r.symbol,q(i<20?100.55:99.9,t+5*MIN)
 ]));
 s=stepPrecisionAb(s,[],quotes(),t+5*MIN);
 s=stepPrecisionAb(s,[],Object.fromEntries(rows.map((r,i)=>[
  r.symbol,q(i<20?100.6:99.85,t+15*MIN)
 ])),t+15*MIN);
 const report=summarizePrecisionAb(s),h=report.byHorizon[5];
 assert.equal(h.legacy.observed,30);
 assert.equal(h.precision.observed,20);
 assert.equal(h.excludedByPrecision.observed,10);
 assert.equal(h.precision.favorablePct,100);
 assert.ok(h.precision.meanHypotheticalNetBps>0);
 assert.equal(h.excludedByPrecision.favorablePct,null,'descriptive n>=20 required');
 assert.equal(report.status,'COLLECTING','cohort needs 40+ total observations');
 assert.equal(report.realOrders,0);
});
test('invalid data or manipulated timestamps never authorize old/new candidate',()=>{
 assert.equal(validPrecisionAbState(emptyPrecisionAbState()),true);
 let s=stepPrecisionAb(null,[
  candidate('BAD<TOKEN>'),candidate('BTCUSDT','COST_RISK'),
  candidate('ETHUSDT','PHONE_LONG_SHORT',{observedAt:t+MIN}),
  candidate('XRPUSDT','PHONE_LONG_SHORT',{entrySpreadBps:80}),
  candidate('SOLUSDT','PHONE_LONG_SHORT',{candleCloseTime:t-180000}),
 ],{},t);
 assert.equal(s.totalCandidates,0);
 assert.throws(()=>stepPrecisionAb({bad:true},[],{},t),/AB_INVALID/);
 assert.throws(()=>stepPrecisionAb(s,Array(33).fill(candidate()),{},t),/AB_BAD/);
});
test('PRIVATE paper store runs the observational study; no order keys or extra cron',()=>{
 const src=readFileSync(new URL('../lib/paper-trading-store.mjs',import.meta.url),'utf8');
 const dispatch=readFileSync(new URL('../api/push-dispatch.mjs',import.meta.url),'utf8');
 const paper=readFileSync(new URL('../lib/paper-trading.mjs',import.meta.url),'utf8');
 const ab=readFileSync(new URL('../lib/v110-precision-ab.mjs',import.meta.url),'utf8');
 assert.match(src,/stepPrecisionAb\(/);
 assert.match(src,/precisionAbDueSymbols\(state\?\.precisionAb,now\)/);
 assert.match(src,/access:'private'/);
 assert.match(dispatch,/baselineCandidates,/);
 assert.match(dispatch,/phoneDecision:phoneGate\(s,abObservedAt\)/);
 assert.match(paper,/stepPaperPortfolio/);
 for(const content of [src,ab]){
  assert.doesNotMatch(content,/WEEX_API_SECRET|WEEX_API_KEY|trade-confirm|placeOrder\(|\/capi\/v3\/order/);
 }
});
