import test from 'node:test';
import assert from 'node:assert/strict';
import {minuteImpulseAudit,compactEarlyAudit,classifyPressureV2,classifyPullbackV3} from '../lib/v110-minute-impulse.mjs';
const MIN=60000,base=Date.UTC(2026,11,2,8);
function bars(n=70){return Array.from({length:n},(_,i)=>{
 const p=i<48?100+(i%2)*0.4:100+(i%2)*0.01;
 return {closeTime:base+i*MIN,open:p,high:p+0.02,low:p-0.02,close:p,volume:100};
});}
test('candidate is frozen before later candles and first strong hits survive retrace',()=>{
 const a=bars(),i=60;
 a[i]={...a[i],open:100,close:100.04,high:100.05,low:99.99,volume:200};
 const first=minuteImpulseAudit(a.slice(0,i+1),a[i].closeTime+2000);
 assert.equal(first.current.side,'LONG');
 for(let k=i+1;k<=i+5;k++){
  const p=k===i+2?100.7:100.04;
  a[k]={...a[k],open:p,close:p,high:p+.01,low:p-.01};
 }
 const next=minuteImpulseAudit(a.slice(0,i+6),a[i+5].closeTime+2000);
 assert.equal(next.matured[5].replay,first.current.side);
 assert.equal(next.matured[5].up50,2);
 assert.equal(next.matured[5].closeBps,0);
 assert.equal(next.matured[5].down50,null);
});
test('future close, stale data and missing minutes do not become observations',()=>{
 const a=bars(),t=a.at(-1).closeTime;
 assert.equal(minuteImpulseAudit(a,t),null);
 assert.equal(minuteImpulseAudit(a,t+91000),null);
 const g=a.filter((_,i)=>i!==a.length-3);
 const x=minuteImpulseAudit(g,t+2000);
 assert.equal(x.current.reason,'MISSING_CONTIGUOUS_HISTORY');
 assert.equal(x.matured[5],null);
 assert.equal(compactEarlyAudit('EURUSDT',null,t).early,'UNAVAILABLE');
});
test('weak pressure is not a forecast and stale receipt is not fresh',()=>{
 const a=bars(),t=a.at(-1).closeTime;
 const x=minuteImpulseAudit(a,t+2000);
 assert.equal(x.current.side,'NONE');
 const audit=compactEarlyAudit('DOGEUSDT',{status:'ok',level:'WAIT',impulseAudit:x},t+92000);
 assert.equal(audit.fresh,false);
 assert.equal(audit.impulse,null);
});

function pressureFixture(side='LONG'){
 const a=bars(),i=60,s=side==='LONG'?1:-1;
 // No compression dependence: flat earlier candles, aggregate rather than
 // single-minute volume spike. Three modest consecutive bodies.
 for(let k=i-23;k<=i-3;k++)a[k]={...a[k],open:100,close:100,high:100.04,low:99.96,volume:100};
 for(let k=0;k<3;k++){
  const o=100+s*k*.04,p=100+s*(k+1)*.04;
  a[i-2+k]={...a[i-2+k],open:o,close:p,high:Math.max(o,p)+.01,low:Math.min(o,p)-.01,volume:105};
 }
 return {a,i,s};
}
test('challenger catches sustained pressure in both directions without one-minute volume spike',()=>{
 for(const side of ['LONG','SHORT']){
  const {a,i}=pressureFixture(side);
  const r=minuteImpulseAudit(a.slice(0,i+1),a[i].closeTime+2000);
  assert.equal(r.challenger.side,side);
  assert.equal(r.current.side,'NONE');
  assert.equal(r.challenger.relativeVolume3,1.05);
  assert.equal(compactEarlyAudit('ALGOUSDT',{status:'ok',level:'WAIT',impulseAudit:r},a[i].closeTime+2000).impulseV2.side,side);
 }
});
test('challenger rejects insufficient volume, no contiguous history and a mature extension',()=>{
 const {a,i}=pressureFixture();
 const p=a.slice(0,i+1);
 assert.equal(classifyPressureV2(p.filter((_,k)=>k!==i-5)).reason,'MISSING_CONTIGUOUS_HISTORY');
 const weak=p.map((b,k)=>k>=i-2?{...b,volume:40}:b);
 assert.equal(classifyPressureV2(weak).reason,'WEAK_AGGREGATE_VOLUME');
 const old=p.map((b,k)=>k===i-5?{...b,open:99.5,close:99.5,high:99.54,low:99.46}:b);
 assert.equal(classifyPressureV2(old).reason,'ALREADY_EXTENDED');
});
test('same anchor scores challenger before later candles and records adverse-first',()=>{
 for(const side of ['LONG','SHORT']){
  const {a,i,s}=pressureFixture(side),p=a[i].close;
  const before=minuteImpulseAudit(a.slice(0,i+1),a[i].closeTime+2000);
  for(let k=1;k<=5;k++){
   const price=p*(1+(k===1?-s*.006:k===3?s*.007:0));
   a[i+k]={...a[i+k],open:price,close:price,high:price+.01,low:price-.01};
  }
  const later=minuteImpulseAudit(a.slice(0,i+6),a[i+5].closeTime+2000);
  const m=later.matured[5];
  assert.equal(m.replayV2,before.challenger.side);
  assert.equal(m.comparison.v2.status,'ADVERSE_FIRST');
  assert.equal(m.comparison.v2.favorableMinute,3);
  assert.equal(m.comparison.v2.adverseMinute,1);
  assert.equal(m.comparison.v1.status,'NO_CANDIDATE');
 }
});

test('V3 observes first early pullback recovery on both sides, before seed is exceeded',()=>{
 for(const side of ['LONG','SHORT']){
  const {a,i,s}=pressureFixture(side),p=a[i].close;
  const set=(k,o,v)=>{a[i+k]={...a[i+k],open:o,close:v,high:Math.max(o,v)+.01,low:Math.min(o,v)-.01,volume:105}};
  const dip=p*(1-s*.001),recovery=p*(1-s*.0005);
  set(1,p,dip);set(2,dip,recovery);
  const frozen=minuteImpulseAudit(a.slice(0,i+3),a[i+2].closeTime+2000);
  assert.equal(frozen.pullback.side,side);
  assert.equal(frozen.pullback.seedAgeMinutes,2);
  assert.equal(frozen.pullback.pullbackBps,10);
  assert.equal(frozen.pullback.pastSeedBps,-5);
  const extended=a.slice(0,i+3);
  const q=p*(1+s*.004);
  extended[i+2]={...extended[i+2],close:q,high:Math.max(dip,q)+.01,low:Math.min(dip,q)-.01};
  assert.equal(classifyPullbackV3(extended).side,'NONE');
  for(let k=3;k<=7;k++){
   const v=recovery*(1+(k===3?-s*.003:k===5?s*.006:0));set(k,v,v);
  }
  const later=minuteImpulseAudit(a.slice(0,i+8),a[i+7].closeTime+2000);
  assert.equal(later.matured[5].replayV3,side);
  assert.equal(later.matured[5].riskComparison.v3.status,'STOP_FIRST');
  assert.equal(later.matured[5].riskComparison.v3.minute,1);
  assert.equal(later.matured[5].riskComparison.v3.afterCostProxyBps,-52);
 }
});
