import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {collectMarketMemory,normalizeMemoryPair,memoryEnabled,MEMORY_SYMBOLS} from '../lib/market-memory.mjs';
const M=60000,t=1800000000000,now=t+10000,env={WEEX_MEMORY_ENABLED:'true',WEEX_MEMORY_UNTIL:new Date(now+M).toISOString()};
const candles=Array.from({length:12},(_,i)=>{const a=t+(i-11)*M;return [a,100,101,99,100,10,a+M-1,0,0,6]});
const book={lastUpdateId:17,bids:[[99.99,10],[99.89,1]],asks:[[100.01,1],[100.11,1]]};
const k={raw:candles,receivedAt:now,requestMs:100},b={raw:book,receivedAt:now,requestMs:100};
test('explicit expiry and synchronized same-minute pressure and book',()=>{
 assert.equal(memoryEnabled(env,now),true);
 assert.equal(memoryEnabled({...env,WEEX_MEMORY_UNTIL:'CONTINUOUS'},now+365*86400000),true);
 assert.equal(memoryEnabled({...env,WEEX_MEMORY_UNTIL:'CONTINUOUS',WEEX_MEMORY_ENABLED:'false'},now),false);
 assert.equal(memoryEnabled({...env,WEEX_MEMORY_UNTIL:'invalid'},now),false);
 assert.equal(memoryEnabled(env,now+M),false);
 assert.equal(memoryEnabled({...env,WEEX_MEMORY_UNTIL:new Date(now+8*86400000).toISOString()},now),false);
 assert.equal(normalizeMemoryPair('ALGOUSDT',k,b,now).closedPressure.at,t);
 assert.equal(normalizeMemoryPair('ALGOUSDT',k,{...b,receivedAt:now-3100},now),null);
 assert.equal(normalizeMemoryPair('ALGOUSDT',{...k,raw:candles.slice(0,-1)},b,now),null);
});
test('private immutable batch and disabled default; never writes orders',async()=>{
 let calls=0,writes=0;const slow=[];
 const fetchImpl=async url=>{calls++;if(/[?&]interval=1[dw]&/.test(url))slow.push(url);return {ok:true,headers:{get:()=>null},text:async()=>JSON.stringify(url.includes('klines')?candles:book)}};
 const write=async(path,body,options)=>{writes++;assert.match(path,/^market-memory\/v1\//);assert.equal(options.access,'private');assert.equal(options.allowOverwrite,false);const d=JSON.parse(body);assert.equal(d.rows.length,30);assert.equal(d.ordersSent,0)};
 const off=await collectMarketMemory({env:{},clock:()=>now,fetchImpl,read:async()=>null,write});assert.equal(off.state,'DISABLED');assert.equal(calls,0);
 const on=await collectMarketMemory({env,clock:()=>now,fetchImpl,read:async()=>null,write});assert.equal(on.state,'SAVED');assert.equal(on.recorded,MEMORY_SYMBOLS.length);assert.equal(on.byGroup.CRYPTO.recorded,16);assert.equal(on.byGroup.METALS.recorded,3);assert.equal(on.byGroup.FX.recorded,4);assert.equal(on.byGroup.EQUITY.recorded,7);assert.equal(calls,122);assert.equal(slow.length,2);assert.equal(new Set(slow.map(u=>new URL(u).searchParams.get('symbol'))).size,1);assert.deepEqual(slow.map(u=>new URL(u).searchParams.get('interval')).sort(),['1d','1w']);assert.equal(on.entryDiagnostics.checks,30);assert.equal(writes,1);
 const conflict=await collectMarketMemory({env,clock:()=>now,fetchImpl,read:async()=>null,write:async()=>{throw Error('already exists')}});assert.equal(conflict.state,'DUPLICATE_SLOT');
});

test('closed or stale feed never creates a fresh observation, all 30 remain configured',async()=>{
 const write=async(path,body)=>{const d=JSON.parse(body);assert.equal(d.rows.length,0);assert.equal(d.missing.length,30)};
 const fetchImpl=async url=>({ok:true,headers:{get:()=>null},text:async()=>JSON.stringify(url.includes('klines')?candles.slice(0,-1):book)});
 const r=await collectMarketMemory({env,clock:()=>now,fetchImpl,read:async()=>null,write});assert.equal(r.state,'SAVED');assert.equal(r.recorded,0);assert.equal(r.universe,30);assert.equal(r.missing,30);
});


test('core paper, entry/exit TRAIN and checkpoint work precede optional network and chart studies',()=>{
 const source=readFileSync(new URL('../lib/market-memory.mjs',import.meta.url),'utf8');
 const order=['await runUnifiedPilot','stepDynamicDesk(dynamicDesk','const recovery=await recoverStudies376','stepFinance372(recovered','await archiveLedger','nextLongContextSymbol(contextCache','await checkSettlements','stepChochComparison(chochComparison'];
 let last=-1;for(const marker of order){const at=source.indexOf(marker);assert.ok(at>last,marker+' must follow the higher-priority stage');last=at;}
 assert.match(source,/const executionBudget=\(\)=>clock\(\)-start<22500&&slot\+M-clock\(\)>4500/);
 for(const version of [396,397,398,399])assert.ok(source.includes('canRun'+version+':executionBudget'));
});
