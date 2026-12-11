import test from 'node:test';
import assert from 'node:assert/strict';
import {stepSelfEvolution,selfEvolutionSummary} from '../lib/self-evolution.mjs';
const M=60000,DAY=1440*M,T=1800000000000,S='BTCUSDT',U=[S];
const candle=(t,o=100,c=100)=>({t,o,c,h:Math.max(o,c)+.1,l:Math.min(o,c)-.1});
const row=(slot,bars,fib={})=>({symbol:S,at:slot+1000,live:{time:slot},closedBars:bars,fib});
const breakout=slot=>Array.from({length:13},(_,i)=>candle(slot-(13-i)*M,100,i===12?101:100));
test('no Fibonacci breakout freezes a future hypothetical entry; duplicate does not add it',()=>{
 const s=stepSelfEvolution(null,[row(T,breakout(T))],T,T+2000,U);
 assert.equal(s.pending[S].directions.B4_FIB,0);
 assert.equal(s.pending[S].directions.B4,1);
 assert.equal(s.pending[S].first,T+2*M);
 assert.equal(s.pending[S].end,T+17*M);
 assert.deepEqual(stepSelfEvolution(s,[],T,T+3000,U),s);
});
test('settles only complete closed future bars, includes costs, no live outputs',()=>{
 let s=stepSelfEvolution(null,[row(T,breakout(T))],T,T+2000,U);
 const bars=Array.from({length:15},(_,i)=>candle(T+(i+2)*M,100,101));
 for(let k=1;k<=17;k++)s=stepSelfEvolution(s,k===17?[row(T+k*M,bars)]:[],T+k*M,T+k*M+2000,U);
 assert.equal(s.days[0].measured,1);
 assert.equal(s.days[0].arms.B4.trades,1);
 assert.ok(Math.abs(s.days[0].arms.B4.net-74)<1e-8);
 assert.equal(s.days[0].arms.B4_FIB.trades,0);
 assert.equal(selfEvolutionSummary(s).ordersSent,0);
 assert.equal(selfEvolutionSummary(s).changesLiveSignals,false);
});
test('missing future candles are not fabricated returns',()=>{
 let s=stepSelfEvolution(null,[row(T,breakout(T))],T,T+2000,U);
 for(let k=1;k<=19;k++)s=stepSelfEvolution(s,[],T+k*M,T+k*M+2000,U);
 assert.equal(s.days[0].measured,0);assert.equal(s.days[0].missing,1);
 assert.equal(s.days[0].arms.B4.trades,0);
});
test('stale or absent data cannot create an entry',()=>{
 const s=stepSelfEvolution(null,[row(T,breakout(T))],T,T+31002,U);
 assert.equal(Object.keys(s.pending).length,0);assert.equal(s.days[0].missing,1);
});
const metric=(net=0,trades=0)=>({net,stress:net-trades*10,trades,positive:trades,mae:0});
function goodDay(){return {expected:72,measured:72,missing:0,arms:{B4_FIB:metric(100,10),B4:metric(1000,40),B8:metric(900,40),B12:metric(-200,40)}};}
test('train winner frozen, independent holdout selects research model, monitor failure rolls back',()=>{
 let s=stepSelfEvolution(null,[],T,T+2000,U);
 s.days={0:goodDay(),1:goodDay(),2:goodDay()};s.slot=T+3*DAY-M;
 s=stepSelfEvolution(s,[],T+3*DAY,T+3*DAY+2000,U);
 assert.equal(s.candidate,'B4');assert.equal(s.selected,'B4_FIB');
 s.days[3]=goodDay();s.days[4]=goodDay();s.days[5]=goodDay();s.slot=T+6*DAY-M;
 s=stepSelfEvolution(s,[],T+6*DAY,T+6*DAY+2000,U);
 assert.equal(s.selected,'B4');assert.equal(s.status,'PAPER_CHALLENGER_SELECTED');
 s.slot=T+9*DAY-M;
 s=stepSelfEvolution(s,[],T+9*DAY,T+9*DAY+2000,U);
 assert.equal(s.selected,'B4_FIB');assert.equal(s.lastDecision.reason,'PAPER_ROLLBACK');
});
test('missing calendar blocks prevent promotion despite positive sampled trades',()=>{
 let s=stepSelfEvolution(null,[],T,T+2000,U);
 s.days=Object.fromEntries([0,1,2].map(i=>[i,{...goodDay(),expected:40,measured:40}]));
 s.slot=T+3*DAY-M;
 s=stepSelfEvolution(s,[],T+3*DAY,T+3*DAY+2000,U);
 assert.equal(s.candidate,null);assert.equal(s.selected,'B4_FIB');
});
