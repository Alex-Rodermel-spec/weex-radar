import test from 'node:test';
import assert from 'node:assert/strict';
import {canonicalDecisions,canonicalDecisionView} from '../lib/canonical-decision.mjs';
import {MEMORY_SYMBOLS} from '../memory-universe.mjs';
const M=60000,t=1800000000000,now=t+2000;
const receipt=(patch={})=>({symbol:'BTCUSDT',direction:'LONG',source:'RADAR',id:'r',at:t,decisionAt:t+1000,entryAt:t+2*M,sessionPreference:'IN_MODEL_SESSION',receipts:{FORECAST:'ALIGNED'},book:true,...patch});
const input=rows=>({policy:'mega-confluence-v1',slot:t,observedAt:t+1000,rows});
const market=(symbol='BTCUSDT')=>({symbol,at:t+1000,sessionPreference:'IN_MODEL_SESSION',book:{spreadBps:5}});
const run=(xs,rs=[market()],partial=[])=>canonicalDecisions([input(xs)],rs,partial,t,now);
const btc=s=>s.decisions.find(x=>x.symbol==='BTCUSDT');
test('all 30 markets, explicit missing receipts and price-only status',()=>{
 const s=run([receipt()],[market()],[{symbol:'EURUSDT'}]);
 assert.deepEqual(s.decisions.map(x=>x.symbol),MEMORY_SYMBOLS);assert.equal(s.decisions.length,30);
 assert.equal(btc(s).state,'CANDIDATE_WATCH');assert.equal(btc(s).tradeReady,false);assert.equal(s.ordersSent,0);
 assert.ok(s.decisions.find(x=>x.symbol==='EURUSDT').reasons.includes('PRICE_ONLY'));
 assert.ok(s.decisions.find(x=>x.symbol==='ETHUSDT').reasons.includes('NO_COMMON_RECEIPT'));
});
test('source order does not change decision; stable ID and merged alignment',()=>{
 const a=receipt(),b=receipt({id:'f',source:'FOLLOWER',receipts:{FOLLOWER:'ALIGNED'}});
 const x=btc(run([a,b])),y=btc(run([b,a]));
 assert.deepEqual(x,y);assert.equal(x.id,btc(run([a])).id);
 assert.deepEqual(x.sources,['FOLLOWER','RADAR']);
 assert.equal(x.receiptStates.FORECAST,'ALIGNED');assert.equal(x.receiptStates.FOLLOWER,'ALIGNED');
 assert.equal(x.routes.ALL_THREE,true);assert.equal(x.lineage.length,2);
});
test('opposing directions or contradictory receipt alignment are never ready',()=>{
 assert.ok(btc(run([receipt(),receipt({id:'f',direction:'SHORT'})])).reasons.includes('DIRECTION_CONFLICT'));
 const x=btc(run([receipt(),receipt({id:'f',source:'FORECAST',receipts:{FORECAST:'CONFLICT'}})]));
 assert.equal(x.receiptStates.FORECAST,'MIXED');assert.equal(x.state,'NOT_READY');assert.equal(x.routes.ALL_THREE,false);
});
test('entry-time conflict does not pick first receipt',()=>{
 const a=receipt({decisionAt:t,entryAt:t+M}),b=receipt({id:'b',decisionAt:t,entryAt:t+2*M});
 const s=canonicalDecisions([{...input([a,b]),observedAt:t}],[market()],[],t,now);
 assert.ok(btc(s).reasons.includes('ENTRY_TIME_CONFLICT'));assert.equal(btc(s).entryAt,null);assert.equal(btc(s).id,null);
});
test('invalid, future and missing inputs, ambiguous snapshots and stale view',()=>{
 assert.ok(btc(run([receipt({at:t+2000})])).reasons.includes('INVALID_RECEIPT'));
 assert.equal(canonicalDecisions([input([]),input([receipt()])],[market()],[],t,now).state,'AMBIGUOUS_INPUT');
 const n=canonicalDecisions([],[market()],[],t,now);assert.equal(n.state,'COMMON_INPUT_MISSING');
 assert.equal(canonicalDecisionView(n,now+2*M).state,'STALE');
 assert.equal(canonicalDecisions([{...input([receipt()]),observedAt:now+1}],[market()],[],t,now).state,'COMMON_INPUT_MISSING');
});
test('expired prior-slot receipt, duplicate market and invalid spread fail closed',()=>{
 const prev={policy:'mega-confluence-v1',slot:t-M,observedAt:t-M,rows:[receipt({at:t-M,decisionAt:t-M,entryAt:t})]};
 assert.ok(btc(canonicalDecisions([prev],[market()],[],t,now)).reasons.includes('ENTRY_EXPIRED'));
 assert.ok(btc(run([receipt()],[market(),market()])).reasons.includes('MARKET_DATA_UNAVAILABLE'));
 assert.ok(btc(run([receipt()],[{...market(),book:{spreadBps:-1}}])).reasons.includes('SPREAD_OR_BOOK'));
});
test('divergent receipt ID fails closed; identical receipt has one lineage',()=>{
 const a=receipt();assert.equal(btc(run([a,a])).lineage.length,1);
 assert.ok(btc(run([a,receipt({source:'FOLLOWER'})])).reasons.includes('RECEIPT_ID_CONFLICT'));
});

