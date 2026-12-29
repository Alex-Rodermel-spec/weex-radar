import test from 'node:test';
import assert from 'node:assert/strict';
import {stepEntryExit370,GROUPS_370} from '../lib/entry-exit-370.mjs';
import {optunaEnvelope380,optunaPath380} from '../lib/optuna-intake-380.mjs';
import {cloudCron385,CLOUD_CONTROL,publicCloud385} from '../lib/optuna-cloud-385.mjs';
import {blobProbe385,budgetReader385,PROBE_CLAIM,PROBE_RESULT,resultPath385} from '../scripts/weex-cloud-optuna-385.mjs';
import {cloudFiles385} from '../lib/optuna-cloud-files-385.mjs';
import {readBatch as oldRead} from '../lib/market-memory.mjs';
import {readBatch} from '../lib/private-memory-reader-385.mjs';
const M=60000,T=1797487200000,END=T+10079*M,NOW=END+2*M;
const env={VERCEL_ENV:'production',WEEX_OPTUNA_CLOUD_ENABLED:'true',WEEX_MEMORY_ENABLED:'true',BLOB_READ_WRITE_TOKEN:'synthetic-local-only'};
const flags={notTrade:true,ordersSent:0,automaticPromotion:false};
const stream=s=>({stream:new Response(s).body});
function storage(){
 const m=new Map(),read=async p=>m.has(p)?stream(m.get(p)):null,
 write=async(p,v,o)=>{assert.equal(o.access,'private');if(m.has(p)&&!o.allowOverwrite)throw Error('immutable');m.set(p,v);return {url:'https://teststore.private.blob.vercel-storage.com/'+p};};
 return {m,read,write};
}
function study(){const s=stepEntryExit370(null,{slot:T,pending:[]},[],T,T+100);s.slot=END;s.cycles=10080;return s;}
function status(now,complete=false){const s=study();return {state:'FRESH',ordersSent:0,notTrade:true,slot:complete?END+M:T,completedAt:now-1000,entryExit370:{...s,state:'SHADOW',slot:complete?END+M:T,cycles:complete?10081:1,pending:0}};}
function mockSDK(store){
 let creates=[],commands=[],updates=[],stops=0,boxes=new Map();
 return {creates,commands,updates,get stops(){return stops;},sdk:{
  async create(opts){creates.push(opts);assert.equal(opts.persistent,false);assert.equal(opts.resources.vcpus,1);const b={cwd:'/vercel',status:'running',async mkDir(){},async writeFiles(){},
   async runCommand(c){commands.push(c);assert.equal(c.cwd,'/vercel');if(c.args?.includes('--probe'))await blobProbe385(store.read,store.write);return {exitCode:0};},
   async update(c){updates.push(c);},
   async stop(){stops++;this.status='stopped';}};boxes.set(opts.name,b);return b;},async get({name,resume}){assert.equal(resume,false);const b=boxes.get(name);if(!b)throw Error('missing');return b;}}};
}
test('cloud credential-free setup, actual tiny-probe contract and no market reads before train due',async()=>{
 const store=storage(),m=mockSDK(store),now=T+10*M;
 let calls=0;
 const opt={now,env,...store,sdk:m.sdk,packageFiles:async()=>[],statusFetch:async()=>{calls++;return status(now);},privateRead:async()=>assert.fail('no TRAIN reads')};
 const r=await cloudCron385(opt);
 assert.equal(r.state,'WAITING_COMPLETE_TRAIN');assert.equal(r.connected,true);assert.equal(r.nextCheckAt,END+M);assert.equal(m.creates.length,1);assert.equal(m.stops,1);
 assert.ok(store.m.has(PROBE_RESULT));assert.ok(store.m.has(PROBE_CLAIM));
 const privileged=m.commands.filter(c=>c.env);assert.equal(privileged.length,1);assert.ok(privileged[0].args.includes('--probe'));
 assert.equal(m.updates.length,1);assert.deepEqual(Object.keys(m.updates[0].networkPolicy.allow).sort(),['blob.vercel-storage.com','teststore.private.blob.vercel-storage.com','vercel.com','weex-radar.vercel.app']);
 const again=await cloudCron385({...opt,now:now+M});assert.equal(again.state,'WAITING_COMPLETE_TRAIN');assert.equal(calls,1);assert.equal(m.creates.length,1);
 assert.ok(!JSON.stringify(r).includes('synthetic-local-only'));
});
test('one bounded worker launches only with exact private end and never repeats paid launch',async()=>{
 const store=storage(),m=mockSDK(store);const s=study(),control={policy:'optuna-cloud-385-v1',state:'WAITING_COMPLETE_TRAIN',smokeVerifiedAt:T,sourceStart:T,sourceEnd:END,nextCheckAt:END+M,...flags};
 store.m.set(CLOUD_CONTROL,JSON.stringify(control));let privateReads=0;
 const opt={now:NOW,env,...store,sdk:m.sdk,packageFiles:async()=>[],statusFetch:async()=>status(NOW,true),privateRead:async t=>{privateReads++;assert.equal(t,END);return {slot:END,entryExit370:s};}};
 const r=await cloudCron385(opt);assert.equal(r.state,'WORKER_RUNNING');assert.equal(m.creates.length,1);assert.equal(m.creates[0].timeout,4*60*M);assert.equal(privateReads,1);
 const cmd=m.commands.at(-1);assert.equal(cmd.detached,true);assert.equal(cmd.env.WEEX_OPTUNA_PYTHON,'/vercel/.venv-optuna/bin/python');assert.equal(cmd.args.at(-1),String(T));assert.deepEqual(Object.keys(cmd.env).sort(),['BLOB_READ_WRITE_TOKEN','WEEX_OPTUNA_PYTHON']);
 const next=await cloudCron385({...opt,now:NOW+5*M});assert.equal(next.state,'WORKER_RUNNING');assert.equal(m.creates.length,1);
 store.m.set(resultPath385(T),JSON.stringify({state:'ATTEMPT_BLOCKED',ordersSent:0}));
 const stopped=await cloudCron385({...opt,now:NOW+10*M});assert.equal(stopped.state,'WORKER_BLOCKED');assert.equal(m.stops,1);
 const noRetry=await cloudCron385({...opt,now:NOW+15*M});assert.equal(noRetry.state,'WORKER_BLOCKED');assert.equal(m.creates.length,1);
});
test('production flag and exact window gate prohibit sandbox creation',async()=>{
 const store=storage(),m=mockSDK(store),control={policy:'optuna-cloud-385-v1',state:'WAITING_COMPLETE_TRAIN',smokeVerifiedAt:T,sourceStart:T,sourceEnd:END,nextCheckAt:END+M,...flags};
 store.m.set(CLOUD_CONTROL,JSON.stringify(control));
 const opt={now:NOW,env,...store,sdk:m.sdk,statusFetch:async()=>status(NOW,true),privateRead:async()=>null};
 assert.equal((await cloudCron385({...opt,env:{...env,WEEX_OPTUNA_CLOUD_ENABLED:'false'}})).state,'DISABLED');
 assert.equal((await cloudCron385(opt)).state,'WAITING_EXACT_END');assert.equal(m.creates.length,0);
});
test('bounded private stream aborts over-byte and over-request cap, scanner reader is unchanged',async()=>{
 assert.equal(oldRead,readBatch);
 const b=budgetReader385(async()=>stream('abcdef'),{maxReads:1,maxBytes:5,maxBlob:5});
 const r=await b.read('x',{});await assert.rejects(new Response(r.stream).text(),/BYTE_BUDGET/);
 await assert.rejects(b.read('x',{}),/READ_BUDGET/);
});
test('source package contains exact worker files and never credentials/private export data',async()=>{
 const files=await cloudFiles385();const paths=files.map(x=>x.path);
 for(const p of ['memory-universe.mjs','lib/private-memory-reader-385.mjs','scripts/weex-cloud-optuna-385.mjs','scripts/weex-optuna-entry-exit-370.py','requirements-optuna-384.txt','package.json'])assert.ok(paths.includes(p),p);
 assert.ok(paths.every(p=>!p.includes('.env')&&!p.includes('node_modules')&&!p.endsWith('.jsonl')));
 assert.equal(publicCloud385(null,false).state,'DISABLED');
});

