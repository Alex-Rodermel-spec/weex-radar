import test from 'node:test';import assert from 'node:assert/strict';
import {researchRiskPlan,compareCanonicalTiming,freezeTiming,stepCanonicalTiming,canonicalTimingView} from '../lib/canonical-timing.mjs';
const M=60000,t=1800000000000,now=t+2000;
const seed={d:1,first:t+2*M,checkFrom:t,level:100,stop:98,take1:102,target:104,cost:30};
const pre=Array.from({length:2},(_,i)=>({t:t+i*M,o:100,h:100.2,l:99.9,c:100.1}));
const bars=Array.from({length:30},(_,i)=>({t:seed.first+i*M,o:100.1,h:101,l:99.9,c:100.5}));
test('risk sized by stop and costs, no leverage and no balance creation',()=>{
 const p=researchRiskPlan(1,100,98,104,30);assert.ok(p.plannedRisk<=1.25+1e-10);assert.ok(p.notional<=250);assert.equal(p.leverage,1);assert.equal(researchRiskPlan(-1,100,98,104,30),null);
});
test('matched timer arms use identical calendar end and explicit costs',()=>{
 const x=compareCanonicalTiming(seed,pre,bars);
 for(const n of [0,5,10,15]){const v=x['DELAY_'+n];assert.equal(v.entryAt,seed.first+n*M);assert.equal(v.exitAt,seed.first+30*M);assert.equal(v.stressBps,v.netBps-10);assert.equal(v.funding,'UNKNOWN');}
 assert.equal(compareCanonicalTiming(seed,pre,bars.slice(1)),null);
});
test('pre-entry stop or target invalidates delayed entries, no hindsight',()=>{
 const b=structuredClone(bars);b[1].h=102.5;
 const x=compareCanonicalTiming(seed,pre,b);assert.equal(x.DELAY_5.skipped,true);assert.equal(x.DELAY_10.skipped,true);
 const p=structuredClone(pre);p[0].l=97;assert.equal(compareCanonicalTiming(seed,p,bars).DELAY_0.skipped,true);
});
test('fresh SMART plan freezes same ID, outside session and past entries rejected',()=>{
 const p={id:'a',symbol:'MSFTUSDT',direction:'LONG',entryAt:seed.first,firstSeenAt:now,state:'WAIT_ENTRY_CHECK',scenarioLinked:true};
 const row={symbol:p.symbol,at:now,sessionPreference:'IN_MODEL_SESSION',book:{spreadBps:4},lifecycle:{scenario:{direction:'LONG',state:'WAIT_ENTRY',first:seed.first,entry:100,stop:98,take1:102,take2:104}}};
 const q=freezeTiming(p,row,t,now);assert.equal(q.id,'a');assert.equal(q.cost,30);assert.equal(q.key,'EQUITY/LONG');
 assert.equal(freezeTiming(p,{...row,sessionPreference:'OUTSIDE_MODEL_SESSION'},t,now),null);
 const s=stepCanonicalTiming(null,{records:{a:p}},[row],t,now);assert.equal(s.pending.length,1);assert.equal(stepCanonicalTiming(s,{records:{a:p}},[row],t,now),s);
 assert.equal(canonicalTimingView(s).automaticPromotion,false);
});

