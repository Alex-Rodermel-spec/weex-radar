import test from 'node:test';
import assert from 'node:assert/strict';
import {profileSymbols,marketForecastProfile} from '../lib/market-forecast-profiles.mjs';
import {instrumentEconomics408} from '../lib/v110-forecast-cost-hurdle.mjs';
import {capacityAudit408} from '../lib/execution-review-397.mjs';
import {stepDynamicDesk,dynamicPaperPolicy} from '../lib/decision-desk-350.mjs';
import {assessForecastStrengthRisk} from '../lib/forecast-strength-risk.mjs';
const M=60000,DAY=1440*M,T=1800000000000,now=T+4*DAY;
const syms=profileSymbols(),crypto=syms.filter(s=>marketForecastProfile(s).group.endsWith('CRYPTO'));
test('408 journal economics counts correct-but-unprofitable, separates spread proxy, unsupported follower, missing and actual net unknown',()=>{
 const a={id:'a'.repeat(32),symbol:'BTCUSDT',direction:'LONG',sentAt:T,windows:{5:{status:'OBSERVED',moveBps:10},15:{status:'NO_DATA'}},depthShadow:{v:1,t:T-1000,s:7}};
 const b={id:'b'.repeat(32),symbol:'BTCUSDT',direction:'SHORT',sentAt:T+M,windows:{5:{status:'OBSERVED',moveBps:40},15:{status:'OBSERVED',moveBps:-3}}};
 const l={id:'c'.repeat(24),symbol:'ZECUSDT',direction:'LONG',frozenAt:T,horizons:{5:{status:'OBSERVED',signedBps:9},10:{status:'NO_DATA'},15:{status:'OBSERVED',signedBps:30}}};
 const q=instrumentEconomics408([a,b,a],[l],now,syms,crypto),r=q.bySymbol.find(r=>r.symbol==='BTCUSDT');
 assert.equal(q.bySymbol.length,30);assert.equal(r.FORECAST[5].all.observed,2);assert.equal(r.FORECAST[5].all.correctButNotProfitable,1);assert.equal(r.FORECAST[5].all.meanGrossBps,25);assert.equal(r.FORECAST[5].all.meanOptimisticNetBps,3);assert.equal(r.FORECAST[5].all.entrySpreadObserved,1);assert.equal(r.FORECAST[5].all.meanSameSpreadProxyNetBps,-19);assert.equal(r.FORECAST[15].all.missing,1);assert.equal(q.actualNetAfterAllCosts,null);assert.equal(q.bySymbol.find(r=>r.symbol==='XAUUSDT').FOLLOWER,null);assert.equal(q.follower[5].all.meanOptimisticNetBps,-13);
});
test('408 2/3 research does not rewrite disagreeing timeframe or become STRONG; live unchanged',()=>{
 const tf=(intervalMinutes,direction)=>({intervalMinutes,direction,rsi14:55,voteAgreement:3,price:100,relativeVolume:1.2,atr14:1,bollinger20:{position:'UPPER_HALF'}});
 const d={available:true,combinedDirection:'LONG_BIAS',alignment:'TWO_TIMEFRAME_ALIGNMENT',timeframes:[tf(1,'LONG_BIAS'),tf(5,'LONG_BIAS'),tf(10,'SHORT_BIAS')],primaryContext:{structure:'HIGHER_HIGHS_LOW'},reversalRisk:{sampleReady:true,risk:'CLEAR',fiveMinuteBodyAtr:.3}};
 const before=structuredClone(d);assert.equal(assessForecastStrengthRisk(d).level,'UNAVAILABLE');const q=assessForecastStrengthRisk(d,{minAgreement:2});assert.equal(q.level,'STANDARD');assert.equal(q.observations.timeframesAgree,false);assert.deepEqual(d,before);
 d.timeframes[1].direction='NEUTRAL';assert.equal(assessForecastStrengthRisk(d,{minAgreement:2}).level,'UNAVAILABLE');
});
test('408 capacity screen uses entry-time only, retains history and honest closed drawdown',()=>{
 const history=Array.from({length:5},(_,i)=>({id:String(i),symbol:syms[i],direction:'LONG',entryAt:T,exitAt:T+M,netBeforeFunding:i===4?10:-1,stressBeforeFunding:i===4?9.9:-1.1,notional:100,costBps:22}));
 const p={pilot:'weex-unified-paper-347-v1',state:'MODEL_RUNNING',initial:250,balance:256,startAt:T,slot:now,history,maxConcurrent:30,notTrade:true,ordersSent:0};const before=structuredClone(p),v=capacityAudit408(p,now);
 assert.equal(v.caps[3].all.trades,3);assert.equal(v.caps[3].all.net,-3);assert.equal(v.caps[3].all.closedBalanceDrawdown,3);assert.equal(v.caps[30].all.net,6);assert.equal(v.independentValidation,false);assert.deepEqual(p,before);
});
test('408 hard cap prospective candidate added only at natural new TRAIN, owner control not changed',()=>{
 const tick=(s,slot)=>stepDynamicDesk(s,{slot,pending:[]},{slot,observedAt:slot+1000,records:{}},[],slot,slot+1000);
 const s=tick(null,T);assert.equal(s.arms.DYN_CAP3,undefined);const end=T+7*DAY;s.slot=end-M;s.phaseCycles=10080;
 for(const a of Object.values(s.arms)){a.ledger.slot=end-M;a.ledger.cycles=10080;}
 const next=tick(s,end);assert.equal(next.phase,'TRAIN');assert.equal(next.arms.DYN_CAP3.ledger.maxConcurrent,3);assert.equal(next.arms.DYN_RR1.ledger.maxConcurrent,30);assert.equal(dynamicPaperPolicy(next,end+M).count,30);assert.equal(next.active,'DYN_RR1');assert.equal(s.arms.DYN_CAP3,undefined);
});
test('408 capacity contender may become paper policy only after complete matched TRAIN and HOLDOUT',()=>{
 const tick=(s,slot)=>stepDynamicDesk(s,{slot,pending:[]},{slot,observedAt:slot+1000,records:{}},[],slot,slot+1000);
 const close=(s,win,n)=>{const end=s.phaseEnd;s.slot=end-M;s.phaseCycles=10080;for(const [id,a] of Object.entries(s.arms)){a.ledger.slot=end-M;a.ledger.cycles=10080;a.ledger.maxDrawdown=1;const good=win&&id==='DYN_CAP3';Object.assign(a.stats,{trades:n,net:good?4:-2,stress:good?2:-3,gains:good?6:1,losses:2,wins:good?70:20,days:[1,2,3]});}return tick(s,end);};
 let s=close(tick(null,T),false,100);s=close(s,true,100);assert.equal(s.phase,'HOLDOUT');assert.equal(s.nomination,'DYN_CAP3');assert.equal(dynamicPaperPolicy(s,s.slot+M).count,30);
 s=close(s,true,60);assert.equal(s.phase,'MONITOR');assert.equal(s.active,'DYN_CAP3');assert.equal(dynamicPaperPolicy(s,s.slot+M).count,3);
});
