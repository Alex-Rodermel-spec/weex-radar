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
