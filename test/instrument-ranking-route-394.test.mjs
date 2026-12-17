import test from 'node:test';
import assert from 'node:assert/strict';
import {readInstrumentRanking394} from '../lib/instrument-ranking-route-394.mjs';
const M=60000,T=1800000000000;
const env={WEEX_MEMORY_ENABLED:'true',WEEX_MEMORY_UNTIL:'CONTINUOUS'};
test('ranking reads only bounded existing checkpoints and exactly one journal archive, never starts research',async()=>{
 const slots=[];let journals=0;
 const r=await readInstrumentRanking394({now:T,env,read:async t=>{slots.push(t);return null},journalRead:async n=>{assert.equal(n,T);journals++;return {exists:true,forecastRows:[]}}});
 assert.deepEqual(slots,[T-M,T-2*M,T-3*M,T-4*M]);assert.equal(journals,1);assert.equal(r.state,'PARTIAL');assert.equal(r.paper,null);assert.equal(r.forecast.records,0);assert.equal(r.ordersSent,0);
});
test('disabled memory does no Blob reads and unavailable journal is handled',async()=>{
 const v=await readInstrumentRanking394({now:T,env:{},read:async()=>assert.fail('disabled'),journalRead:async()=>{throw Error('offline')}});
 assert.equal(v.state,'UNAVAILABLE');assert.equal(v.paper,null);assert.equal(v.forecast,null);
});
