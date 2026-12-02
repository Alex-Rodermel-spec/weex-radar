import test from 'node:test';
import assert from 'node:assert/strict';
import {minuteImpulseAudit,compactEarlyAudit} from '../lib/v110-minute-impulse.mjs';
const MIN=60000,base=Date.UTC(2026,11,2,8);
function bars(n=70){return Array.from({length:n},(_,i)=>{
 const p=i<37?100+(i%2)*0.4:100+(i%2)*0.01;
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
 assert.equal(compactEarlyAudit('CADUSDT',null,t).early,'UNAVAILABLE');
});
test('weak pressure is not a forecast and stale receipt is not fresh',()=>{
 const a=bars(),t=a.at(-1).closeTime;
 const x=minuteImpulseAudit(a,t+2000);
 assert.equal(x.current.side,'NONE');
 const audit=compactEarlyAudit('DOGEUSDT',{status:'ok',level:'WAIT',impulseAudit:x},t+92000);
 assert.equal(audit.fresh,false);
 assert.equal(audit.impulse,null);
});
