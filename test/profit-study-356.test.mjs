import test from 'node:test';import assert from 'node:assert/strict';
import {advanceArm,stepProfitStudy,profitStudyView,VARIANTS} from '../lib/profit-study-356.mjs';
const M=60000,t=1800000000000,now=t+2000;
const p={id:'a',symbol:'BTCUSDT',d:1,first:t+2*M,checkFrom:t,observedAt:now,level:100,stop:98,take1:103,target:106,cost:30,plan:{rewardBps:570},room:{state:'CLEAR',barrier:null}};
const bar=(n,o=100,c=100,h=Math.max(o,c)+.05,l=Math.min(o,c)-.05)=>({t:t+n*M,o,c,h,l});
test('reversal waits next open; stop and target remain active',()=>{
 const a={state:'WAIT',scheduled:p.first};const spec=VARIANTS.REVERSAL_30;
 advanceArm(p,a,spec,bar(2,100,99.9));advanceArm(p,a,spec,bar(3,99.9,99.7));assert.equal(a.state,'OPEN');assert.equal(a.exitNext,true);
 advanceArm(p,a,spec,bar(4,99.6,100));assert.equal(a.reason,'REVERSAL_NEXT_OPEN');assert.equal(a.exit,99.6);
});
test('protect only after closed 1R and never ignores original stop',()=>{
 const a={state:'WAIT',scheduled:p.first};const spec=VARIANTS.PROTECT_30;
 advanceArm(p,a,spec,bar(2,100,102.2));assert.equal(a.state,'OPEN');assert.ok(a.stop>100);
 advanceArm(p,a,spec,bar(3,102.2,100.2));assert.equal(a.reason,'PROTECTED_STOP');assert.ok(a.net>0);
 const b={state:'WAIT',scheduled:p.first};advanceArm(p,b,spec,bar(2,100,103,107,97));assert.equal(b.reason,'STOP');
});
test('four hour path is streamed over rolling 220-minute history, all horizons measured, no wallet changes',()=>{
 let s=stepProfitStudy(null,{slot:t,pending:[p]},[],t,now);
 for(let i=1;i<=242;i++){const slot=t+i*M,rows=[{symbol:p.symbol,closedBars:Array.from({length:Math.min(i,220)},(_,j)=>bar(Math.max(0,i-220)+j))}];s=stepProfitStudy(s,{slot,pending:[]},rows,slot,slot+1000);}
 assert.equal(s.resolved,1);assert.equal(s.pending.length,0);const a=s.cohorts.TRAIN;
 for(const k of ['H15','BASE_30','H60','H120','H240']){assert.equal(a[k].measured,1);assert.equal(a[k].net,-30);}
 assert.equal(s.recent[0].arms.H240.exitAt,p.first+240*M);assert.equal(profitStudyView(s,s.slot+1000).changesPortfolio,false);assert.equal(profitStudyView(s,s.slot+1000).validated,false);
});
test('missing bars explicit; no false profit or promotion',()=>{
 let s=stepProfitStudy(null,{slot:t,pending:[p]},[],t,now);const slot=t+5*M;s=stepProfitStudy(s,{slot,pending:[]},[],slot,slot+1000);
 assert.equal(s.resolved,1);assert.equal(s.cohorts.TRAIN.H240.missing,1);assert.equal(s.cohorts.TRAIN.H240.measured,0);
});
test('room blocks entry, retest requires next future open',()=>{
 const a={state:'WAIT',scheduled:null};const spec=VARIANTS.RETEST_SMART_60;
 advanceArm(p,a,spec,bar(2,100,100.2));assert.equal(a.scheduled,t+4*M);assert.equal(a.state,'WAIT');
 advanceArm(p,a,spec,bar(3,100.2,100.2));assert.equal(a.state,'WAIT');advanceArm(p,a,spec,bar(4,100.2,100.3));assert.equal(a.entryAt,t+4*M);
 const b={state:'WAIT',scheduled:p.first};advanceArm({...p,room:{state:'BLOCKED'}},b,VARIANTS.ROOM_SMART_60,bar(2));assert.equal(b.reason,'ROOM_BLOCKED');
});
