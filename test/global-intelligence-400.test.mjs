import test from 'node:test';
import assert from 'node:assert/strict';
import {SOURCES,PAID_NOT_CONNECTED,newState,eventFrom,ingest,observe,researchExport,secMap,secEvents,parsePortWatch,parseEia,verifyContracts,collectGlobal,boundedGet,summary,M,DAY} from '../lib/global-intelligence-400.mjs';
const now=Date.parse('2026-12-18T12:00:00Z'),iso=t=>new Date(t).toISOString();
const candidate=(url,p=now-M,o=now)=>({title:'Example announcement',url,feedPublishedAt:iso(p),observedAt:iso(o)});
test('registry covers corporate, geopolitical, oil, maritime and BlackRock/RWA; no paid feeds',()=>{
 for(const g of ['POLITICAL','TECH','AI','TOKENIZATION','GEOPOLITICS','ENERGY','MARITIME','EXCHANGE'])assert.ok(SOURCES.some(s=>s.group===g));
 assert.ok(SOURCES.some(s=>s.id==='RWA_BLACKROCK'));assert.ok(PAID_NOT_CONNECTED.includes('TRUTH_API'));
});
test('archive is secondary; publisher feed only exact hostname; broadcom/samsung not new trade symbols',()=>{
 const t=eventFrom(candidate('https://www.trumpstruth.org/statuses/1'),SOURCES[0],now);assert.equal(t.provenance,'SECONDARY_ARCHIVE');
 const s=SOURCES.find(x=>x.id==='SAMSUNG');assert.equal(eventFrom(candidate('https://news.samsung.com/global/news'),s,now).provenance,'PUBLISHER_FEED');
 assert.equal(eventFrom(candidate('https://fake.example/news'),s,now).provenance,'DISCOVERY_ONLY');
 assert.ok(t.symbols.every(x=>!['AVGOUSDT','AAPLUSDT','ANTUSDT','SAMSUNGUSDT'].includes(x)));
});
test('reject future, stale, and unsafe event links',()=>{
 assert.equal(eventFrom(candidate('https://example.com/x',now+1),SOURCES[0],now),null);
 assert.equal(eventFrom(candidate('https://example.com/x',now-2*DAY),SOURCES[0],now),null);
 assert.equal(eventFrom(candidate('https://u:p@example.com/x'),SOURCES[0],now),null);
});
test('append-only first observation and prospective entry anchor',()=>{
 const s=newState(now);const e=eventFrom(candidate('https://www.trumpstruth.org/statuses/1'),SOURCES[0],now);
 ingest(s,[e],now);const count=s.pending.length;ingest(s,[{...e,firstSeenAt:now+M}],now+M);
 assert.equal(s.events.length,1);assert.equal(s.events[0].firstSeenAt,now);assert.equal(s.pending.length,count);
 assert.ok(s.pending.every(x=>x.first>now&&x.entry===null));
});
test('market outcomes require closed future candles, no hindsight or missing value as zero',()=>{
 const s=newState(now);const e={id:'a',group:'AI',provenance:'DISCOVERY_ONLY',firstSeenAt:now,symbols:['NVDAUSDT']};ingest(s,[e],now);
 const first=s.pending[0].first;
 observe(s,{slot:first,rows:[{symbol:'NVDAUSDT',closedBars:[{t:first,o:100,c:102}]}]},first);
 assert.equal(s.results.length,0);assert.equal(s.pending[0].entry,null);
 observe(s,{slot:first+M,rows:[{symbol:'NVDAUSDT',closedBars:[{t:first,o:100,c:102}]}]},first+M);
 assert.equal(s.results.length,1);assert.ok(Math.abs(s.results[0].returnBps-200)<1e-8);
 observe(s,{slot:first+20*M,rows:[]},first+20*M);assert.ok(s.missing>0);
});
test('240m endpoint uses saved opening, never pretends that endpoints are a TP/SL backtest',()=>{
 const s=newState(now);ingest(s,[{id:'a',group:'AI',provenance:'DISCOVERY_ONLY',firstSeenAt:now,symbols:['NVDAUSDT']}],now);
 const first=s.pending[0].first;observe(s,{slot:first+M,rows:[{symbol:'NVDAUSDT',closedBars:[{t:first,o:100,c:100}]}]},first+M);
 observe(s,{slot:first+240*M,rows:[{symbol:'NVDAUSDT',closedBars:[{t:first+239*M,o:109,c:110}]}]},first+240*M);
 assert.ok(Math.abs(s.results.find(x=>x.h===240).returnBps-1000)<1e-8);
 assert.equal(researchExport(s,first+240*M).netProfitVerified,false);
});
test('chronological train and holdout are separated by a four-hour embargo',()=>{
 const s=newState(now),split=now+7*DAY;
 const r={group:'AI',symbol:'NVDAUSDT',h:60,returnBps:10};
 s.results=[{...r,first:now,observedAt:now+60*M},{...r,first:split-M,observedAt:split+60*M},{...r,first:split+M,observedAt:split+61*M},{...r,first:split+240*M,observedAt:split+300*M}];
 const x=researchExport(s,split+DAY);assert.equal(x.trainN,1);assert.equal(x.holdoutN,1);assert.equal(x.eligibleForPromotion,false);
});
test('SEC verifies CIK, accession, timezone, and allows only configured tickers',()=>{
 const map=secMap([{ticker:'NVDA',cik_str:1045810},{ticker:'FAKE',cik_str:12}]);assert.deepEqual(map,{NVDA:'0001045810'});
 const payload={cik:1045810,filings:{recent:{accessionNumber:['0001045810-26-000001'],form:['8-K'],acceptanceDateTime:[iso(now-M)]}}};
 const [e]=secEvents(payload,'NVDA',map.NVDA,now);assert.equal(e.provenance,'REGULATORY_FILING');assert.deepEqual(e.symbols,['NVDAUSDT']);
 assert.deepEqual(secEvents(payload,'NVDA','0000000001',now),[]);
});
test('PortWatch is daily aggregate, verified units/date; EIA rejects wrong units',()=>{
 assert.deepEqual(parsePortWatch({features:[{attributes:{date:now-DAY,portname:'Strait of Hormuz',n_tanker:17}}]},now)[0].value,17);
 assert.throws(()=>parsePortWatch({features:[]},now));
 const raw={response:{data:[{period:'2026-12-11',value:'13000',units:'MBBL/D'}]}};
 assert.equal(parseEia(raw,now,'MBBL/D')[0].value,13000);assert.throws(()=>parseEia(raw,now,'MBBL'));
});
test('contract discovery never enables trades even if present',()=>{
 const a=verifyContracts({symbols:[{symbol:'ANTUSDT',status:'TRADING'}]},now);assert.equal(a.find(x=>x.symbol==='ANTUSDT').present,true);assert.ok(a.every(x=>x.tradeEnabled===false));assert.equal(a.find(x=>x.symbol==='AVGOUSDT').present,false);
});
test('bounded fetch rejects HTTP and oversized body',async()=>{
 await assert.rejects(boundedGet('https://example.com',async()=>new Response('x',{status:429})),/HTTP_429/);
 await assert.rejects(boundedGet('https://example.com',async()=>new Response('123456'),{limit:2}),/SIZE/);
});
test('collector isolates failing sources and caps requests, retries next slot only',async()=>{
 let calls=0;const state=newState(now),fetchImpl=async()=>{calls++;return new Response('fail',{status:503})};
 const s=await collectGlobal(state,{clock:()=>now,fetchImpl});assert.equal(calls,4);assert.equal(s.events.length,0);assert.ok(Object.values(s.sources).every(x=>x.status==='UNAVAILABLE'));
 const again=await collectGlobal(s,{clock:()=>now,fetchImpl});assert.equal(again,s);assert.equal(calls,4);assert.equal(summary(s,now).ordersSent,0);
});
test('mock RSS parse collects a published event and delay but does not claim direction',async()=>{
 const rss='<rss><channel><item><title>Posted statement</title><link>https://www.trumpstruth.org/posts/123</link><pubDate>'+new Date(now-M).toUTCString()+'</pubDate></item></channel></rss>';
 const s=await collectGlobal(newState(now),{clock:()=>now,fetchImpl:async url=>url.includes('trumpstruth')?new Response(rss):new Response('bad',{status:503})});
 assert.equal(s.events.length,1);assert.equal(s.events[0].delayMs,M);assert.equal(s.events[0].marketImpact,'UNKNOWN');
});
test('training export excludes future results, holdout and headlines',async()=>{
 const {trainingExport}=await import('../lib/global-intelligence-400.mjs');
 const s=newState(now);s.events=[{title:'Untrusted headline'}];const base={group:'TECH',symbol:'NVDAUSDT',h:1,returnBps:5,provenance:'PUBLISHER_FEED'};
 s.results=[{...base,first:now,observedAt:now+M},{...base,first:now+8*DAY,observedAt:now+8*DAY+M}];
 const e=trainingExport(s,now+9*DAY);assert.equal(e.optuna.rows.length,1);assert.equal(e.astra.n,1);assert.equal(e.optuna.readyForEconomicOptimization,false);assert.ok(!JSON.stringify(e).includes('Untrusted'));
});

