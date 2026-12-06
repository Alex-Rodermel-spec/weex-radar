import test from 'node:test';
import assert from 'node:assert/strict';
import {acceleration,elephant,marketPhase,megaCore,evaluateFrozen} from '../lib/memory-core.mjs';
const M=60000,t=1800000000000;
const bars=Array.from({length:40},(_,i)=>({t:t+(i-40)*M,o:100+i*.1,c:100+i*.1+.09,h:100+i*.1+.1,l:100+i*.1-.01,v:i===39?200:100,b:i===39?180:50}));
const old={symbol:'ALGOUSDT',at:t-M+10000,book:{receivedAt:t-M+10000,lastUpdateId:1,mid:103,spreadBps:1,bidShare:50,bidWall:{price:103,size:10},askWall:null}};
const row={symbol:'ALGOUSDT',at:t+10000,live:{time:t,open:104,close:104.2},book:{receivedAt:t+10000,lastUpdateId:2,mid:104.2,bidShare:65,bidWall:{price:104,size:20},askWall:null}};
test('acceleration is same-market executed volume rate relative to prior 3 minutes',()=>{
 const a=acceleration(bars,t);assert.equal(a.state,'BUY_ACCELERATION');assert.equal(a.volumeRatio,2);assert.equal(a.deltaBuyPp,40);
 assert.equal(acceleration(bars.slice(0,-1),t),null);
});
test('elephant follows old price level not merely change of largest level',()=>{
 const e=elephant(old,row,{bids:[[104,20],[103,5],[102,2]],asks:[[105,5]]});
 assert.equal(e.bidWall.state,'SIZE_DECREASE');assert.equal(e.bidWall.trackedSize,5);assert.equal(e.bidWall.largestChanged,true);
 assert.equal(elephant(old,row,{bids:[[104,20],[103.5,2]],asks:[[105,5]]}).bidWall.state,'OUTSIDE_OBSERVED_DEPTH');
 assert.equal(elephant(old,{...row,symbol:'BTCUSDT'},{}),null);
});
test('phase and core use complete historical windows and fail closed',()=>{
 assert.ok(marketPhase(bars,t));assert.equal(marketPhase(bars.slice(0,-1),t),null);
 const q=megaCore(row,bars,old,{bids:[[104,20],[103,5]],asks:[[105,5]]});
 assert.equal(q.tradeReady,false);assert.equal(q.notTrade,true);assert.ok(q.phase);assert.ok(q.acceleration);assert.ok(q.elephant);
 assert.equal(megaCore(row,bars,null,{}).decision,'NO_ENTRY');
});
test('freeze entry after actual observation; no future leakage; skipped candidate zero',()=>{
 const batch={slot:t,rows:[{...row,core:{policy:'memory-core-v1',decision:'LONG_WATCH',phase:{phase:'IMPULSE'}}}]};
 const path=Array.from({length:5},(_,i)=>({t:t+(2+i)*M,o:100,c:101,h:101,l:100,v:100,b:50}));
 const r=evaluateFrozen(batch,[{symbol:row.symbol,closedBars:path}],5,t+7*M);
 assert.equal(r.length,1);assert.equal(r[0].entryAt,t+2*M);assert.ok(Math.abs(r[0].selectedNetBps-74)<1e-8);
 assert.equal(evaluateFrozen(batch,[{symbol:row.symbol,closedBars:path.slice(1)}],5,t+7*M).length,0);
 batch.rows[0].core.decision='NO_ENTRY';assert.equal(evaluateFrozen(batch,[{symbol:row.symbol,closedBars:path}],5,t+7*M)[0].selectedNetBps,0);
});
