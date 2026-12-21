
import test from 'node:test';
import assert from 'node:assert/strict';
import {SOURCES418,parseWeekly418,parseOilPrice418,parseTankers418,parseOfficialLinks418,mergeExternal418,collectExternal418,observeExternal418,externalView418,externalAstra418} from '../lib/external-context-418.mjs';
const M=60000,D=86400000,t=Date.parse('2026-12-21T19:00Z');
const src=id=>SOURCES418.find(x=>x.id===id);
const table=(label,vs='414,417</td><td>422,481')=>'<table><tr><th></th><th>12/04/26</th><th>12/11/26</th></tr><tr><td>'+label+'</td><td>'+vs+'</td><td><a>history</a></td></tr></table>';
const wh=(slug)=>'<a href="https://www.whitehouse.gov/presidential-actions/2026/12/'+slug+'/"><h2>Official action</h2></a>';
test('weekly stock and production values match dates and units, missing row fails closed',()=>{
 assert.deepEqual(parseWeekly418(table('Commercial Crude Oil (Excl. Lease Stock)'),'EIA_STOCKS',t),{period:'2026-12-11',value:422481,previous:414417,delta:8064,unit:'THOUSAND_BARRELS'});
 assert.equal(parseWeekly418(table('Domestic Production','14,215</td><td>14,202'),'EIA_PRODUCTION',t).delta,-13);
 assert.throws(()=>parseWeekly418(table('Domestic Production','14,215</td><td>--'),'EIA_PRODUCTION',t));
 assert.throws(()=>parseWeekly418(table('other'),'EIA_STOCKS',t));
});
test('daily oil CSV rejects stale, missing and malformed data',()=>{
 const raw='observation_date,DCOILWTICO,DCOILBRENTEU\n2026-12-17,55.01,59.02\n2026-12-18,56.02,58.02\n2026-12-19,.,.';
 assert.deepEqual(parseOilPrice418(raw,t),{period:'2026-12-18',wti:56.02,brent:58.02,wtiDelta:1.01,brentDelta:-1,unit:'USD_PER_BARREL_DAILY_NOT_LIVE'});
 assert.throws(()=>parseOilPrice418(raw,t+20*D));assert.throws(()=>parseOilPrice418('bad',t));
});
test('PortWatch is daily aggregate with complete selected chokepoints and missing is not zero',()=>{
 const features=['Strait of Hormuz','Suez Canal','Bab el-Mandeb'].flatMap(portname=>[4,5,6,7].map((n,i)=>({attributes:{portname,date:t-(10-i)*D,n_tanker:n}})));
 const p=parseTankers418(JSON.stringify({features}),t);assert.equal(p.points.HORMUZ.tankers,7);assert.equal(p.points.HORMUZ.previousMean,5);assert.equal(p.unit,'ESTIMATED_DAILY_TANKER_TRANSITS_NOT_REALTIME_AIS');
 assert.throws(()=>parseTankers418(JSON.stringify({features:features.slice(0,8)}),t));
 assert.throws(()=>parseTankers418(JSON.stringify({features,exceededTransferLimit:true}),t));
});
test('official link provenance, seed does not pretend publication time, duplicate and outage are excluded',()=>{
 const a=parseOfficialLinks418(wh('tariffs')+'<a href="https://evil.example/presidential-actions/2026/12/tariffs/">bad</a>',src('WHITE_HOUSE'));
 assert.equal(a.links.length,1);let state=mergeExternal418(null,src('WHITE_HOUSE'),a,t);assert.equal(state.events.length,0);
 const b=parseOfficialLinks418(wh('tariffs')+wh('trade-policy'),src('WHITE_HOUSE'));
 state=mergeExternal418(state,src('WHITE_HOUSE'),b,t+15*M);assert.equal(state.events.length,1);
 assert.equal(state.events[0].observedAt,t+15*M);assert.equal(state.events[0].scope,'RETRIEVAL_OBSERVATION_NOT_EVENT_TIME');
 state=mergeExternal418(state,src('WHITE_HOUSE'),b,t+30*M);assert.equal(state.events.length,1);
 state=mergeExternal418(state,src('WHITE_HOUSE'),parseOfficialLinks418(wh('new'),src('WHITE_HOUSE')),t+4*60*M);assert.equal(state.events.length,1);
});
test('numeric revisions do not create new observation events, period regression is rejected',()=>{
 const source=src('EIA_STOCKS');let s=mergeExternal418(null,source,{period:'2026-12-04',value:414417},t);
 s=mergeExternal418(s,source,{period:'2026-12-04',value:414419},t+M);assert.equal(s.events.length,0);
 s=mergeExternal418(s,source,{period:'2026-12-11',value:422481},t+2*M);assert.equal(s.events.length,1);
 assert.throws(()=>mergeExternal418(s,source,{period:'2026-12-04',value:414419},t+3*M));
});
test('only one source request per scheduled poll, failure cooldown, no replay of source on same slot',async()=>{
 let calls=[];const fetchImpl=async u=>{calls.push(u);return new Response(wh('first'));};
 let s=await collectExternal418(null,t,()=>t,fetchImpl);assert.equal(calls.length,1);assert.equal(s.sources.WHITE_HOUSE.status,'FETCHED');
 s=await collectExternal418(s,t,()=>t,fetchImpl);assert.equal(calls.length,1);
 s=await collectExternal418(s,t+M,()=>t+M,fetchImpl);assert.equal(calls.length,1);
 s=await collectExternal418(s,t+5*M,()=>t+5*M,async u=>{calls.push(u);return new Response('',{status:403});});
 assert.equal(calls.length,2);assert.equal(s.sources.OPEC.reason,'HTTP_403');
 assert.equal(externalView418(s,t+5*M).sources.find(x=>x.id==='OPEC').state,'UNAVAILABLE');
});
test('5–240 minute raw reaction uses exact future bars, does not fill missing price with zero or peek',()=>{
 const source=src('EIA_STOCKS');let s=mergeExternal418(null,source,{period:'2026-12-04',value:1},t-M);
 s=mergeExternal418(s,source,{period:'2026-12-11',value:2},t+1);
 const at=s.events[0].anchor;assert.equal(at,t+M);
 const row=(bars)=>[{symbol:'BTCUSDT',closedBars:bars}];
 s=observeExternal418(s,row([{t:at,o:100,c:101},{t:at+4*M,o:104,c:105}]),at+M);
 assert.equal(s.events[0].base.BTCUSDT,100);assert.equal(s.events[0].outcomes[5],undefined);
 s=observeExternal418(s,row([{t:at+4*M,o:104,c:105}]),at+5*M);
 assert.equal(s.events[0].outcomes[5].BTCUSDT,500);
 s=observeExternal418(s,row([{t:at+239*M,o:109,c:110}]),at+240*M);
 assert.equal(s.events[0].outcomes[240].BTCUSDT,1000);
 const v=externalView418(s,at+245*M);assert.equal(v.reacted[0].measured,1);assert.equal(v.reacted[0].missing,29);
 assert.equal(v.reacted[4].meanAbsBps,1000);assert.equal(v.ordersSent,0);assert.equal(v.individualAIS,false);
 assert.equal(externalAstra418(s,at+245*M).windows[4][3],30);
});

test('external research yields to core checkpoint limits only; ledger remains identical',async()=>{
 const {encodeExternalSafe418}=await import('../lib/external-context-418.mjs');
 const ledger={history:[{id:'1'}],balance:232};const batch={unifiedPilot:ledger,newsMemory:{external418:{events:[1]}}};
 const packed=encodeExternalSafe418(batch,b=>{if(b.newsMemory.external418.events)throw Error('CHECKPOINT_WIRE_LIMIT');return b;});
 assert.equal(packed.unifiedPilot,ledger);assert.equal(packed.newsMemory.external418.state,'STORAGE_PAUSED');
 assert.throws(()=>encodeExternalSafe418(batch,()=>{throw Error('CHECKPOINT_SCHEMA');}));
});