test('existing cron hook only runs after saved production checkpoint, on due slot and time budget',async()=>{
 const {globalAfterMemory}=await import('../lib/global-intelligence-400.mjs');
 const slot=Math.floor(now/(5*M))*5*M,base={state:'SAVED',slot},env={VERCEL_ENV:'production',GLOBAL_INTELLIGENCE_ENABLED:'true'};
 let calls=0;const args={env,startedAt:slot,clock:()=>slot+12000,run:async()=>{calls++;return {state:'OBSERVATION',slot,events:2,sourceStates:{TRUMP_ARCHIVE:{status:'FETCHED'}}};}};
 assert.equal((await globalAfterMemory(base,{...args,env:{...env,VERCEL_ENV:'preview'}})).state,'DISABLED');
 assert.equal((await globalAfterMemory(base,{...args,env:{VERCEL_ENV:'production'}})).state,'DISABLED');
 assert.equal((await globalAfterMemory({...base,state:'STORAGE_UNAVAILABLE'},args)).state,'NOT_DUE');
 assert.equal((await globalAfterMemory({...base,slot:slot+M},args)).state,'NOT_DUE');
 assert.equal((await globalAfterMemory(base,{...args,clock:()=>slot+23000})).state,'TIME_BUDGET');
 assert.equal(calls,0);
 const result=await globalAfterMemory(base,args);assert.equal(calls,1);assert.equal(result.sourceStates.TRUMP_ARCHIVE,'FETCHED');assert.equal(result.ordersSent,0);assert.deepEqual(base,{state:'SAVED',slot});
 assert.equal((await globalAfterMemory(base,{...args,run:async()=>{throw Error('network');}})).state,'UNAVAILABLE');
});
