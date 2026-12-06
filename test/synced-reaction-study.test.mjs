import test from 'node:test';
import assert from 'node:assert/strict';
import {syncedReaction,synchronizedReactionReplay} from '../lib/synced-reaction-study.mjs';
const M=60000,at=30*M;
const bar=(t,o=100,c=100,b=50)=>({t,o,c,h:Math.max(o,c)+.001,l:Math.min(o,c)-.001,v:100,b});
test('price and volume use identical fixed 5m window; opposite pressure is not a data error',()=>{
 const rows=Array.from({length:10},(_,i)=>bar(at-(10-i)*M,100,i===9?101:100,i>=5?20:50));
 const p=syncedReaction(rows,at);
 assert.equal(p.state,'OPPOSED');assert.equal(p.price,1);assert.equal(p.pressure,-1);assert.equal(p.buy,20);assert.equal(p.accelerating,true);
 assert.equal(syncedReaction(rows.slice(1),at),null);
 assert.equal(syncedReaction(rows.map((x,i)=>i===8?{...x,b:101}:x),at),null);
});
test('nonoverlapping 30m windows, paired outcomes, no automatic promotion',()=>{
 const rows=Array.from({length:90},(_,i)=>bar(i*M,100,i===29||i===59?101:100,20));
 const r=synchronizedReactionReplay(rows);
 assert.equal(r.all.n,2);assert.equal(r.all.groups.OPPOSED.n,2);
 assert.equal(r.all.groups.OPPOSED.models.continuation.entered,2);
 assert.equal(r.all.groups.OPPOSED.models.reversal.entered,2);
 assert.equal(r.spacingMinutes,30);assert.equal(r.readyForPromotion,false);
});