test('verified private probe recovered after control readback lag, no additional VM',async()=>{
 const store=storage(),m=mockSDK(store),now=T+20*M;
 store.m.set(CLOUD_CONTROL,JSON.stringify({policy:'optuna-cloud-385-v1',state:'SMOKE_BLOCKED',resultState:'STAGE_PROBE_READBACK',...flags}));
 store.m.set(PROBE_CLAIM,JSON.stringify({policy:'optuna-cloud-claim-385-v1',kind:'SMOKE',...flags}));
 await blobProbe385(store.read,store.write);
 let reads=0;
 const read=async(path,opt)=>{assert.equal(opt.useCache,false);reads++;return store.read(path,opt);};
 const r=await cloudCron385({now,env,read,write:store.write,sdk:m.sdk,statusFetch:async()=>status(now),privateRead:async()=>assert.fail('no TRAIN reads')});
 assert.equal(r.connected,true);assert.equal(r.state,'WAITING_COMPLETE_TRAIN');assert.equal(r.nextCheckAt,END+M);assert.equal(m.creates.length,0);assert.ok(reads>=2);
});


function negativeEnvelope(s,generatedAt){
 const train={policy:'entry-exit-train-370-v1',phase:'TRAIN',complete:true,holdoutExposed:false,ordersSent:0,automaticPromotion:false,checked:10080,pilotChecked:10079,first:T,last:END,sourceSha256:'a'.repeat(64),groups:s.cohorts.TRAIN};
 const report={policy:'entry-exit-optuna-370-v1',phase:'TRAIN',complete:true,state:'RESEARCH_ONLY',holdoutExposed:false,ordersSent:0,automaticPromotion:false,sourceSha256:train.sourceSha256,sourceStart:T,sourceEnd:END,groups:Object.fromEntries(GROUPS_370.map(k=>[k,{state:'NO_COST_ADVANTAGE',nomination:null}]))};
 const e=optunaEnvelope380(train,report,generatedAt);assert.ok(e);return e;
}
test('same-minute immutable report is not rejected before prior-slot intake; no second worker',async()=>{
 const store=storage(),m=mockSDK(store),s=study(),control={policy:'optuna-cloud-385-v1',state:'WAITING_COMPLETE_TRAIN',smokeVerifiedAt:T,sourceStart:T,sourceEnd:END,nextCheckAt:END+M,...flags};
 store.m.set(CLOUD_CONTROL,JSON.stringify(control));
 const opt={now:NOW,env,...store,sdk:m.sdk,packageFiles:async()=>[],statusFetch:async()=>status(NOW,true),privateRead:async t=>{assert.equal(t,END);return {slot:END,entryExit370:s};}};
 const start=await cloudCron385(opt);assert.equal(start.state,'WORKER_RUNNING');assert.equal(m.creates.length,1);
 store.m.set(optunaPath380(T),JSON.stringify(negativeEnvelope(s,NOW+1000)));
 store.m.set(resultPath385(T),JSON.stringify({state:'PRIVATE_REPORT_VERIFIED',ordersSent:0}));
 const same=await cloudCron385({...opt,now:NOW+2000});assert.equal(same.state,'WORKER_RUNNING');assert.equal(m.creates.length,1);assert.equal(m.stops,1);
 const later=await cloudCron385({...opt,now:NOW+5*M});assert.equal(later.state,'REPORT_VERIFIED');assert.equal(later.syntheticSmokeOnly,false);assert.equal(later.marketProfitProven,false);assert.equal(m.creates.length,1);
});
test('preexisting same-minute offline report waits for next slot without creating a VM',async()=>{
 const store=storage(),m=mockSDK(store),s=study();
 store.m.set(CLOUD_CONTROL,JSON.stringify({policy:'optuna-cloud-385-v1',state:'WAITING_COMPLETE_TRAIN',smokeVerifiedAt:T,sourceStart:T,sourceEnd:END,nextCheckAt:END+M,...flags}));
 store.m.set(optunaPath380(T),JSON.stringify(negativeEnvelope(s,NOW+1000)));
 const opt={now:NOW+2000,env,...store,sdk:m.sdk,statusFetch:async()=>status(NOW+2000,true),privateRead:async t=>{assert.equal(t,END);return {slot:END,entryExit370:s};}};
 const same=await cloudCron385(opt);assert.equal(same.state,'WAITING_REPORT_SLOT');assert.equal(same.nextCheckAt,NOW+M);assert.equal(m.creates.length,0);
 const later=await cloudCron385({...opt,now:NOW+M,statusFetch:async()=>status(NOW+M,true)});assert.equal(later.state,'ALREADY_REPORTED');assert.equal(later.syntheticSmokeOnly,false);assert.equal(m.creates.length,0);
});


