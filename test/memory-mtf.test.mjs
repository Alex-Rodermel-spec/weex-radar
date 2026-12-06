import test from 'node:test';
import assert from 'node:assert/strict';
import {aggregateClosed,closedNative,higherContext,freshHigher,mtfFilter} from '../lib/memory-mtf.mjs';
const M=60000,t=1800000000000;
const make=(step,count)=>Array.from({length:count},(_,i)=>({t:t-(count-i)*step*M,o:100+i*.2,c:100+i*.2+.18,h:100+i*.2+.2,l:100+i*.2-.02,v:100,b:70}));
const one=make(1,42),fifteen=make(15,100);
test('UTC-aligned 3m excludes incomplete and future candles, rejects gaps and duplicates',()=>{
 const at=t+2*M,rows=[...one,{...one.at(-1),t},{...one.at(-1),t:t+M}];
 const a=aggregateClosed(rows,1,3,at);assert.equal(a.at(-1).t,t-3*M);assert.equal(a.at(-1).v,300);assert.equal(a.at(-1).b,210);
 assert.equal(aggregateClosed(one.filter(b=>b.t!==t-M),1,3,at),null);
 assert.equal(aggregateClosed([...one,one.at(-1)],1,3,at),null);
});
test('native 15m parsing and all higher frames use only fully closed buckets',()=>{
 const raw=fifteen.map(b=>[b.t,b.o,b.h,b.l,b.c,b.v,b.t+15*M-1,0,0,b.b]);
 const bars=closedNative([...raw,[t,1,2,1,2,100,t+15*M-1,0,0,80]],15,t);
 assert.equal(bars.length,100);
 const h=higherContext(bars,t);assert.ok(h);assert.equal(h.frames[240].end,Math.floor(t/(240*M))*240*M);
 assert.equal(freshHigher(h,t+14*M),true);assert.equal(freshHigher(h,t+15*M),false);
});
test('compare twelve arms, context is not mandatory across all frames, missing source fails closed',()=>{
 const higher=higherContext(fifteen,t),row={live:{time:t,open:110,close:111,volume:100,takerBuyVolume:70}};
 const q=mtfFilter(row,one,higher);assert.equal(Object.keys(q.frames).length,7);assert.equal(Object.keys(q.arms).length,12);assert.equal(q.arms.trigger3,1);assert.equal(q.arms.contextLive3,1);assert.equal(q.arms.hierarchy3,1);assert.equal(q.tradeReady,false);
 const opposing={...higher,frames:{...higher.frames,15:{...higher.frames[15],dir:-1}}};
 assert.equal(mtfFilter(row,one,opposing).regime,'PULLBACK_CANDIDATE');
 assert.equal(mtfFilter(row,one,opposing).arms.contextLive3,1);
 assert.equal(mtfFilter(row,one,null).arms,null);
});
