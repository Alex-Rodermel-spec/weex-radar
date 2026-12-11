import test from 'node:test';
import assert from 'node:assert/strict';
import {evolutionView,readEvolutionStatus} from '../lib/evolution-status.mjs';
import {stepPro} from '../lib/self-evolution-pro.mjs';
const M=60000,T=Date.parse('2026-12-11T18:00:00Z'),env={WEEX_MEMORY_ENABLED:'true',WEEX_MEMORY_UNTIL:'CONTINUOUS',VERCEL_GIT_COMMIT_SHA:'a'.repeat(40)};
test('read-only aggregate, no raw private rows or secrets, zero is distinct from missing',()=>{
 const b={slot:T-M,completedAt:T-1000,rows:[{symbol:'SECRET_RAW',private:'SECRET_ROW'}],selfEvolutionPro:stepPro(null,[],[],T-M,T-M+1000),journalEvolution:{state:'ACTIVE',checkedAt:T-1000,cohorts:{PRE_BREAK_LONG:{status:'FORWARD_COLLECTING',historical:{baseline:{n:60},nomination:{delay:9,liftBps:5}},forward:{n:0,netBps:null}}},secret:'SECRET_JOURNAL'}};
 const x=evolutionView(b,T,env);
 assert.equal(x.state,'FRESH');assert.equal(x.recorded,1);assert.equal(x.commit,'aaaaaaa');
 assert.equal(x.pro.cohorts.length,8);assert.equal(x.pro.cohorts[0].arms.length,13);
 assert.equal(x.pro.cohorts[0].arms[0].meanNetBps,null);
 assert.equal(x.journal.cohorts[0].delay,9);assert.equal(x.journal.cohorts[0].forwardN,0);
 assert.equal(x.changesLiveSignals,false);assert.equal(JSON.stringify(x).includes('SECRET'),false);
});
test('stale, unavailable, disabled and bounded read are explicit',async()=>{
 assert.equal(evolutionView({slot:T-4*M,completedAt:T-4*M,rows:[]},T,env).state,'STALE');
 assert.equal(evolutionView(null,T,env).state,'NO_DATA');
 let reads=0;
 const read=async()=>{reads++;return null;};
 assert.equal((await readEvolutionStatus({now:T,env,read})).state,'NO_DATA');assert.equal(reads,4);
 assert.equal((await readEvolutionStatus({now:T,env:{},read})).state,'DISABLED');assert.equal(reads,4);
});
