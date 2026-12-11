import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeNewsMemory,newsMemorySummary,collectNewsMemory} from '../lib/news-memory.mjs';
import {evolutionView} from '../lib/evolution-status.mjs';
const M=60000,T=Date.parse('2026-12-11T18:00:00Z');
const event=(at=T)=>({title:'Possible announcement',url:'https://example.com/a',sourceId:'MEME',sourceKind:'MEDIA_DISCOVERY',possibleAssets:['SHIB','PEPE'],feedPublishedAt:new Date(T-M).toISOString(),observedAt:new Date(at).toISOString(),primaryTimeVerified:true,marketImpact:'POSITIVE'});
const report=candidates=>({status:'FETCHED',sources:[{id:'MEME',status:'FETCHED',count:candidates.length}],candidates});
test('deduplicate news and never trust direction or original timestamp claims',()=>{
 const a=mergeNewsMemory(null,report([event()]),T);
 const b=mergeNewsMemory(a,report([event(T+M)]),T+M);
 assert.equal(b.events.length,1);assert.equal(b.events[0].firstSeenAt,T);assert.equal(b.events[0].lastSeenAt,T+M);
 assert.equal(b.events[0].primaryTimeVerified,false);assert.equal(b.events[0].marketImpact,'UNKNOWN');
 assert.deepEqual(b.events[0].symbols,['1000SHIBUSDT','1000PEPEUSDT']);
 assert.equal(newsMemorySummary(b,T+M).verified,0);
 assert.equal(newsMemorySummary(b,T+30*M).state,'STALE');
 const c=mergeNewsMemory(b,report([event(T+M*2)]),T+M);
 assert.equal(c.events[0].lastSeenAt,T+M);
});
test('poll is limited to three allowlisted feeds; failed feeds are not healthy',async()=>{
 const requests=[];
 const r=await collectNewsMemory(null,()=>T,async(url)=>{requests.push(url);return {ok:false,status:503};});
 assert.equal(requests.length,3);assert.ok(requests.every(x=>x.startsWith('https://')));
 assert.equal(r.state,'UNAVAILABLE');assert.equal(newsMemorySummary(r,T).availableSources,0);
});
test('desktop status exposes missing symbols and only aggregate news',()=>{
 const s=mergeNewsMemory(null,report([event()]),T);
 const env={WEEX_MEMORY_ENABLED:'true',WEEX_MEMORY_UNTIL:'CONTINUOUS'};
 const b={slot:T-M,completedAt:T,rows:[],missing:[{symbol:'CHFUSDT',reason:'NO_FRESH_SYNCHRONIZED_FEED',private:'SECRET'},{symbol:'NOT_REAL',reason:'TIME_BUDGET'}],newsMemory:s};
 const x=evolutionView(b,T,env);
 assert.deepEqual(x.missingMarkets,[{symbol:'CHFUSDT',reason:'NO_FRESH_SYNCHRONIZED_FEED'}]);
 assert.equal(x.news.discovered,1);assert.equal(x.news.verified,0);
 assert.equal(JSON.stringify(x).includes('example.com'),false);assert.equal(JSON.stringify(x).includes('SECRET'),false);
});