test('lifecycle preserves same decision ID, no invented entry without execution',async()=>{
 const {stepCanonicalLifecycle,canonicalLifecycleView}=await import('../lib/canonical-decision.mjs');
 const c=run([receipt()]);let s=stepCanonicalLifecycle(null,c,[market()],t,now);
 const id=btc(c).id;assert.equal(s.records[id].state,'WAIT_ENTRY_CHECK');
 assert.equal(stepCanonicalLifecycle(s,c,[],t,now),s);
 s=stepCanonicalLifecycle(s,null,[],t+5*M,t+5*M+1000);
 assert.equal(s.records[id].state,'ENTRY_UNCONFIRMED');assert.equal(s.records[id].entryPrice,undefined);
 assert.equal(canonicalLifecycleView(s,t+5*M+1000).ordersSent,0);assert.equal(s.missingCycles,4);
});
test('SMART model entry and exit linked without inventing portfolio trade',async()=>{
 const {stepCanonicalLifecycle,canonicalLifecycleView}=await import('../lib/canonical-decision.mjs');
 const first=t+2*M,base={direction:'LONG',first,triggerObservedAt:now,stop:98,take1:101,take2:102};
 const row=(at,scenario)=>({symbol:'BTCUSDT',at,lifecycle:{available:true,observedAt:at,scenario}});
 const c=run([receipt()]);let s=stepCanonicalLifecycle(null,c,[row(now,{...base,state:'WAIT_ENTRY'})],t,now);
 const id=btc(c).id;assert.equal(s.records[id].scenarioLinked,true);
 const next=t+3*M+1000;s=stepCanonicalLifecycle(s,null,[row(next,{...base,state:'ACTIVE',entryAt:first,paperEntry:100,mark:101,markNetBps:74})],t+3*M,next);
 assert.equal(s.records[id].state,'MODEL_ACTIVE');assert.equal(s.records[id].entryPrice,100);
 const end=t+4*M+1000;s=stepCanonicalLifecycle(s,null,[row(end,{...base,state:'EXIT',entryAt:first,paperEntry:100,exit:102,exitAt:t+4*M,netBps:174,reason:'TARGET'})],t+4*M,end);
 assert.equal(s.records[id].state,'MODEL_CLOSED');assert.equal(s.records[id].netBps,174);assert.equal(canonicalLifecycleView(s,end).changesPortfolio,false);
});
test('standalone SMART is not a common confirmation; historical exits not imported',async()=>{
 const {stepCanonicalLifecycle}=await import('../lib/canonical-decision.mjs');
 const row={symbol:'MSFTUSDT',at:now,lifecycle:{available:true,observedAt:now,scenario:{direction:'SHORT',first:t+2*M,triggerObservedAt:now,state:'WAIT_ENTRY',stop:444,take2:440}}};
 const s=stepCanonicalLifecycle(null,null,[row],t,now),p=Object.values(s.records)[0];
 assert.equal(p.commonState,'NO_COMMON_RECEIPT');assert.equal(p.direction,'SHORT');
 const historical=structuredClone(row);historical.lifecycle.scenario.state='EXIT';historical.lifecycle.scenario.paperEntry=442;
 assert.equal(Object.keys(stepCanonicalLifecycle(null,null,[historical],t,now).records).length,0);
});

test('canonical source provenance keeps CORE and MTF, preserves declared receipts without inventing confirmations',()=>{
 const p=receipt({source:'CORE',receiptSources:['RADAR','FOLLOWER','UNTRUSTED'],receipts:{FORECAST:'ALIGNED'}});
 const a=btc(run([p,receipt({id:'m',source:'MTF',receipts:{}})]));
 assert.deepEqual(a.sources,['CORE','FOLLOWER','MTF','RADAR']);assert.deepEqual(a.observedReceiptSources,['FOLLOWER','RADAR']);assert.equal(a.receiptStates.FORECAST,'ALIGNED');assert.equal(a.receiptStates.FOLLOWER,'UNKNOWN');assert.equal(a.routes.ALL_THREE,false);
});

test('receipt audit distinguishes direct, declared, alignment-only, invalid and absent evidence without inferring scan health',()=>{
 const s=run([receipt({source:'RADAR',receiptSources:['FOLLOWER'],receipts:{FORECAST:'ALIGNED'}}),
 receipt({symbol:'ETHUSDT',source:'FORECAST',id:'invalid',at:now+1})]);
 const a=s.sourceAudit;
 assert.equal(a.inputState,'OBSERVED');assert.equal(a.inputRows,2);assert.equal(a.marketsWithCandidates,2);
 assert.equal(a.sources.RADAR.directMarkets,1);
 assert.equal(a.sources.FOLLOWER.declaredMarkets,1);
 assert.equal(a.sources.FORECAST.alignmentMarkets,1);
 assert.equal(a.sources.FORECAST.invalidMarkets,1);
 assert.equal(a.sources.FORECAST.noEvidenceMarkets,28);
 assert.equal(a.sources.FORECAST.scanState,'UNKNOWN');
 assert.equal(btc(s).receiptStates.RADAR,'UNKNOWN');
 assert.equal(btc(s).tradeReady,false);assert.equal(s.ordersSent,0);
});
test('empty versus missing snapshot is explicit; neither proves source scan health',()=>{
 const e=run([]),m=canonicalDecisions([],[market()],[],t,now);
 assert.equal(e.sourceAudit.inputState,'OBSERVED');assert.equal(e.sourceAudit.inputRows,0);
 assert.equal(m.sourceAudit.inputState,'COMMON_INPUT_MISSING');assert.equal(m.sourceAudit.inputRows,null);
 for(const a of [e,m])for(const x of Object.values(a.sourceAudit.sources)){
  assert.equal(x.noEvidenceMarkets,30);assert.equal(x.scanState,'UNKNOWN');
 }
});

