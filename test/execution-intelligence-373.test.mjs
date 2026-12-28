import test from 'node:test';
import assert from 'node:assert/strict';
import {makerReplay373,executionNet373,critique373,correlationAlternative373,dailyDiagnosis373,recoveryEvidence373} from '../lib/execution-intelligence-373.mjs';
function tests373(test,assert){
 const o={symbol:'BTCUSDT',side:'LONG',limitTicks:100,qtyUnits:4,startAt:1000,ttlMs:100};
 const feed=(events,patch={})=>({book:{symbol:o.symbol,side:o.side,at:999,bidTicks:100,askTicks:101,levelTicks:100,levelUnits:5,levelKnown:true},coverage:{complete:true,from:1000,to:1100},events,...patch});
 const t=(id,at,qtyUnits,patch={})=>({id,at,symbol:o.symbol,kind:'TRADE',priceTicks:100,qtyUnits,aggressor:'SELL',...patch});
 test('maker consumes queue before simulated fill',()=>{const r=makerReplay373(o,feed([t('a',1001,4),t('b',1002,3),t('c',1003,2)]));assert(r.status==='FILLED_PROXY'&&r.fillUnits===4&&r.firstFillAt===1002&&!r.eligible);});
 test('touch, wrong aggressor and trade-through never imply fill',()=>{const r=makerReplay373(o,feed([t('a',1001,50,{aggressor:'BUY'}),t('b',1002,50,{priceTicks:99})]));assert(r.status==='EXPIRED'&&r.fillUnits===0&&r.tradeThroughIgnored===1);});
 test('partial fill remains partial on TTL',()=>{const r=makerReplay373(o,feed([t('a',1001,7)]));assert(r.status==='PARTIAL_EXPIRED'&&r.fillUnits===2);});
 test('scenario invalidation cancels remaining order',()=>{const r=makerReplay373(o,feed([t('a',1001,6),{id:'b',at:1002,symbol:o.symbol,kind:'INVALIDATE'},t('c',1003,99)]));assert(r.status==='PARTIAL_CANCELLED'&&r.fillUnits===1);});
 test('marketable post-only is rejected',()=>assert(makerReplay373({...o,limitTicks:101},feed([],{book:{...feed([]).book,levelTicks:101}})).status==='REJECTED'));
 test('incomplete coverage, stale book, duplicate, gap are unknown',()=>{assert(makerReplay373(o,feed([],{coverage:{complete:false}})).status==='UNKNOWN');assert(makerReplay373(o,feed([],{book:{...feed([]).book,at:-2}})).status==='UNKNOWN');assert(makerReplay373(o,feed([t('a',1001,10),t('a',1002,10)])).status==='UNKNOWN');assert(makerReplay373(o,feed([{id:'a',at:1001,symbol:o.symbol,kind:'GAP'}])).status==='UNKNOWN');});
 test('short consumes aggressive buys only',()=>{const r=makerReplay373({...o,side:'SHORT'},feed([t('a',1001,9,{aggressor:'BUY'})],{book:{...feed([]).book,side:'SHORT',bidTicks:99,askTicks:100}}));assert(r.fillUnits===4);});
 test('fee calculation uses distinct legs and unknown funding stays unknown',()=>{const x={side:'LONG',entry:100,exit:110,quantity:2,entryFeeRate:.0002,exitFeeRate:.0008,feeSourceVerified:true,fundingCoverageVerified:true,fundingCash:-.2,otherCost:.1};const r=executionNet373(x);assert(Math.abs(r.net-19.484)<1e-8);assert(executionNet373({...x,fundingCoverageVerified:false}).net===null);});
 test('critic exposes missing evidence and opposing evidence, no probability',()=>{const r=critique373({fresh:false});assert(r.state==='UNKNOWN'&&r.flags.includes('STALE_DATA'));const q=critique373({fresh:true,sessionOpen:true,structureIntact:true,netReward:1,netRisk:2,roomNet:2,atrBps:20,costBps:10,chaseAtr:.3});assert(q.state==='COUNTEREVIDENCE'&&q.flags.includes('NET_RR_BELOW_ONE')&&q.flags.includes('CHASE_ABOVE_RESEARCH_THRESHOLD'));});
 test('correlation hypothesis never admits unknown or exceeds remaining risk',()=>{assert(correlationAlternative373({state:'UNKNOWN'},4,8).risk===0);assert(correlationAlternative373({state:'CONCENTRATED',highest:{r:.8}},4,1).risk===1);assert(correlationAlternative373({state:'MEASURED'},4,2).risk===2);});
 test('daily diagnostic keeps unknown funding separate and detects duplicates',()=>{const x={id:'a',exitAt:15,direction:'LONG',reason:'STOP',netBeforeFunding:-1};const r=dailyDiagnosis373([x],10,20);assert(r.netWithEstimatedFunding===null&&r.losses===1&&r.byReason.STOP.n===1);assert(dailyDiagnosis373([x,x],10,20).state==='INCOMPLETE');});
 test('daily half-open period avoids double-counting',()=>{const x={id:'a',exitAt:20,direction:'LONG',reason:'TARGET',netBeforeFunding:2,fundingState:'PUBLIC_HISTORY',estimatedFunding:-.1};assert(dailyDiagnosis373([x],10,20).n===0);assert(dailyDiagnosis373([x],20,30).netWithEstimatedFunding===1.9);});
 test('recovery cannot claim verified from backup alone',()=>{const r=recoveryEvidence373({archiveHashVerified:true});assert(r.state==='NOT_VERIFIED'&&r.missing.includes('restoreReadbackVerified')&&r.ordersSent===0);});
}
tests373(test,assert.ok);

import {horizonCostSensitivity373} from '../lib/execution-intelligence-373.mjs';
function costTests(test,assert){
 const fixture={phase:'TRAIN',cohorts:{TRAIN:Object.fromEntries([['BASE_30',2],['H60',7],['H120',12],['H240',18]].map(([k,g])=>[k,{expected:20,measured:10,skipped:10,missing:0,paired:20,gross:g*10,cost:280,net:g*10-280}]))}};
 test('fixed all-in cost sensitivity preserves skipped opportunities and stress',()=>{const r=horizonCostSensitivity373(fixture);assert(r.state==='AGGREGATE_SENSITIVITY_ONLY');assert(r.rows[3].breakEvenCostBps===18);assert(r.rows[3].grid[0].netBpsPerTrade===14);assert(r.rows[3].grid[0].netBpsPerOpportunity===7);assert(r.rows[3].grid[0].stressNetBpsPerOpportunity===2);assert(r.automaticPromotion===false&&r.portfolioVerified===false&&r.fundingVerified===false);});
 test('cost diagnostic rejects HOLDOUT and missing, unequal or unreconciled inputs',()=>{assert(horizonCostSensitivity373({...fixture,phase:'HOLDOUT'}).state==='UNAVAILABLE');for(const patch of [{paired:19},{missing:1,skipped:9},{expected:21,skipped:11,paired:21},{net:999}]){const x=JSON.parse(JSON.stringify(fixture));Object.assign(x.cohorts.TRAIN.H240,patch);assert(horizonCostSensitivity373(x).state==='UNAVAILABLE');}});
 test('no positive result or nomination inferred from a hypothetical all-in cost',()=>{const r=horizonCostSensitivity373(fixture);assert(r.rows[0].grid.every(g=>g.netBpsPerTrade<0));assert(!('selection' in r)&&r.actualFillsVerified===false);});
}
costTests(test,assert.ok);