test('waiting worker follows a fresh newer TRAIN epoch without private study read or paid launch',async()=>{
 const store=storage(),m=mockSDK(store),now=T+20*M,newStart=T+10*M;
 store.m.set(CLOUD_CONTROL,JSON.stringify({policy:'optuna-cloud-385-v1',state:'WAITING_COMPLETE_TRAIN',smokeVerifiedAt:T,sourceStart:T,sourceEnd:END,nextCheckAt:END+M,...flags}));
 const fresh={...status(now),slot:now-M};fresh.entryExit370={...fresh.entryExit370,since:newStart,slot:fresh.slot};
 let calls=0;
 const opt={now,env,...store,sdk:m.sdk,statusFetch:async()=>{calls++;return fresh;},privateRead:async()=>assert.fail('no TRAIN reads')};
 const r=await cloudCron385(opt);
 assert.equal(r.sourceStart,newStart);assert.equal(r.nextCheckAt,newStart+10080*M);assert.equal(r.nextEpochCheckAt,now+60*M);assert.equal(m.creates.length,0);
 const again=await cloudCron385({...opt,now:now+M});assert.equal(again.sourceStart,newStart);assert.equal(calls,1);
});
test('waiting worker rejects stale or earlier epoch metadata without launch',async()=>{
 const store=storage(),m=mockSDK(store),now=T+20*M;
 store.m.set(CLOUD_CONTROL,JSON.stringify({policy:'optuna-cloud-385-v1',state:'WAITING_COMPLETE_TRAIN',smokeVerifiedAt:T,sourceStart:T,sourceEnd:END,nextCheckAt:END+M,...flags}));
 const s=status(now);s.completedAt=now-4*M;s.entryExit370.since=T+M;
 const r=await cloudCron385({now,env,...store,sdk:m.sdk,statusFetch:async()=>s,privateRead:async()=>assert.fail('no TRAIN reads')});
 assert.equal(r.sourceStart,T);assert.equal(r.nextCheckAt,END+M);assert.equal(m.creates.length,0);
});

