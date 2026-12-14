import test from 'node:test';import assert from 'node:assert/strict';
import {freezeLeverage,stepLeverageShadow,leverageShadowView} from '../lib/adaptive-leverage-354.mjs';
const M=60000,t=1800000000000,now=t+2000;
const p={id:'a',symbol:'BTCUSDT',d:1,first:t+2*M,checkFrom:t,observedAt:now,level:100,stop:99.5,take1:102,target:104,cost:30,plan:{rewardBps:370}};
const c={contractState:'FETCHED',contracts:{BTCUSDT:{minLeverage:1,maxLeverage:50,at:t-1000}}};
const bars=Array.from({length:32},(_,i)=>({t:t+i*M,o:100,h:101,l:99.9,c:100.5}));
test('adaptive selects lowest sufficient integer leverage, not highest; limits and stale data fail closed',()=>{
 const x=freezeLeverage(p,c,now);assert.equal(x.selected,6);assert.equal(x.state,'SHADOW_SELECTED');
 assert.equal(freezeLeverage(p,{...c,contracts:{BTCUSDT:{...c.contracts.BTCUSDT,maxLeverage:3}}},now).selected,3);
 assert.equal(freezeLeverage(p,c,now+121*M).state,'CONTRACT_UNVERIFIED');
 assert.equal(freezeLeverage(p,null,now).selected,null);
 assert.equal(freezeLeverage(p,{...c,contracts:{BTCUSDT:{minLeverage:50,maxLeverage:50,at:t}}},now).state,'NO_FEASIBLE_LEVERAGE');
});
test('same canonical path, fixed margin illustration versus risk cap; prospective and no allocation',()=>{
 const timing={slot:t,pending:[p]},before=JSON.stringify(timing);
 let s=stepLeverageShadow(null,timing,[],c,t,now);
 assert.equal(s.pending.length,1);assert.equal(s.resolved,0);assert.equal(JSON.stringify(timing),before);assert.equal(stepLeverageShadow(s,timing,[],c,t,now),s);
 const slot=t+32*M;let n=stepLeverageShadow(s,{slot,pending:[]},[{symbol:p.symbol,closedBars:bars}],null,slot,slot+1000);
 assert.equal(n.resolved,1);assert.equal(n.pending.length,0);const a=n.cohorts.TRAIN;assert.equal(a.X1.measured,1);assert.equal(a.X50.measured,1);assert.ok(Math.abs(a.X50.fixedNet-a.X1.fixedNet*50)<1e-8);assert.equal(a.X50.bufferRejected,1);assert.equal(a.X50.riskMeasured,0);assert.equal(a.ADAPTIVE.riskMeasured,1);assert.ok(n.recent[0].adaptiveRisk<=.25+1e-8);
 assert.equal(leverageShadowView(n,slot+1000).changesPortfolio,false);assert.equal(leverageShadowView(n,slot+1000).automaticPromotion,false);
});
test('missing future bars counted rather than fabricated; contract at freeze remains immutable',()=>{
 let s=stepLeverageShadow(null,{slot:t,pending:[p]},[],c,t,now);
 const end=t+35*M;s=stepLeverageShadow(s,{slot:end,pending:[]},[],null,end,end+1000);
 assert.equal(s.cohorts.TRAIN.ADAPTIVE.missing,1);assert.equal(s.cohorts.TRAIN.ADAPTIVE.measured,0);assert.equal(s.recent[0].result,'MISSING_PATH');
});
test('negative net on same entry cannot become positive just by multiplying leverage',()=>{
 const b=bars.map(x=>({...x,c:100.1}));let s=stepLeverageShadow(null,{slot:t,pending:[p]},[],c,t,now);
 const slot=t+32*M;s=stepLeverageShadow(s,{slot,pending:[]},[{symbol:p.symbol,closedBars:b}],c,slot,slot+1000);
 assert.ok(s.cohorts.TRAIN.X1.fixedNet<0);assert.ok(s.cohorts.TRAIN.X50.fixedNet<0);assert.ok(s.cohorts.TRAIN.ADAPTIVE.riskNet<0);
});
