import test from 'node:test';
import assert from 'node:assert/strict';
import {netRR405,closeBox405,compare405,begin405,freeze405,settle405,view405,train405,exitVariants405} from '../lib/canonical-economics-405.mjs';
import {replayPartial1R395} from '../lib/scenario-profit-capture.mjs';
import {stepCanonicalTiming} from '../lib/canonical-timing.mjs';
const M=60000,F=5*M,D=1440*M,T=Date.UTC(2026,11,20,12),q={id:'a',symbol:'BTCUSDT',d:1,first:T+M,level:100,stop:99,target:103,cost:30};
const raw={DELAY_0:{status:'MEASURED',entry:100,entryAt:T+M,netRR:2.7/1.3,netBps:20,stressBps:10}};
const m={box:.6,dayRegime:'TREND_UP'};
const bars=Array.from({length:30},(_,i)=>({t:q.first+i*M,o:100,h:101.3,l:99.5,c:100.8}));
const context=Array.from({length:16},(_,i)=>({t:T-(16-i)*F,o:100,h:101,l:99,c:100+(i%2?.8:0)}));
test('405 economic R:R checks real target and stop for both directions including cost',()=>{
 assert.ok(Math.abs(netRR405(1,100,99,102,30)-1.7/1.3)<1e-10);
 assert.ok(Math.abs(netRR405(-1,100,101,98,30)-1.7/1.3)<1e-10);
 assert.equal(netRR405(1,100,101,102,30),null);
 const a=compare405({...q,target:102},m,raw,bars);
 assert.equal(a.RR13.netBps,20);assert.equal(a.RR15.skipped,true);
 assert.equal(compare405(q,{...m,box:null},raw,bars).PBD_MIN,null);
 assert.equal(compare405(q,{...m,box:3},raw,bars).PBD_MIN.netBps,20);
 assert.equal(compare405(q,{...m,box:3},raw,bars).PBD_BOUNDED.skipped,true);
 assert.equal(compare405(q,{...m,dayRegime:'TREND_DOWN'},raw,bars).RR13_DAY.skipped,true);
});
test('405 PBD past eight closes and true ATR14; latest trigger and future ignored, gap unknown',()=>{
 const box=closeBox405(context,T);assert.ok(Math.abs(box-.4)<1e-10);
 assert.equal(closeBox405(context.map((b,i)=>i===15?{...b,c:500,h:501}:b),T),box);
 assert.equal(closeBox405([...context,{t:T,o:500,h:501,l:499,c:500}],T),box);
 assert.equal(closeBox405(context.filter((_,i)=>i!==8),T),null);
 assert.equal(closeBox405([...context,context[7]],T),null);
});
test('405 partial reuses 395 stop-first, later stop changes, original defaults identical',()=>{
 assert.deepEqual(replayPartial1R395(q,bars),replayPartial1R395(q,bars,{firstR:1}));
 const ambiguous=bars.map((b,i)=>i===0?{...b,l:98.5,h:102}:b);
 const a=exitVariants405(q,{entry:100},ambiguous);
 assert.equal(a.PARTIAL_12R.reason,'STOP');assert.equal(a.PARTIAL_12R.partialTaken,false);
 const b=exitVariants405(q,{entry:100},bars);
 assert.equal(b.PARTIAL_12R.partialTaken,true);
 // First bar cannot fill at moved BE even if low crosses it.
 assert.equal(b.PARTIAL_12R.exitAt,q.first+M);
 assert.equal(b.PARTIAL_12R.reason,'STOP_GAP');
});
test('405 capped target never extends beyond planned TP and partial falls back if too close',()=>{
 const path=bars.map(b=>({...b,h:104,c:103}));
 const a=exitVariants405(q,{entry:100},path);
 assert.equal(a.BRACKET_CAP25R.exit,102.5);
 const small=exitVariants405({...q,target:101.1},{entry:100},path);
 assert.equal(small.BRACKET_CAP25R.exit,101.1);
 assert.equal(small.PARTIAL_12_CAP25R.partialEligible,false);
 assert.equal(small.PARTIAL_12_CAP25R.netBps,small.BRACKET_CAP25R.netBps);
});
test('405 frozen context, matched baseline on known subset, no holdout leaks or reset',()=>{
 const s=begin405(null,T);s.slot=T;
 const market={observedSlot:T,dayRegime:'TREND_UP',five:context.map(b=>[b.t,b.o,b.h,b.l,b.c])};
 freeze405(s,q,market,T);market.dayRegime='TREND_DOWN';settle405(s,q,raw,bars);
 const cell=s.cells['TRAIN/BTCUSDT/LONG'];assert.deepEqual(cell.RR13_DAY,[1,1,0,0,20,10,1,20,10,0]);
 freeze405(s,{...q,id:'b'},null,T);settle405(s,{...q,id:'b'},raw,bars);
 assert.equal(cell.PBD_BOUNDED[3],1);assert.equal(cell.PBD_BOUNDED[7],20);
 assert.equal(begin405(s,T+M),s);assert.equal(view405(s).automaticPromotion,false);
 s.cells['HOLDOUT/BTCUSDT/LONG']={RR13:[100,100,0,0,10000,10000,100,10000,10000,0]};
 assert.equal(train405(s,T),null);
 freeze405(s,{...q,first:T+7*D-M},T);assert.equal(s.boundary,1);
});
test('405 shadow does not change established canonical state',()=>{
 const a=stepCanonicalTiming(null,null,[],T,T+1,null,{enable404:true}),b=stepCanonicalTiming(null,null,[],T,T+1,null,{enable404:true,enable405:true});
 assert.equal(b.audit405.errors,0);delete b.audit405;assert.deepEqual(a,b);
});
