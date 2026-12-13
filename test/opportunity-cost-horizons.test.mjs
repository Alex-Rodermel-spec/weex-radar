import test from 'node:test';
import assert from 'node:assert/strict';
import {bracketChunk,passive30,stepOpportunityStudy,opportunityStudyView} from '../lib/opportunity-cost-horizons.mjs';
import {compareScenarioEconomics} from '../lib/scenario-entry-economics.mjs';
const M=60000,first=1800000000000;
const plan={id:'ETHUSDT/1/'+first,symbol:'ETHUSDT',key:'CRYPTO/LONG',first,checkFrom:first,d:1,level:100,stop:98,take1:102,target:104,cost:28,atrRatio:1.2,regime:'TREND_ALIGNED'};
const bars=Array.from({length:240},(_,i)=>({t:first+i*M,o:100.2,h:100.4,l:100.1,c:100.2}));
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,`${x} != ${y}`);
test('passive limit requires trade-through, cancels after five minutes, and discounts only modeled entry fee',()=>{
 const a=bars.slice(0,30).map(b=>({...b}));assert.equal(passive30(plan,a).reason,'NOT_FILLED');
 a[1].l=100;assert.equal(passive30(plan,a).reason,'NOT_FILLED');
 a[1].l=99.98;const v=passive30(plan,a);assert.equal(v.fillMinute,2);near(v.costBps,22);near(v.netBps,-2);
 assert.equal(passive30({...plan,level:100.2},a).reason,'MARKETABLE_AT_PLACEMENT');
});
test('ambiguous passive fill bar never credits favorable target and can hit stop',()=>{
 const a=bars.slice(0,30).map(b=>({...b}));a[1]={...a[1],l:97,h:105};assert.equal(passive30(plan,a).reason,'STOP');
 a[1].l=99.98;assert.equal(passive30(plan,a).reason,'TIME');
});
test('four hour hold is measured incrementally even with only 220 retained bars; original baseline unchanged',()=>{
 let s=stepOpportunityStudy(null,[plan],[],first-M,first-M+1,compareScenarioEconomics);
 for(const h of [30,60,120,240]){
  s=stepOpportunityStudy(s,[],[{symbol:plan.symbol,closedBars:bars.slice(Math.max(0,h-220),h)}],first+h*M,first+h*M,compareScenarioEconomics);
 }
 const v=opportunityStudyView(s),a=Object.fromEntries(v.cohorts[0].arms.map(x=>[x.arm,x]));
 assert.equal(v.pending,0);assert.equal(v.seeded,1);assert.equal(v.missingSeeds,0);
 for(const k of ['MARKET_15','MARKET_30','MARKET_60','MARKET_120','MARKET_240']){assert.equal(a[k].n,1);near(a[k].meanNetBps,-28);near(a[k].meanPairedLiftBps,0);}
 assert.equal(a.PASSIVE_30.skipped,1);assert.equal(a.ROOM_ATR_30.n,1);assert.equal(v.ordersSent,0);
});
test('known terminal stop stays terminal at longer horizons; missing later path is not a zero return',()=>{
 const a=bars.slice(0,30).map(b=>({...b}));a[10].l=97;
 let s=stepOpportunityStudy(null,[plan],[],first-M,first-M+1,compareScenarioEconomics);
 s=stepOpportunityStudy(s,[],[{symbol:plan.symbol,closedBars:a}],first+30*M,first+30*M,compareScenarioEconomics);
 s=stepOpportunityStudy(s,[],[],first+240*M,first+240*M,compareScenarioEconomics);
 let v=opportunityStudyView(s),x=Object.fromEntries(v.cohorts[0].arms.map(x=>[x.arm,x]));near(x.MARKET_240.meanNetBps,x.MARKET_30.meanNetBps);
 s=stepOpportunityStudy(null,[plan],[],first-M,first-M+1,compareScenarioEconomics);
 s=stepOpportunityStudy(s,[],[{symbol:plan.symbol,closedBars:bars.slice(0,30)}],first+30*M,first+30*M,compareScenarioEconomics);
 s=stepOpportunityStudy(s,[],[],first+63*M,first+63*M,compareScenarioEconomics);
 v=opportunityStudyView(s);x=Object.fromEntries(v.cohorts[0].arms.map(x=>[x.arm,x]));assert.equal(x.MARKET_240.missing,1);assert.equal(x.MARKET_240.meanNetBps,null);
});
