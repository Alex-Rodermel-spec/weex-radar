import test from 'node:test';
import assert from 'node:assert/strict';
import {sequenceDecision,sequenceReplay} from '../lib/sequence-ablation-study.mjs';
const m=60000,base=Date.UTC(2026,11,1);
test('sequential confirmation is causal, symmetric and can expire without a decision',()=>{
 for(const sign of [1,-1]){
 const seed={at:base,price:100,sign};
 const f=(i,move,extra={})=>({at:base+i*m,price:100*(1+sign*move/10000),rsi:50,relVolume:1.2,fast:sign,flow:sign,...extra});
 const frames=[f(1,3),f(2,12,{relVolume:.8}),f(3,18)];
 assert.equal(sequenceDecision(seed,frames.slice(0,1)).state,'WATCH');
 assert.equal(sequenceDecision(seed,frames.slice(0,2)).state,'WATCH');
 assert.equal(sequenceDecision(seed,frames).delay,3);
 assert.equal(sequenceDecision(seed,frames,'volume').delay,2);
 assert.equal(sequenceDecision(seed,[f(1,-30)]).reason,'ADVERSE');
 assert.equal(sequenceDecision(seed,[f(1,70)]).reason,'EXTENDED');
 assert.equal(sequenceDecision(seed,[f(1,70)],'extension').delay,1);
 assert.equal(sequenceDecision(seed,[f(2,12)]).state,'UNKNOWN');
 assert.equal(sequenceDecision(seed,[f(1,12,{flow:null})]).state,'WATCH');
 }
});
test('replay keeps identical seed cohort, purged split and seven horizons',()=>{
 const rows=Array.from({length:1000},(_,i)=>{const c=100+Math.sin(i/4);return {t:base+i*m,o:c,h:c+.1,l:c-.1,c,v:100,b:60}});
 const r=sequenceReplay(rows,a=>({at:a.at(-1).t+m,sign:1}));
 assert.ok(r.complete>0);assert.ok(r.pending>0);
 for(const x of Object.values(r.all)){assert.equal(x.anchors,r.complete);assert.ok(x.selected<=x.anchors);assert.equal(Object.keys(x.perSeedNetBps).length,7);}
 assert.equal(r.all.immediate.selected,r.complete);
 assert.equal(r.readyForPromotion,false);assert.equal(r.ordersSent,0);
});