test('plan refusal identifies session, direction, missing data and retains per-candidate provenance',async()=>{
 const {explainTiming}=await import('../lib/canonical-timing.mjs');
 const p={id:'a',symbol:'MSFTUSDT',direction:'LONG',entryAt:seed.first,firstSeenAt:now,state:'WAIT_ENTRY_CHECK',scenarioLinked:true,sources:['CORE']};
 const row={symbol:p.symbol,at:now,sessionPreference:'IN_MODEL_SESSION',book:{spreadBps:4},lifecycle:{scenario:{direction:'SHORT',state:'WAIT_ENTRY',first:seed.first,entry:100,stop:102,take1:98,take2:96}}};
 assert.equal(explainTiming(p,null,t,now).reason,'MARKET_SNAPSHOT_UNAVAILABLE');assert.equal(explainTiming(p,{...row,sessionPreference:'OUTSIDE_MODEL_SESSION'},t,now).reason,'OUTSIDE_MODEL_SESSION');assert.equal(explainTiming(p,row,t,now).reason,'PLAN_DIRECTION_MISMATCH');
 const s=stepCanonicalTiming(null,{records:{a:p}},[row],t,now),v=canonicalTimingView(s);assert.equal(v.reasons.NO_MATCHED_FRESH_PLAN,1);assert.equal(v.planRejectionCounts.PLAN_DIRECTION_MISMATCH,1);assert.deepEqual(v.planRejections[0].sources,['CORE']);assert.equal(v.planRejections[0].id,'a');assert.equal(v.pending,0);
});

test('common execution waits for closed entry bar, tracks actual model mark and matches final baseline',async()=>{
 const {baselineExecution}=await import('../lib/canonical-timing.mjs');const p={...seed,id:'a'};
 assert.equal(baselineExecution(p,{closedBars:[...pre,...bars]},seed.first).state,'WAIT_ENTRY_CHECK');
 const active=baselineExecution(p,{closedBars:[...pre,...bars]},seed.first+M);assert.equal(active.state,'MODEL_ACTIVE');assert.equal(active.entryPrice,100.1);assert.equal(active.exitAt,undefined);assert.equal(active.portfolioAllocated,false);
 const done=baselineExecution(p,{closedBars:[...pre,...bars]},seed.first+30*M),base=compareCanonicalTiming(p,pre,bars).DELAY_0;
 assert.equal(done.state,'MODEL_CLOSED');assert.equal(done.netBps,base.netBps);assert.equal(done.exitAt,base.exitAt);assert.equal(done.exitPrice,base.exit);
});
test('early stop remains closed even if later bars are missing; future candle ignored',async()=>{
 const {baselineExecution}=await import('../lib/canonical-timing.mjs');const b=structuredClone(bars);b[1].l=97;b[1].h=105;
 const p={...seed,id:'a'},one=baselineExecution(p,{closedBars:[...pre,...b]},seed.first+M);assert.equal(one.state,'MODEL_ACTIVE');
 const two=baselineExecution(p,{closedBars:[...pre,...b]},seed.first+2*M);assert.equal(two.state,'MODEL_CLOSED');assert.equal(two.reason,'STOP');
 assert.equal(baselineExecution({...p,execution:two},null,seed.first+3*M),two);
});
test('unified journal links SMART and execution to one ID without allocating capital',async()=>{
 const {canonicalExecutionView}=await import('../lib/canonical-timing.mjs');const life={slot:t,observedAt:now,records:{a:{id:'a',symbol:'ETHUSDT',direction:'SHORT',entryAt:t+M,state:'MODEL_ACTIVE',scenarioLinked:true,commonState:'NO_COMMON_RECEIPT',sources:['SMART_SCENARIO'],entryPrice:1454.03}}};
 const timing={slot:t,pending:[{id:'a',first:t+M,execution:{id:'a',state:'MODEL_ACTIVE',modelOnly:true,portfolioAllocated:false}}]};
 const v=canonicalExecutionView(life,timing,{state:'NOT_STARTED'},now);assert.equal(v.records.length,1);assert.equal(v.records[0].id,'a');assert.equal(v.counts.smartActive,1);assert.equal(v.counts.rehearsalActive,1);assert.equal(v.records[0].portfolioState,'NOT_ALLOCATED');assert.equal(v.changesPortfolio,false);assert.equal(v.ordersSent,0);
 assert.equal(canonicalExecutionView(life,{...timing,slot:t-M},null,now),null);
 const {unifiedExecutionView}=await import('../mobile-brain-view.mjs');assert.equal(unifiedExecutionView({canonicalExecution:v},now).records.length,1);assert.equal(unifiedExecutionView({canonicalExecution:{...v,changesPortfolio:true}},now),null);
});
