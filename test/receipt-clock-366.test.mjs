import test from 'node:test';
import assert from 'node:assert/strict';
import {recordUnifiedStudy} from '../lib/unified-structure-study.mjs';
import {readMasterInput} from '../lib/master-quality.mjs';
import {canonicalDecisions} from '../lib/canonical-decision.mjs';
import {sixPointEvidence} from '../lib/six-point-358.mjs';
import {MEMORY_SYMBOLS,MEMORY_GROUPS} from '../memory-universe.mjs';
const M=60000,t=1800000000000;
const env={WEEX_MEMORY_ENABLED:'true',WEEX_MEMORY_UNTIL:'CONTINUOUS'};
const batch={slot:t,completedAt:t+1000,rows:[{symbol:'BTCUSDT',at:t+1000,mtf:{asOf:t,decision:'LONG_WATCH'},sessionPreference:'IN_MODEL_SESSION'}]};
test('producer uses actual read completion and correct minute when request crosses boundary',async()=>{
 const times=[t+59000,t+59500,t+M+500],store=new Map();
 const report=await recordUnifiedStudy({env,clock:()=>times.shift(),master:{history:{RADAR:true,FORECAST:true,FOLLOWER:false}},read:async()=>batch,fetchImpl:async()=>({ok:false}),write:async(k,v)=>store.set(k,v)});
 assert.equal(report.state,'SAVED');assert.equal(report.slot,t+M);assert.equal(report.observedAt,t+M+500);
 const input=await readMasterInput(t+M,async k=>({stream:new Response(store.get(k)).body}));
 assert.equal(input.slot,t+M);assert.equal(input.rows[0].decisionAt,t+M+500);assert.equal(input.rows[0].entryAt,t+3*M);
 assert.deepEqual(input.receiptHistory,{RADAR:true,FORECAST:true,FOLLOWER:false});
 assert.equal(await readMasterInput(t,async k=>store.has(k)?{stream:new Response(store.get(k)).body}:null),null);
});
test('batch completed during read is available without lookahead; no candidate does not overwrite input',async()=>{
 const times=[t,t+1500,t+2000];let writes=0;
 const r=await recordUnifiedStudy({env,clock:()=>times.shift(),read:async()=>batch,fetchImpl:async()=>({ok:false}),write:async()=>writes++});
 assert.equal(r.state,'SAVED');assert.equal(writes,1);
 const noTimes=[t+2000,t+3000];
 const empty=await recordUnifiedStudy({env,clock:()=>noTimes.shift(),read:async()=>({...batch,rows:[]}),write:async()=>writes++});
 assert.equal(empty.state,'INPUT_INCOMPLETE');assert.equal(empty.receiptHistory.RADAR,null);assert.equal(writes,1);
});
const now=t+2000;
const market={symbol:'BTCUSDT',at:t+1000,sessionPreference:'IN_MODEL_SESSION',book:{spreadBps:5}};
const receipt=(patch={})=>({symbol:'BTCUSDT',direction:'LONG',source:'RADAR',id:'r',at:t,decisionAt:t+1000,entryAt:t+2*M,sessionPreference:'IN_MODEL_SESSION',receipts:{FORECAST:'ALIGNED',FOLLOWER:'ALIGNED'},book:true,...patch});
const run=rows=>canonicalDecisions([{policy:'mega-confluence-v1',slot:t,observedAt:t+1000,rows,receiptHistory:{RADAR:true,FORECAST:true,FOLLOWER:true}}],[market],[],t,now);
const summary=(rows,scannerEvidence)=>sixPointEvidence({slot:t},{canonicalDecision:run(rows),scannerEvidence}).sources;
test('direct RADAR plus aligned receipts is route evidence, not three direct independent triggers',()=>{
 let a=summary([receipt({receiptSources:['FORECAST','FOLLOWER']})]);assert.equal(a.allThreeAligned,1);assert.equal(a.allThreeDirect,0);assert.equal(a.scannerHealthVerified,false);
 a=summary([receipt(),receipt({source:'FORECAST',id:'f'}),receipt({source:'FOLLOWER',id:'l'})]);assert.equal(a.allThreeDirect,1);
 a=summary([receipt({source:'CORE',receiptSources:['RADAR','FORECAST','FOLLOWER']})]);assert.equal(a.allThreeAligned,0);
 a=summary([receipt(),receipt({source:'FORECAST',id:'f',direction:'SHORT'})]);assert.equal(a.allThreeAligned,0);
});
test('fresh sampled scanner health does not invent a common candidate or independent trigger',()=>{
 const sources=Object.fromEntries(Object.entries({RADAR:MEMORY_SYMBOLS.length,FORECAST:MEMORY_SYMBOLS.length,FOLLOWER:MEMORY_GROUPS.CRYPTO.length}).map(([k,n])=>[k,{state:'FULL',checked:n,available:n,expected:n}]));
 const scan={policy:'weex-evidence-360-v1',state:'OBSERVED',http:200,at:t,ageMs:2000,sources};
 const a=summary([],scan);assert.equal(a.scannerHealthVerified,true);assert.equal(a.state,'NOT_VERIFIED');assert.equal(a.allThreeAligned,0);
 assert.equal(summary([],{...scan,state:'STALE'}).scannerHealthVerified,false);
 assert.equal(summary([],{...scan,http:503}).scannerHealthVerified,false);
 assert.equal(summary([],{...scan,ageMs:16*M}).scannerHealthVerified,false);
});
