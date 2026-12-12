import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyChoch,stepChochComparison,chochComparisonView} from '../lib/fib-choch-comparison.mjs';
const M=60000,T=1800000180000;
function sample(d=1){
 const levels=[100,102,105,109,104,99,95,98,102,105,101,96,91,94,97,100,103,107];
 const bars=levels.flatMap((c,i)=>Array.from({length:3},(_,j)=>{
  const t=T-(levels.length*3-i*3-j)*M,v=i===17?20:10,b=i===17?16:5;
  return {t,o:d===1?c:200-c,c:d===1?c:200-c,h:(d===1?c:200-c)+.5,l:(d===1?c:200-c)-.5,v,b:d===1?b:v-b};
 }));
 return {symbol:'ETHUSDT',group:'CRYPTO',at:T+1000,live:{time:T},sessionPreference:'IN_MODEL_SESSION',book:{spreadBps:1},closedBars:bars,fib:{60:{state:'WAIT_PULLBACK',slot:T},240:{state:'WAIT_PULLBACK',slot:T}}};
}
test('A/B/C share confirmed directional CHoCH with no Fibonacci requirement in B/C',()=>{
 for(const d of [1,-1]){
  const r=sample(d),q=classifyChoch(r,T,T+2000);
  assert.equal(q.reason,'CANDIDATE');assert.equal(q.d,d);assert.equal(q.frame,3);assert.ok(q.pivotKnownAt<=T-3*M);
  assert.deepEqual(q.arms,{A_FIB_CHOCH:false,B_CHOCH:true,C_CHOCH_FLOW_ATR:true});
  r.fib[60]={state:'TOUCHED',slot:T,touchAt:T-M,d,origin:d===1?90:110,id:'test'};
  assert.equal(classifyChoch(r,T,T+2000).arms.A_FIB_CHOCH,true);
  r.fib[60]={state:'UNAVAILABLE'};
  assert.equal(classifyChoch(r,T,T+2000).arms.A_FIB_CHOCH,null);
  assert.equal(classifyChoch(r,T,T+31002).reason,'STALE_OR_SESSION');
 }
});
test('matched paths distinguish skipped opportunities, missing, and unknown',()=>{
 const r=sample(),s=stepChochComparison(null,[r],T,T+2000);
 assert.equal(s.pending.length,1);const p=s.pending[0];assert.equal(p.first,T+2*M);
 const a=Array.from({length:15},(_,i)=>({t:p.first+i*M,o:100,c:101,h:101,l:99}));
 const end=p.first+15*M;
 const q=stepChochComparison(s,[{symbol:r.symbol,closedBars:a}],end,end+2000);
 const v=chochComparisonView(q),arms=Object.fromEntries(v.cohorts[0].arms.map(x=>[x.arm,x]));
 assert.equal(arms.A_FIB_CHOCH.skipped,1);assert.equal(arms.A_FIB_CHOCH.positive,0);
 assert.equal(arms.B_CHOCH.entered,1);assert.ok(Math.abs(arms.B_CHOCH.meanNetBps-73)<1e-8);
 assert.ok(Math.abs(arms.B_CHOCH.meanLiftPerPairedOpportunityBps-73)<1e-8);
 assert.equal(v.automaticPromotion,false);
 const unknown=structuredClone(s);unknown.pending[0].arms.A_FIB_CHOCH=null;
 const x=chochComparisonView(stepChochComparison(unknown,[{symbol:r.symbol,closedBars:a}],end,end+2000)).cohorts[0].arms;
 assert.equal(x[0].unknown,1);assert.equal(x[1].pairedA,0);
 const missing=chochComparisonView(stepChochComparison(s,[],end+3*M,end+3*M+2000)).cohorts[0].arms;
 assert.ok(missing.every(x=>x.missing===1&&x.entered===0));
 assert.equal(stepChochComparison(s,[r],T,T+3000),s);
});
