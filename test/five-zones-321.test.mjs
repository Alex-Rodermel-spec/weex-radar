import test from 'node:test';
import assert from 'node:assert/strict';
import {commissionView} from '../lib/account-commission.mjs';
import {primaryPublication,verifyOfficialPublication} from '../lib/news-memory.mjs';
import {evolutionView} from '../lib/evolution-status.mjs';
import {stepEntryExitStudy,entryExitView} from '../lib/entry-exit-study.mjs';
const M=60000,T=1797063960000;
test('account commission rates are validated, never expose raw private response or invent API rate',()=>{
 const v=commissionView({symbol:'BTCUSDT',makerCommissionRate:'0.0002',takerCommissionRate:'0.0004',apiMakerCommissionRate:null,apiTakerCommissionRate:'0.0008',secret:'NO'},'BTCUSDT',T);
 assert.equal(v.manualMakerBps,2);assert.equal(v.manualTakerBps,4);assert.equal(v.apiMakerBps,null);assert.equal(v.apiTakerBps,8);assert.equal(v.ordersSent,0);assert.ok(!JSON.stringify(v).includes('secret'));assert.equal(commissionView({symbol:'ETHUSDT'},'BTCUSDT',T),null);
});
test('official article JSON-LD timestamp explicit zone; date-only is not verified',()=>{
 const html=x=>'<script type="application/ld+json">'+JSON.stringify({'@type':'NewsArticle',datePublished:x})+'</script>';
 assert.equal(primaryPublication(html('2026-12-12T08:00:00Z')),Date.parse('2026-12-12T08:00:00Z'));
 assert.equal(primaryPublication(html('2026-12-12')),null);
});
test('respect denied publisher access, no repeat requests to same host during backoff',async()=>{
 const events=[{url:'https://www.sec.gov/news/one',sourceId:'SEC',sourceKind:'OFFICIAL_FEED',firstSeenAt:T-M,pageCheckedAt:T,primaryPageFailure:'HTTP_403'},{url:'https://www.sec.gov/news/two',sourceId:'SEC',sourceKind:'OFFICIAL_FEED',firstSeenAt:T-M}];
 let calls=0;await verifyOfficialPublication({events},()=>T+M,async()=>{calls++;throw Error('unexpected');});assert.equal(calls,0);
});
test('price-only markets never increase synchronized coverage or authorize entry',()=>{
 const x=evolutionView({slot:T-M,completedAt:T,rows:[],missing:[{symbol:'EURUSDT',reason:'BOOK_NO_VOLUME_IN_BAND'},{symbol:'CSCOUSDT',reason:'EXECUTED_VOLUME_UNAVAILABLE'}],partialMarkets:[{symbol:'EURUSDT',spreadBps:51},{symbol:'CSCOUSDT',spreadBps:8}]},T,{WEEX_MEMORY_ENABLED:'true',WEEX_MEMORY_UNTIL:'CONTINUOUS'});
 assert.equal(x.marketCoverage.full,0);assert.equal(x.marketCoverage.priceOnly,2);assert.equal(x.marketCoverage.diagnostics[0].detail,'SPREAD_EXCEEDS_10BPS_EACH_SIDE');assert.ok(x.marketCoverage.diagnostics.every(p=>!p.tradeEligible));
});
test('fixed-horizon paired study separate from absent scenario native exit',()=>{
 const p={symbol:'ETHUSDT',d:1,first:T,entry:100,notional:100,margin:5,cost:.0026,stopPrice:98,takePrice:102,liqPrice:95};
 const q={direction:'LONG',paperEntry:99,entryAt:T-M,createdAt:T-2*M,state:'ACTIVE'};
 const bars=Array.from({length:16},(_,i)=>({t:T+(i-1)*M,o:i===0?99:100,c:100.1,h:100.1,l:i===0?99:100,v:10,b:5}));
 let s=stepEntryExitStudy(null,{accounts:[{leverage:2,position:p,history:[]}]},[],[{symbol:'ETHUSDT',closedBars:bars,lifecycle:{scenario:q}}],T+M,T+M);
 s=stepEntryExitStudy(s,{accounts:[]},[],[{symbol:'ETHUSDT',closedBars:bars}],T+15*M,T+15*M);
 let v=entryExitView(s).scenario;assert.equal(v.fixed15.completed,1);assert.equal(v.completed,0);
 s=stepEntryExitStudy(s,{accounts:[]},[],[],T+60*M,T+60*M);v=entryExitView(s).scenario;assert.equal(v.missingReasons.BOTH_EXITS_MISSING,1);assert.equal(v.fixed15.completed,1);
});

