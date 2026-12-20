import test from 'node:test';
import assert from 'node:assert/strict';
import {begin406,freeze406,advance406,view406,train406,plans406,compare406} from '../lib/direction-entry-406.mjs';
import {explainTiming,compareCanonicalTiming,earlyEntrySeed398,stepCanonicalTiming} from '../lib/canonical-timing.mjs';
import {dynamicEntryPlan} from '../lib/dynamic-entry-plan.mjs';
import {aggregateClosed} from '../lib/memory-mtf.mjs';
const M=60000,F=5*M,D=1440*M,T=Date.UTC(2026,11,20,12),now=T+1100,first=T+2*M;
const p={id:'a',symbol:'BTCUSDT',direction:'SHORT',entryAt:first,firstSeenAt:now,state:'WAIT_ENTRY_CHECK',commonState:'CANDIDATE_WATCH',sources:['RADAR','EARLY_WEDGE']};
const past=Array.from({length:20},(_,i)=>({t:T-(20-i)*M,o:100,h:102,l:99,c:101,v:10,b:5}));
const row={symbol:'BTCUSDT',at:now,live:{time:T},sessionPreference:'IN_MODEL_SESSION',book:{spreadBps:4},mtf:{frames:{5:{dir:1,end:T}}},closedBars:past};
const helpers={compare:compareCanonicalTiming,early:earlyEntrySeed398};
test('406 native plan preserved; opposite common signal builds independent price levels only in shadow',()=>{
 const original=dynamicEntryPlan(row,now);assert.equal(original.direction,'LONG');
 const a=explainTiming(p,row,T,now);assert.equal(a.reason,'PLAN_DIRECTION_MISMATCH');
 const m=plans406(p,row,a,T,now,explainTiming);assert.equal(m.kind,'MISMATCH');assert.equal(m.native.d,1);assert.equal(m.signal.d,-1);
 assert.ok(m.native.stop<m.native.level&&m.signal.stop>m.signal.level);
 assert.deepEqual(dynamicEntryPlan(row,now),original);assert.equal(explainTiming(p,row,T,now).seed,null);
 assert.equal(plans406({...p,scenarioLinked:true},row,a,T,now,explainTiming),null);
 assert.equal(plans406({...p,commonState:'NOT_READY'},row,a,T,now,explainTiming),null);
});
test('406 historical price-only path uses real OHLC without fake taker volume',()=>{
 const bars=past.map(({t,o,h,l,c})=>({t,o,h,l,c})),r={...row,closedBars:bars};
 assert.equal(aggregateClosed(bars,1,5,T,4),null);
 assert.equal(aggregateClosed(bars,1,5,T,4,{priceOnly:true}).length,4);
 assert.equal(dynamicEntryPlan(r,now).reason,'MISSING_CLOSED_5M_BARS');
 assert.equal(dynamicEntryPlan(r,now,{priceOnly:true}).entry,dynamicEntryPlan(row,now).entry);
 assert.equal(dynamicEntryPlan(r,now,{priceOnly:true,directionOverride:-1}).direction,'SHORT');
});
const q={id:'b',symbol:'BTCUSDT',d:1,first,checkFrom:T,observedAt:now,level:100,stop:99,take1:101,target:103,cost:30};
const pre=Array.from({length:2},(_,i)=>({t:T+i*M,o:100.1,h:100.4,l:99.9,c:100.2}));
const bars=Array.from({length:30},(_,i)=>({t:first+i*M,o:100.1,h:100.5,l:100.05,c:100.2}));
bars[0]={...bars[0],l:99.9};bars[2]={...bars[2],o:99.9,l:99.8};
test('406 better retest requires closed reclaim, may accept modest better fill only',()=>{
 const normal=compareCanonicalTiming(q,pre,bars);
 assert.equal(normal.RETEST_5.reason,'ENTRY_OUTSIDE_PLAN');
 const improved=compareCanonicalTiming(q,pre,bars,{betterRetest:true});assert.equal(improved.RETEST_5.entry,99.9);
 const lost=bars.map((b,i)=>i===1?{...b,l:99.8,c:99.9}:b);
 assert.equal(compareCanonicalTiming(q,pre,lost,{betterRetest:true}).RETEST_5.reason,'RETEST_RECLAIM_GAP_OR_LOST');
 const gap=bars.map((b,i)=>i===2?{...b,o:99.6,l:99.5}:b);
 assert.equal(compareCanonicalTiming(q,pre,gap,{betterRetest:true}).RETEST_5.skipped,true);
 assert.deepEqual(compareCanonicalTiming(q,pre,bars),normal);
});
test('406 joint comparison uses common timer and pure control; missing is not profitable',()=>{
 const map=new Map([...pre,...bars].map(b=>[b.t,b]));
 const a=compare406({kind:'ALIGNED',signal:q,native:q},map,helpers);
 assert.equal(a.CONTROL.netBps,a.SIGNAL_0_RR1.netBps);
 assert.equal(a.SIGNAL_BETTER_RETEST_RR1.entry,99.9);
 const mismatch=compare406({kind:'MISMATCH',native:q,signal:null},map,helpers);
 assert.equal(mismatch.CONTROL.skipped,true);assert.equal(mismatch.SIGNAL_0_RR1,null);assert.ok(mismatch.NATIVE_0_RR1);
});
test('406 bounded frozen observation and independent sample; provenance not a vote',()=>{
 const s=begin406(null,T),a=explainTiming(p,row,T,now);
 freeze406(s,p,row,{id:p.id,directReceiptSources:['RADAR']},a,T,now,explainTiming);
 assert.deepEqual(s.pending.a.sources,['RADAR:DIRECT','EARLY:PROVENANCE']);
 assert.equal(s.pending.a.kind,'MISMATCH');
 advance406(s,new Map(),first+30*M,helpers);assert.equal(Object.keys(s.pending).length,1);
 advance406(s,new Map(),first+33*M,helpers);assert.equal(Object.keys(s.pending).length,0);
 const cell=s.cells['TRAIN/BTCUSDT/SHORT'];assert.equal(cell.CONTROL[2],1);assert.equal(cell.NATIVE_0_RR1[3],1);
 assert.equal(view406(s).automaticPromotion,false);
 assert.equal(train406(s,s.slot),null);
 assert.equal(begin406(s,T+M),s);
});
test('406 integration leaves previous canonical state unchanged',()=>{
 const a=stepCanonicalTiming(null,null,[],T,now,null,{enable403:true,enable404:true,enable405:true}),b=stepCanonicalTiming(null,null,[],T,now,null,{enable403:true,enable404:true,enable405:true,enable406:true});
 assert.equal(b.audit406.errors,0);delete b.audit406;assert.deepEqual(a,b);
});
