import test from 'node:test';
import assert from 'node:assert/strict';
import {MINUTE as M,SPECS391,context391,arm391,advance391,createStudy391,stepStudy391,report391,qualified391} from '../lib/pullback-research-391.mjs';
const first=18000000, p={id:'a',symbol:'BTCUSDT',d:1,group:'CRYPTO',level:100,stop:98,take1:102,target:104,cost:10,first};
const b=(i,o,h,l,c)=>({t:first+i*M,o,h,l,c});
const ctx={atr:1,ema:100,origin:null,fib:null,levels:[104],micro:[],last:100.5};
const wick=b(0,100.1,100.4,99.5,100.2),fill=b(1,99.8,100.2,99.5,100.1);
const mirror=x=>200-x, short={...p,d:-1,level:100,stop:102,take1:98,target:96};
const flip=x=>({t:x.t,o:mirror(x.o),h:mirror(x.l),l:mirror(x.h),c:mirror(x.c)});
const sc={...ctx,ema:100,levels:[96],last:99.5};
function runSeed(seed=p,context=ctx,spec=SPECS391.FULL_120,wait=wick,entry=fill){
 const a=arm391(seed,spec,context);
 advance391(seed,a,spec,wait,context);
 assert.equal(a.state,'WAIT_FILL');assert.equal(a.confirmedAt,first+M);
 advance391(seed,a,spec,entry,context);return a;
}
test('LONG confirmed wick waits for next open, permits better price within frozen bracket',()=>{
 const a=runSeed();assert.equal(a.state,'OPEN');assert.equal(a.entry,99.8);assert.equal(a.entryAt,first+M);assert.equal(a.confirmation,'WICK');
});
test('SHORT is mirrored; better entry above planned level permitted',()=>{
 const a=runSeed(short,sc,SPECS391.FULL_120,flip(wick),flip(fill));assert.equal(a.state,'OPEN');assert.equal(a.entry,100.2);
});
test('control retains original breakout refusal at a better quote',()=>{
 const a=arm391(p,SPECS391.BREAKOUT_30,ctx);advance391(p,a,SPECS391.BREAKOUT_30,b(0,99.8,100.2,99.5,100),ctx);assert.equal(a.reason,'ENTRY_OUTSIDE_PLAN');
});
test('confirmation candle cannot be credited with entry or pre-entry profit',()=>{
 const a=arm391(p,SPECS391.FULL_120,ctx);advance391(p,a,SPECS391.FULL_120,wick,ctx);assert.equal(a.state,'WAIT_FILL');assert.equal(a.entry,undefined);assert.equal(a.gross,0);
});
test('a touched level alone is insufficient and runaway expires',()=>{
 const spec=SPECS391.PULLBACK_120,a=arm391(p,spec,ctx);advance391(p,a,spec,b(0,100.1,100.4,99.95,100.1),ctx);assert.equal(a.state,'WAIT_PULLBACK');
 for(let i=1;i<=10;i++)advance391(p,a,spec,b(i,100.8,101.2,100.7,101),ctx);
 assert.equal(a.reason,'NO_PULLBACK');assert.equal(a.entry,undefined);
});
test('hard stop or TP1 touched before confirmation invalidates',()=>{
 for(const bar of [b(0,100,100.3,97.9,100.2),b(0,100,102.2,99.5,101)]){const a=arm391(p,SPECS391.PULLBACK_120,ctx);advance391(p,a,SPECS391.PULLBACK_120,bar,ctx);assert.equal(a.reason,'INVALIDATED_BEFORE_ENTRY');}
});
test('near opposing resistance / support blocks both directions',()=>{
 for(const [seed,context,w,f] of [[p,{...ctx,levels:[100.5]},wick,fill],[short,{...sc,levels:[99.5]},flip(wick),flip(fill)]]){const a=runSeed(seed,context,SPECS391.FULL_120,w,f);assert.equal(a.reason,'NO_STRUCTURAL_ROOM');}
});
test('overextension relative to frozen EMA blocks late entry',()=>{
 const a=runSeed(p,{...ctx,ema:97});assert.equal(a.reason,'OVEREXTENDED');
});
test('structure target capped before confirmed opposing pivot',()=>{
 const a=runSeed();assert.ok(Math.abs(a.target-103.85)<1e-8);
});
test('partial TP1 accounts for half of gross and costs, stop applies only from future candle',()=>{
 const spec=SPECS391.FULL_120,a=runSeed();
 advance391(p,a,spec,b(2,100.5,102,100.4,101.7),ctx);
 assert.equal(a.remaining,.5);assert.equal(a.legs[0].reason,'TP1');assert.equal(a.costPaid,5);assert.equal(a.protected,true);assert.equal(a.state,'OPEN');
 const lock=a.stop;advance391(p,a,spec,b(3,100.1,100.2,99.8,100),ctx);
 assert.equal(a.state,'DONE');assert.equal(a.reason,'PROTECTED_STOP');assert.equal(a.costPaid,10);assert.equal(a.legs[1].price,lock);
 assert.ok(Math.abs(a.net-(a.gross-10))<1e-9);assert.ok(Math.abs(a.stress-(a.net-10))<1e-9);
});
test('short partial, protected residual, total costs once',()=>{
 const spec=SPECS391.FULL_120,a=runSeed(short,sc,spec,flip(wick),flip(fill));
 advance391(short,a,spec,flip(b(2,100.5,102,100.4,101.7)),sc);assert.equal(a.partial,true);assert.equal(a.protected,true);
 advance391(short,a,spec,flip(b(3,100.1,100.2,99.8,100)),sc);assert.equal(a.state,'DONE');assert.equal(a.costPaid,10);
});
test('stop wins OHLC ambiguity before imaginary partial or target',()=>{
 const a=runSeed();advance391(p,a,SPECS391.FULL_120,b(2,100,104.1,97.9,102),ctx);assert.equal(a.reason,'STOP');assert.equal(a.legs.length,1);assert.equal(a.costPaid,10);
});
test('opening gap through stop conservatively uses opening price',()=>{
 const a=runSeed();advance391(p,a,SPECS391.FULL_120,b(2,97.5,98.5,97,98),ctx);assert.equal(a.reason,'STOP_GAP');assert.equal(a.legs[0].price,97.5);
});
test('protection cannot use confirmation-bar close if price retraces; exit next open',()=>{
 const a=runSeed();advance391(p,a,SPECS391.FULL_120,b(2,100,102,99.9,99.95),ctx);
 assert.equal(a.pendingExit,'PROTECT_NEXT_OPEN');assert.equal(a.remaining,.5);
 advance391(p,a,SPECS391.FULL_120,b(3,99.7,100,99.5,99.8),ctx);assert.equal(a.reason,'PROTECT_NEXT_OPEN');assert.equal(a.legs[1].price,99.7);
});
test('closed microstructure deterioration triggers next-open exit, not same close',()=>{
 const a=runSeed();
 a.micro=[b(-6,101,101.4,100.8,101),b(-5,101,101.2,100.7,101),b(-4,100.9,101,100.2,100.7),b(-3,100.8,101.1,100.6,101),b(-2,101,101.2,100.7,101)];
 advance391(p,a,SPECS391.FULL_120,b(2,100.8,101,99.9,100.1),ctx);
 assert.equal(a.pendingExit,'CHOCH_NEXT_OPEN');assert.equal(a.state,'OPEN');
 advance391(p,a,SPECS391.FULL_120,b(3,100,100.2,99.8,100.1),ctx);assert.equal(a.reason,'CHOCH_NEXT_OPEN');assert.equal(a.exitAt,first+3*M);
});
test('H120 clock starts at actual entry, not initial signal',()=>{
 const spec=SPECS391.PULLBACK_120,a=runSeed(p,ctx,spec);
 for(let i=2;i<=119;i++)advance391(p,a,spec,b(i,100,100.2,99.9,100),ctx);
 assert.equal(a.state,'OPEN');advance391(p,a,spec,b(120,100,100.2,99.9,100),ctx);assert.equal(a.reason,'TIME');assert.equal(a.exitAt,a.entryAt+120*M);
});
test('time decay schedules next-open exit after stagnant half horizon',()=>{
 const spec=SPECS391.FULL_60,a=runSeed(p,ctx,spec);
 for(let i=2;i<=30;i++)advance391(p,a,spec,b(i,100,100.2,99.9,100),ctx);
 assert.equal(a.pendingExit,'DECAY_NEXT_OPEN');advance391(p,a,spec,b(31,99.9,100.1,99.8,100),ctx);assert.equal(a.reason,'DECAY_NEXT_OPEN');
});
test('Fib zone can be below breakout level, confirmed touch is not discarded',()=>{
 const fctx={...ctx,atr:1.5,ema:99.8,fib:{lo:99.0,hi:99.5,origin:98.1,extreme:101},origin:98.1,last:100.2};
 const spec=SPECS391.PULLBACK_120,a=arm391(p,spec,fctx),f=b(0,99.4,99.7,99.05,99.6);
 advance391(p,a,spec,f,fctx);assert.equal(a.state,'WAIT_FILL');assert.equal(a.touchKind,'FIB');
 advance391(p,a,spec,b(1,99.45,99.8,99.3,99.5),fctx);assert.equal(a.state,'OPEN');assert.equal(a.entry,99.45);
});
test('closed microstructure confirmation uses a previously confirmed pivot',()=>{
 const micro=[b(-6,100,100.2,99.9,100),b(-5,100,100.3,99.9,100.1),b(-4,100.1,100.5,100,100.2),b(-3,100,100.3,99.9,100.1),b(-2,100,100.4,99.9,100.2)];
 const c={...ctx,micro},spec=SPECS391.PULLBACK_120,a=arm391(p,spec,c);
 advance391(p,a,spec,b(0,100,100.7,99.99,100.6),c);assert.equal(a.confirmation,'CHOCH');assert.equal(a.state,'WAIT_FILL');
});
test('context uses only prior contiguous bars; future bars ignored and duplicates fail closed',()=>{
 const slot=first,bars=Array.from({length:180},(_,i)=>({t:slot-(180-i)*M,o:100,h:100.4,l:99.7,c:100.1}));
 const a=context391(p,{closedBars:bars},slot);assert.ok(a.atr>0);assert.deepEqual(context391(p,{closedBars:[...bars,b(0,100,999,1,100)]},slot),a);
 assert.equal(context391(p,{closedBars:[...bars,bars[15]]},slot),null);
});
test('missing confirmation fill is not a fabricated trade or skip',()=>{
 const a=arm391(p,SPECS391.FULL_120,ctx);advance391(p,a,SPECS391.FULL_120,wick,ctx);
 advance391(p,a,SPECS391.FULL_120,b(2,100.1,100.4,99.8,100.2),ctx);assert.equal(a.state,'MISSING');
});
test('study needs strict source continuity and never nominates from partial or incomplete data',()=>{
 const slot=first,s=createStudy391(slot,'TRAIN');
 const batch={policy:'market-memory-v1',slot,canonicalDecision:{slot,observedAt:slot+100},canonicalTiming:{slot,pending:[]},rows:[]};
 stepStudy391(s,batch,{groupOf:()=>null,session:()=>true});
 const report=report391(s);assert.equal(report.complete,false);assert.equal(report.ordersSent,0);assert.equal(report.automaticPromotion,false);assert.equal(report.fundingVerified,false);assert.ok(Object.values(report.selection).every(x=>x===null));
 assert.throws(()=>stepStudy391(s,{...batch,slot:slot+2*M},{groupOf:()=>null,session:()=>true}),/SOURCE_GAP/);
 assert.throws(()=>createStudy391(slot,'HOLDOUT'),/FROZEN_SELECTION/);
});
test('qualification rejects tiny sample, missing economics, all-win trick and negative stress',()=>{
 const z={measured:101,days:[1,2,3],expected:110,paired:110,missing:0,gains:200,losses:100,netBps:100,stressBps:50,pairedNet:30,pairedStress:10};
 assert.equal(qualified391(z,100),true);for(const v of [{measured:3},{losses:0},{pairedStress:-1},{stressBps:-1}])assert.equal(qualified391({...z,...v},100),false);
});
test('ATR-versus-cost is a separate ablation, not forced on every challenger',()=>{
 const seed={...p,stop:99.6,take1:102,cost:120},context={...ctx,atr:1.2},spec=SPECS391.PULLBACK_ATR_120;
 const w=b(0,100.1,100.4,99.65,100.2),f=b(1,99.8,100.2,99.7,100.1);
 const a=runSeed(seed,context,spec,w,f);assert.equal(a.reason,'LOW_ATR_VS_COST');
 const c=runSeed(seed,context,SPECS391.PULLBACK_120,w,f);assert.equal(c.state,'OPEN');
});
test('phase boundary excludes unsettled candidates without changing original study',()=>{
 const slot=first,s=createStudy391(slot,'TRAIN');
 s.slot=s.start+10080*M-2*M;s.cycles=10078;
 const at=s.slot+M,seed={...p,first:at+M,checkFrom:at,observedAt:at+1,key:'CRYPTO/LONG'};
 const batch={policy:'market-memory-v1',slot:at,canonicalDecision:{slot:at,observedAt:at+1},canonicalTiming:{slot:at,pending:[seed]},rows:[]};
 const before=JSON.stringify(batch);stepStudy391(s,batch,{groupOf:()=> 'CRYPTO',session:()=>true});
 assert.equal(s.boundaryRefused,1);assert.equal(s.pending.length,0);assert.equal(JSON.stringify(batch),before);
});
test('a complete minute timeline without all configured market bars is not a complete source',()=>{
 const s=createStudy391(first,'TRAIN');s.slot=s.start+10080*M-2*M;s.cycles=10079;
 const at=s.slot+M, batch={policy:'market-memory-v1',slot:at,canonicalDecision:{slot:at,observedAt:at+1},canonicalTiming:{slot:at,pending:[]},rows:[]};
 stepStudy391(s,batch,{groupOf:()=> 'CRYPTO',session:()=>true,expectedSymbols:['BTCUSDT','ETHUSDT']});
 const r=report391(s);assert.equal(r.checked,10080);assert.equal(r.marketMissing,2);assert.equal(r.complete,false);
});
