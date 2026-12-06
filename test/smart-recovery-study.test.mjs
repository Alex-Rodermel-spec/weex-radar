import test from 'node:test';
import assert from 'node:assert/strict';
import {recoverySeed,recoveryAt,recoveryOutcome,smartRecoveryReplay,replayObservedRecovery} from '../lib/smart-recovery-study.mjs';
const M=60000,at=105*M;
const bar=(t,c=100,v=100)=>({t,o:c,h:c+.01,l:c-.01,c,v,b:v/2});
const seedBars=Array.from({length:105},(_,i)=>bar(i*M,100+i*.01));
test('proxy volume gate uses only completed preceding 20 five-minute bars',()=>{
 const s=recoverySeed(seedBars,at);
 assert.equal(s.sign,1);assert.equal(s.volumeRatio,1);
 assert.equal(recoverySeed(seedBars.map((b,i)=>i>=100?{...b,v:120}:b),at),null);
 assert.equal(recoverySeed(seedBars.slice(1),at),null);
});
test('recovery requires pullback and subsequent close above previous two highs',()=>{
 const s={at,price:101.04,sign:1};
 const future=[bar(at,100.8),bar(at+M,100.9),bar(at+2*M,101.1)];
 const snap=a=>({at:a.at(-1).t+M,buy5:30,deltaPp:6,priceMove5Bps:15});
 assert.equal(recoveryAt(s,[...seedBars,...future.slice(0,1)],snap).recovered,false);
 const r=recoveryAt(s,[...seedBars,...future],snap);
 assert.equal(r.recovered,true);assert.equal(r.aligned,false);assert.equal(r.opposedPrice,true);assert.equal(r.improving,true);
});
test('common calendar exit, execution lag, costs and conservative stop-first',()=>{
 const path=Array.from({length:30},(_,i)=>bar(at+i*M));
 path[0]={...path[0],h:120,l:80}; // decision bar cannot be used as fill
 const a=recoveryOutcome(path,at,at,1);
 assert.equal(a.netBps,-26);assert.equal(a.reason,'HORIZON');
 path[1]={...path[1],h:102,l:99};
 const b=recoveryOutcome(path,at,at,1);
 assert.equal(b.reason,'AMBIGUOUS_STOP_FIRST');assert.equal(b.netBps,-76);
 assert.equal(recoveryOutcome(path.slice(0,-1),at,at,1),null);
});
test('skipped recovery contributes zero per seed, not a fictional winning trade',()=>{
 const bars=[...seedBars,...Array.from({length:30},(_,i)=>bar(at+i*M,101.04))];
 const s=smartRecoveryReplay(bars,()=>null);
 assert.equal(s.complete,1);assert.equal(s.all.all.models.recovery.entered,0);assert.equal(s.all.all.models.recovery.meanNetPerSeedBps,0);assert.equal(s.all.all.models.recovery.meanNetPerTradeBps,null);assert.equal(s.readyForPromotion,false);
});

test('observed rejection replay cannot fill before log timestamp; checks closed reference and complete path',()=>{
 const bars=[...seedBars,...Array.from({length:31},(_,i)=>bar(at+i*M,101.04))];
 const receipt={at,observedAt:at+30000,price:101.04,direction:'LONG'};
 const v=replayObservedRecovery(bars,receipt,()=>null);
 assert.equal(v.state,'OBSERVED');assert.equal(v.start,at+M);assert.equal(v.decisions.immediate,at+M);
 assert.equal(v.arms.immediate.netBps,-26);assert.equal(v.readyForPromotion,false);
 assert.equal(replayObservedRecovery(bars,{...receipt,price:100},()=>null).state,'REFERENCE_MISMATCH');
 assert.equal(replayObservedRecovery(bars,{...receipt,observedAt:at-1},()=>null).state,'INVALID');
 assert.equal(replayObservedRecovery(bars.slice(0,-1),receipt,()=>null).state,'PENDING');
 assert.equal(replayObservedRecovery(bars.filter(b=>b.t!==at+3*M),receipt,()=>null).state,'MISSING');
});
