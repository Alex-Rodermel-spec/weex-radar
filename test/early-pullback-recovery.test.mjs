import test from 'node:test';
import assert from 'node:assert/strict';
import {recoverEarlyPullback} from '../lib/early-pullback-recovery.mjs';
import {normalizeEarlyArchiveRow,mergeEarlyArchive} from '../lib/early-journal.mjs';
const MIN=60000,now=Date.UTC(2026,11,2,12),sentAt=now-24*60*MIN+15000;
const first=Math.ceil((sentAt+1)/MIN)*MIN;
const windows=Object.fromEntries([5,15,30].map(h=>[h,{status:'NO_DATA'}]));
const alert={symbol:'ETHUSDT',direction:'LONG',watchType:'PRE_BREAK',entry:100,sentAt,windows,confirmation:null};
const candles=Array.from({length:30},(_,i)=>[first+i*MIN,100,100.1,99.9,100,1]);
test('archive preserves actual boundary and merges without replacing old measurements',()=>{
 assert.equal(normalizeEarlyArchiveRow({...alert,invalidationPrice:99},now).invalidationPrice,99);
 assert.equal(normalizeEarlyArchiveRow({...alert,invalidationPrice:101},now).invalidationPrice,undefined);
 const result=mergeEarlyArchive([alert],[{...alert,invalidationPrice:99}],now);
 assert.equal(result.changed,true);assert.equal(result.rows[0].invalidationPrice,99);
});
test('recovers old full path, never fabricates unknown boundary, excludes removed CAD',async()=>{
 let calls=0;
 const r=await recoverEarlyPullback([alert,{...alert,symbol:'CADUSDT'}],now,{fetchImpl:async url=>{
  calls++;assert.match(url,/historyKlines/);assert.match(url,new RegExp('startTime='+first));
  return {ok:true,text:async()=>JSON.stringify(candles)};
 }});
 assert.equal(calls,1);assert.equal(r.rows.length,1);assert.equal(r.rows[0].pullbackStudy.condition,'BOUNDARY_UNKNOWN');
 assert.equal(r.rows[0].pullbackStudy.conditional,null);
 assert.equal(mergeEarlyArchive([alert],r.rows,now).rows[0].pullbackStudy.fixed.length,5);
});
test('incomplete history never yields result',async()=>{
 const r=await recoverEarlyPullback([alert],now,{fetchImpl:async()=>({ok:true,text:async()=>JSON.stringify(candles.slice(1))})});
 assert.equal(r.rows.length,0);assert.equal(r.failed,1);
});
