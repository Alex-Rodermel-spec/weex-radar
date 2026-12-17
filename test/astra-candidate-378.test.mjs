import test from 'node:test';
import assert from 'node:assert/strict';
import {trainingBrief,runAstraWeek,readAstraCandidatePlan378} from '../lib/astra-weekly-342.mjs';
const T=1800000000000,M=60000;
const makeBatch=()=>({slot:T,recoveryStudy:{cohorts:{TRAIN:{BASE_30:{measured:20,expected:50,net:-200,stress:-400}}}},dynamicDesk:{policy:'dynamic-paper-selection-363-v1',slot:T,phase:'TRAIN',arms:{DYN_RR1:{stats:{trades:30,net:1,stress:.5,gains:2,losses:1,last:[{secret:'raw-id'}]},ledger:{maxDrawdown:1}}},holdout:{SECRET:123456789}}});
test('378 dynamic TRAIN aggregate only, excluding raw IDs and holdout',()=>{
 const b=makeBatch(),brief=trainingBrief(b);
 assert.deepEqual(brief.dynamicTrain.rows,[['DYN_RR1',30,1,.5,1]]);
 assert.ok(!JSON.stringify(brief).includes('raw-id'));assert.ok(!JSON.stringify(brief).includes('SECRET'));
 b.dynamicDesk.phase='HOLDOUT';assert.equal(trainingBrief(b).dynamicTrain,undefined);
});
test('378 one daily paid attempt, bounded candidate intake reads only verified stored review',async()=>{
 const mem=new Map();let calls=0;
 const read=async k=>mem.has(k)?{stream:new Response(mem.get(k)).body}:null;
 const write=async(k,v)=>{if(mem.has(k))throw Error('exists');mem.set(k,v);};
 const fetchImpl=async()=>{calls++;return new Response(JSON.stringify({model:'openai/gpt-6.3-astra',choices:[{message:{content:JSON.stringify({finding:'f',limitation:'l',nextTest:'t',candidateIds:['DYN_DELAY10','DYN_RETEST_ROOM']})}}]}));};
 const opts={enabled:true,token:'secret-token',cadence:'daily',read,write,fetchImpl};
 const result=await runAstraWeek(makeBatch(),T+1000,opts);
 assert.equal(result.state,'REVIEW_RECEIVED');assert.deepEqual(result.candidatePlan.ids,['DYN_DELAY10','DYN_RETEST_ROOM']);
 assert.equal((await runAstraWeek(makeBatch(),T+2000,opts)).state,'ALREADY_ATTEMPTED');assert.equal(calls,1);
 assert.deepEqual(await readAstraCandidatePlan378(T+M,{read}),result.candidatePlan);
 assert.equal(await readAstraCandidatePlan378(T,{read}),null);
 const key=[...mem.keys()].find(k=>k.endsWith('/result.json'));
 mem.set(key,JSON.stringify({...result,candidatePlan:{...result.candidatePlan,sourceSlot:T-M}}));
 assert.equal(await readAstraCandidatePlan378(T+M,{read}),null);
});
test('378 invalid model nominations do not affect stored prose review',async()=>{
 const mem=new Map(),read=async()=>null,write=async(k,v)=>mem.set(k,v);
 const fetchImpl=async()=>new Response(JSON.stringify({model:'openai/gpt-6.3-astra',choices:[{message:{content:JSON.stringify({finding:'f',limitation:'l',nextTest:'t',candidateIds:['ATR_MAKER_120']})}}]}));
 const result=await runAstraWeek(makeBatch(),T+1000,{enabled:true,token:'test',cadence:'daily',read,write,fetchImpl});
 assert.equal(result.state,'REVIEW_RECEIVED');assert.equal(result.candidatePlan,undefined);
});
