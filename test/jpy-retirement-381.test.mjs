import test from 'node:test';
import assert from 'node:assert/strict';
import {MEMORY_SYMBOLS,HISTORICAL_MEMORY_SYMBOLS,memoryGroup,historicalMemoryGroup} from '../memory-universe.mjs';
import {readBatch} from '../lib/market-memory.mjs';
import {createUnifiedPilot,applyOwnerPaperMode,applyDynamicCapacity} from '../lib/unified-paper-pilot-347.mjs';
import {ledger372} from '../lib/financial-reporting-372.mjs';
import {marketForecastProfile} from '../lib/market-forecast-profiles.mjs';
import {forecastNotificationAllowed} from '../lib/forecast-notification-universe.mjs';
const T=1800000000000,M=60000;
test('JPY is retired in active market and forecast; legacy row and accounting remain readable',async()=>{
 assert.equal(MEMORY_SYMBOLS.length,30);assert.equal(HISTORICAL_MEMORY_SYMBOLS.length,31);assert.equal(memoryGroup('JPYUSDT'),null);assert.equal(historicalMemoryGroup('JPYUSDT'),'FX');assert.equal(marketForecastProfile('JPYUSDT'),null);assert.equal(forecastNotificationAllowed('JPYUSDT'),false);
 const b={slot:T,policy:'market-memory-v1',rows:HISTORICAL_MEMORY_SYMBOLS.map(symbol=>({symbol}))};const replay=await readBatch(T,async()=>({stream:new Response(JSON.stringify(b)).body}));assert.deepEqual(replay.rows,b.rows);
 const p=createUnifiedPilot(T);p.slot=T+M;p.balance=251;p.history=[{id:'historical-jpy',symbol:'JPYUSDT',direction:'LONG',entryAt:T,exitAt:T+M,netBeforeFunding:1,notional:100,costBps:30}];assert.equal(ledger372(p).records[0].symbol,'JPYUSDT');
});
test('existing paper retirement migration preserves ledger; no fabricated close',()=>{
 const p=applyDynamicCapacity(applyOwnerPaperMode(createUnifiedPilot(T),T),T);p.capacityMode.universeSize=31;p.maxConcurrent=31;p.pending=[{id:'jpy-pending',symbol:'JPYUSDT',d:1},{id:'keep',symbol:'BTCUSDT',d:-1}];p.balance=243;const q=applyDynamicCapacity(p,T+M);assert.equal(q.maxConcurrent,30);assert.equal(q.balance,p.balance);assert.deepEqual(q.history,p.history);assert.deepEqual(q.pending,[p.pending[1]]);assert.equal(q.audit.at(-1).reason,'MARKET_RETIRED');
 const active={...p,positions:[{symbol:'JPYUSDT'}]};assert.equal(applyDynamicCapacity(active,T+M),active);
});
