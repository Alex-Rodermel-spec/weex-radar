import test from 'node:test';
import assert from 'node:assert/strict';
import {MINUTE as M,createStudy391,stepStudy391} from '../lib/pullback-research-391.mjs';
import {LIVE392,ARMS392,MAX_PENDING392,MAX_BYTES392,stepLivePullback392,publicLivePullback392,packOptionalPullback392} from '../lib/live-pullback-392.mjs';
const first=18000000,symbols=Array.from({length:30},(_,i)=>'S'+i);
const opt={groupOf:s=>symbols.includes(s)?'CRYPTO':null,session:()=>true,expectedSymbols:symbols};
const seed=(symbol,slot)=>({id:symbol+slot,symbol,d:1,key:'CRYPTO/LONG',first:slot+M,checkFrom:slot,observedAt:slot+10,level:100,stop:98,take1:102,target:104,cost:10});
function batch(slot,pending=[],complete=true){
 return {policy:'market-memory-v1',slot,canonicalDecision:{slot,observedAt:slot+10},canonicalTiming:{slot,pending},rows:symbols.slice(0,complete?30:29).map(symbol=>({symbol,closedBars:Array.from({length:185},(_,i)=>({t:slot-(185-i)*M,o:100,h:100.4,l:99.7,c:100.1}))}))};
}
test('prospective live shadow is isolated, bounded, and publishes honest observation status',()=>{
 const b=batch(first,[seed('S0',first)]),before=JSON.stringify(b),s=stepLivePullback392(null,b,opt),v=publicLivePullback392(s,first);
 assert.equal(JSON.stringify(b),before);assert.equal(v.state,'OBSERVING');assert.equal(v.cycles,1);assert.equal(v.pending,1);assert.deepEqual(Object.keys(v.totals),ARMS392);
 assert.equal(v.pendingObservations[0].arms.BREAKOUT_30.state,'WAIT_BREAKOUT');assert.equal(v.pendingObservations[0].arms.FULL_120.state,'WAIT_PULLBACK');
 assert.equal(v.selection,null);assert.equal(v.ordersSent,0);assert.equal(v.automaticPromotion,false);assert.equal(v.marketProfitProven,false);assert.equal(v.additionalMarketRequests,0);
 const prior=JSON.stringify(s);stepLivePullback392(s,batch(first+M),opt);assert.equal(JSON.stringify(s),prior);
});
test('capacity cap is explicit, and no market or strategy expansion beyond separate sample',()=>{
 const s=stepLivePullback392(null,batch(first,symbols.map(x=>seed(x,first))),opt),v=publicLivePullback392(s,first);
 assert.equal(v.pending,MAX_PENDING392);assert.equal(v.capacityRefused,22);assert.ok(Buffer.byteLength(JSON.stringify(s))<MAX_BYTES392);
});
test('skipped minute records observational gap and unresolved cases as missing; no reset',()=>{
 const s=stepLivePullback392(null,batch(first,[seed('S0',first)]),opt),next=stepLivePullback392(s,batch(first+3*M),opt);
 const v=publicLivePullback392(next,first+3*M);
 assert.equal(v.since,first);assert.equal(v.cycles,2);assert.equal(v.missingCycles,2);assert.equal(v.pending,0);assert.equal(v.totals.BREAKOUT_30.missing,1);assert.equal(v.totals.FULL_120.missing,1);
 assert.equal(v.recent[0].arms.FULL_120.reason,'OBSERVATION_GAP');assert.equal(v.totals.FULL_120.netBps,0);assert.equal(v.selection,null);
});
test('missing markets and lag are observable; repeated slot is idempotent',()=>{
 const s=stepLivePullback392(null,batch(first,[],false),opt);assert.equal(s.study.marketMissing,1);
 assert.equal(stepLivePullback392(s,batch(first),opt),s);
 assert.equal(publicLivePullback392(s,first+M).state,'OBSERVATION_LAG');
});
test('existing offline study still rejects gaps by default',()=>{
 const s=createStudy391(first,'TRAIN');stepStudy391(s,batch(first),opt);
 assert.throws(()=>stepStudy391(s,batch(first+2*M),opt),/SOURCE_GAP_OR_WINDOW/);
});
test('optional pack failure cannot erase or change core; stores paused marker when possible',()=>{
 const core={policy:'market-memory-v1',unifiedPilot:{balance:239.47},entryExit370:{cycles:426}},copy=JSON.stringify(core);
 const s=stepLivePullback392(null,batch(first),opt);
 const encoded=packOptionalPullback392(core,s,b=>{if(b.pullback392?.study)throw new Error('SIZE');return JSON.stringify(b)});
 const parsed=JSON.parse(encoded);assert.equal(parsed.pullback392.state,'STORAGE_PAUSED');assert.equal(parsed.unifiedPilot.balance,239.47);assert.equal(parsed.entryExit370.cycles,426);assert.equal(JSON.stringify(core),copy);
 assert.equal(stepLivePullback392(parsed.pullback392,batch(first+M),opt),parsed.pullback392);
 assert.equal(publicLivePullback392(parsed.pullback392,first+M).state,'STORAGE_PAUSED');
});
test('even marker pressure falls back to original exact core checkpoint',()=>{
 const core={a:{b:1}},s=stepLivePullback392(null,batch(first),opt);
 const encoded=packOptionalPullback392(core,s,b=>{if(b.pullback392)throw Error('LIMIT');return JSON.stringify(b)});
 assert.equal(encoded,JSON.stringify(core));
});
test('absent shadow leaves core encoder exactly unchanged; unexpected universe rejected',()=>{
 const core={abc:1};assert.equal(packOptionalPullback392(core,null,b=>{assert.equal(b,core);return 'same';}),'same');
 assert.equal(stepLivePullback392(null,batch(first),{...opt,expectedSymbols:symbols.slice(0,29)}),null);
 assert.equal(publicLivePullback392(null,first).state,'AWAITING_FIRST_OBSERVATION');
});
test('the existing compressed checkpoint codec preserves both legacy core and separate root observer',async()=>{
 const {encodeCheckpoint376,decodeCheckpoint376}=await import('../lib/checkpoint-storage-376.mjs');
 const core={policy:'market-memory-v1',slot:first,marketProfiles:{fixture:'x'.repeat(4300000)},unifiedPilot:{balance:239.47}};
 const s=stepLivePullback392(null,batch(first,[seed('S1',first)]),opt);
 const out=packOptionalPullback392(core,s,encodeCheckpoint376);
 const read=decodeCheckpoint376(out.payload);
 assert.deepEqual(read.pullback392,s);assert.deepEqual(read.unifiedPilot,core.unifiedPilot);
 assert.deepEqual(read.marketProfiles,core.marketProfiles);assert.equal(core.pullback392,undefined);
});
