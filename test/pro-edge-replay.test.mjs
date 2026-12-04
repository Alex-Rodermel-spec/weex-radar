import test from 'node:test';
import assert from 'node:assert/strict';
import {edgeBars,edgeCandidates,edgeOutcome,passiveEdgeOutcome,replayProEdge,EDGE_POLICY} from '../lib/pro-edge-replay.mjs';
const STEP=300000,base=Date.UTC(2026,11,1);
const bars=Array.from({length:200},(_,i)=>({time:base+i*STEP,closeTime:base+(i+1)*STEP,open:100,high:101,low:99,close:100,volume:100}));
test('rejects gaps and future partial bars, and never trades unknown symbol',()=>{
 const raw=bars.map(b=>[b.time,b.open,b.high,b.low,b.close,b.volume]);
 assert.equal(edgeBars(raw,base+150*STEP+1000).length,150);
 assert.deepEqual(edgeCandidates('CADUSDT',bars),[]);
 const gap=bars.slice(-61);gap.splice(5,1);
 assert.deepEqual(edgeCandidates('BTCUSDT',gap),[]);
});
test('simulator uses only following bars, pays spread and commissions and assumes stop on both touches',()=>{
 const s={at:base,direction:'LONG',reference:100,atr:1,holdMinutes:15};
 const a=bars.slice(0,3).map(x=>({...x,high:103,low:98}));
 const r=edgeOutcome(s,a);
 assert.equal(r.status,'AMBIGUOUS_AS_SL');
 assert.ok(r.netBps < -100);
 assert.equal(edgeOutcome(s,a.slice(1)).status,'MISSING');
 assert.equal(edgeOutcome({...s,reference:90},a).status,'GAP');
});
test('research route has chronological split and no order or live change',()=>{
 const r=replayProEdge('BTCUSDT',bars);
 assert.equal(r.splitAt,bars[120].time);
 assert.equal(r.holdMinutes,15);
 assert.equal(r.policy.ordersSent,0);
 assert.equal(r.policy.changesLive,false);
 assert.equal(Object.keys(r.methods).length,3);
 assert.equal(EDGE_POLICY.takerBpsPerSide,8);
});

test('passive maker arm requires a trade-through, cancels unfilled and cannot credit fill-bar target',()=>{
 const s={at:base,direction:'LONG',reference:100,atr:1,holdMinutes:15};
 const a=bars.slice(0,5).map(x=>({...x,low:99.7,high:100.1}));
 assert.equal(passiveEdgeOutcome(s,a).status,'UNFILLED');
 a[0].low=99.6;a[0].high=105;
 const p=passiveEdgeOutcome(s,a);
 assert.equal(p.filled,true);
 assert.equal(p.status,'TIMEOUT');
 assert.equal(passiveEdgeOutcome(s,a.map((x,i)=>i===0?{...x,open:99.5}:x)).status,'NOT_POST_ONLY');
 a[0].low=98;
 assert.equal(passiveEdgeOutcome(s,a).status,'SL');
});
