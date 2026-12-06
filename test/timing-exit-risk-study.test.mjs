import test from 'node:test';
import assert from 'node:assert/strict';
import {riskSnapshot,compareExits,timingExitReplay} from '../lib/timing-exit-risk-study.mjs';
const m=60000,base=Date.UTC(2026,11,1);
const bars=values=>values.map((c,i)=>({t:base+i*m,o:c,h:c+.05,l:c-.05,c,v:100,b:60}));
test('risk proxy only uses fully closed 5m/10m bars and treats missing context as unknown',()=>{
 const rows=bars(Array.from({length:250},(_,i)=>100+i*.02));
 rows.at(-1).v=50;
 assert.equal(riskSnapshot(rows,base+250*m,1).state,'MULTI_RSI_WEAK_VOLUME');
 assert.equal(riskSnapshot(rows,base+250*m,-1).state,'OTHER');
 assert.equal(riskSnapshot(rows.slice(-100),base+250*m,1).state,'UNKNOWN');
});
test('matched exits retain hard stop and use worse gap open, symmetric sides',()=>{
 for(const sign of [1,-1]){
 const rows=bars(Array.from({length:300},(_,i)=>i<21?100:100-sign));
 const r=compareExits({at:base+19*m,sign,bars:rows,now:base+300*m,context:{atr:.2,pivot:100-sign*.4,price:100}});
 assert.equal(r.state,'OBSERVED');
 assert.equal(r.result.fixed.horizons[5].exitReason,'STOP_OPEN');
 assert.equal(r.result.fixed.horizons[5].netBps,-126);
 assert.equal(r.result.dynamic.horizons[240].netBps,-126);
 assert.equal(r.result.structure.horizons[15].stopped,true);
 }
});
test('timing and exit panels compare identical eligible rows, never promote',()=>{
 const rows=bars(Array.from({length:1000},(_,i)=>100+Math.sin(i/4)*.5));
 const r=timingExitReplay(rows,a=>({at:a.at(-1).t+m,sign:1}));
 assert.ok(r.complete>0);assert.ok(r.pending>0);
 const p=r.all.all;
 for(const d of [0,1,3,5,10,15])assert.equal(p.timing[d][15].n,r.complete);
 assert.equal(p.timing[0][15].pairedDeltaBps,0);
 for(const x of Object.values(p.exits))assert.equal(x.n,p.exitN);
 assert.equal(r.readyForPromotion,false);
});
