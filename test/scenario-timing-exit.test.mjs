import test from 'node:test';
import assert from 'node:assert/strict';
import {timingExitPaths,stepTimingExit} from '../lib/scenario-timing-exit.mjs';
const m=60000,t=1800000000000,seed={d:1,first:t,stop:95,target:110};
const bars=()=>Array.from({length:30},(_,i)=>({t:t+i*m,o:100,h:101,l:99,c:100}));
test('same calendar exit and delay arms, no invented entry on cancelled setup',()=>{
 const a=bars(),r=timingExitPaths(seed,a);assert.equal(r.length,15);assert.ok(r.every(x=>x.calendarEnd===t+30*m));assert.equal(r.find(x=>x.delay===3).entryAt,t+3*m);
 a[1].l=94;const x=timingExitPaths(seed,a);assert.equal(x[0].reason,'STOP');assert.equal(x.find(x=>x.delay===3).status,'SKIPPED');assert.equal(timingExitPaths(seed,a.slice(1)),null);
});
test('reversal only exits next open; both touches stop first',()=>{
 const a=bars();a[0].c=99.9;a[1].c=99.8;a[2].o=99.7;
 const r=timingExitPaths(seed,a);assert.equal(r[1].reason,'REVERSAL_NEXT_OPEN');assert.equal(r[1].exitAt,t+2*m);assert.equal(r[1].exit,99.7);
 a[0].l=94;a[0].h=111;assert.equal(timingExitPaths(seed,a)[1].reason,'STOP');
});
test('freeze and carry separately without a phone signal',()=>{
 const row={symbol:'BTCUSDT',live:{time:t},closedBars:[],scenario:{stage:'BREAK_OBSERVED',observedAt:t+1000,state:{d:1,impulseId:'a'},hits:[{zone:'fib',minutes:3,plan:{stop:95,target:110,netRR:2}}]}};
 const p=stepTimingExit(null,row,t+2000);assert.equal(p.pending[0].first,t+2*m);assert.equal(p.ordersSent,0);assert.equal(p.outcomes.length,0);
 const next={symbol:'BTCUSDT',live:{time:t+32*m},closedBars:bars().map(b=>({...b,t:b.t+2*m}))};
 const q=stepTimingExit(p,next,t+32*m+2000);assert.equal(q.outcomes[0].arms.length,15);assert.equal(q.pending.length,0);
});

test('protect 1R uses completed close, not intrabar high and only next candle',()=>{
 const a=bars();a[0]={...a[0],h:106,l:98,c:105};a[1]={...a[1],o:105,h:106,l:100,c:101};
 const r=timingExitPaths(seed,a).find(x=>x.delay===0&&x.exitPolicy==='PROTECT_1R');assert.equal(r.reason,'PROTECTED_STOP');assert.equal(r.exitAt,t+2*m);assert.ok(Math.abs(r.netBps)<1e-8);
});
