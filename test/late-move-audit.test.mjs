import test from 'node:test';
import assert from 'node:assert/strict';
import {lateMoveAudit} from '../lib/late-move-audit.mjs';
const MIN=60000,base=Date.UTC(2026,11,4,4);
function bars(sign){
 return Array.from({length:16},(_,i)=>{
 const p=100+sign*i*.09;return {closeTime:base+i*MIN,open:p,close:p,high:p+.01,low:p-.01};
 });
}
test('large directional movement at extreme is chase evidence, not an entry',()=>{
 for(const [sign,side,other] of [[1,'LONG','SHORT'],[-1,'SHORT','LONG']]){
  const b=bars(sign),now=b.at(-1).closeTime+2000;
  const r=lateMoveAudit('BTCUSDT',b,now);
  assert.equal(r[side].status,'POSSIBLE_CHASE');
  assert.equal(r[other].status,'NOT_EXTENDED');assert.equal(r.shadowOnly,true);
  assert.equal(lateMoveAudit('BTCUSDT',b.slice(1),now).status,'UNKNOWN');
  assert.equal(lateMoveAudit('BTCUSDT',b,now+100000).status,'UNKNOWN');
  const g=b.map((x,i)=>i===14?{...x,high:x.high+2,low:x.low-2}:x);
  assert.equal(lateMoveAudit('BTCUSDT',g,now)[side].status,'EXTENDED_WITH_RETREAT');
 }
});