test('426 setup retry requires prior hash, stopped sandbox, absent result and different package; concurrent cron launches once',async()=>{
 const store=storage(),m=mockSDK(store),s=study(),firstFiles=[{path:'scripts/smoke.py',content:Buffer.from('old')}];
 const {packageHash426}=await import('../lib/optuna-cloud-385.mjs');
 const oldHash=packageHash426(firstFiles);
 const prior=await m.sdk.create({name:'weex-optuna-385-'+T,persistent:false,resources:{vcpus:1}});await prior.stop();
 const initial={policy:'optuna-cloud-385-v1',state:'WORKER_BLOCKED',resultState:'STAGE_PYTHON_SMOKE',smokeVerifiedAt:T,sourceStart:T,sourceEnd:END,nextCheckAt:NOW,attempt:1,packageHash:oldHash,...flags};
 const lock='optuna-cloud-385/claim/epoch-'+T+'.json';
 store.m.set(CLOUD_CONTROL,JSON.stringify(initial));store.m.set(lock,JSON.stringify({sourceStart:T,packageHash:oldHash}));
 const opt={now:NOW,env:{...env,WEEX_LEARN_426_RETRY_SETUP:'true'},...store,sdk:m.sdk,packageFiles:async()=>[{path:'scripts/smoke.py',content:Buffer.from('fixed')}],statusFetch:async()=>status(NOW,true),privateRead:async()=>({slot:END,entryExit370:s})};
 const pair=await Promise.all([cloudCron385(opt),cloudCron385(opt)]);
 assert.equal(m.creates.length,2);assert.ok(m.creates[1].name.endsWith('-attempt-2'));assert.ok(pair.some(x=>x.state==='WORKER_RUNNING'));
 assert.ok(store.m.has(lock));assert.ok(store.m.has(lock.replace('.json','-attempt-2.json')));
 assert.equal(JSON.parse(store.m.get(CLOUD_CONTROL)).attempt,2);
});
test('426 refuses legacy unknown package hash and does not create any sandbox',async()=>{
 const store=storage(),m=mockSDK(store);
 store.m.set(CLOUD_CONTROL,JSON.stringify({policy:'optuna-cloud-385-v1',state:'WORKER_BLOCKED',resultState:'STAGE_PYTHON_SMOKE',smokeVerifiedAt:T,sourceStart:T,sourceEnd:END,nextCheckAt:NOW,...flags}));
 const r=await cloudCron385({now:NOW,env:{...env,WEEX_LEARN_426_RETRY_SETUP:'true'},...store,sdk:m.sdk,statusFetch:async()=>status(NOW,true),privateRead:async()=>assert.fail('no TRAIN read')});
 assert.equal(r.state,'WORKER_BLOCKED');assert.equal(r.retryState,'LEGACY_PACKAGE_HASH_UNVERIFIED');assert.equal(m.creates.length,0);
});
