import test from 'node:test';
import assert from 'node:assert/strict';
import {createAutoTrial,stepAutoTrial,entryReasons} from '../lib/auto-trader-72h.mjs';
import {consolidateMaster} from '../lib/master-quality.mjs';
import {unifiedRoutes} from '../lib/unified-entry-policy.mjs';
import {pressureArms,stepEntryAudit,entryAuditSummary,tradeReview} from '../lib/entry-audit.mjs';
import {mergeNewsMemory,officialLink,primaryPublication,verifyOfficialPublication,newsMemorySummary} from '../lib/news-memory.mjs';
const M=60000,T=Date.parse('2026-12-11T18:00:00Z'),now=T+2000;
const input=(opts={})=>({slot:T,observedAt:T+1000,rows:[{id:'p',symbol:'BTCUSDT',source:'WEDGE',direction:'LONG',at:T,decisionAt:T+1000,entryAt:T+2*M,sessionPreference:'IN_MODEL_SESSION',choch:true,pressure:false,book:false,...opts}]});
const row=(bars=[],extra={})=>({symbol:'BTCUSDT',sessionPreference:'IN_MODEL_SESSION',at:T+1000,book:{spreadBps:2},closedBars:bars,...extra});
test('diagnostic gate is equivalent to original #311 predicate, including unknown fields',()=>{
 for(const pressure of [true,false,undefined])for(const book of [true,false,undefined])for(const conflict of [true,false])for(const spread of [undefined,0,20,21,NaN])for(const at of [undefined,T-2*M,T+1000,T+3000]){
  const p=consolidateMaster(input({pressure,book,receipts:{FORECAST:conflict?'CONFLICT':'ALIGNED'}})).anchors[0],r=row([],{book:{spreadBps:spread},at}),u=unifiedRoutes(p);
  const old=!!((u.BALANCED||u.ALL_THREE)&&p.first>=T+M&&p.first>now&&p.first+15*M<=T+72*60*M&&r?.sessionPreference==='IN_MODEL_SESSION'&&Number.isFinite(r.book?.spreadBps)&&r.book.spreadBps<=20&&r.at<=now&&now-r.at<=M);
  assert.equal(entryReasons(p,r,T,now,T+72*60*M).length===0,old);
 }
 const s=stepAutoTrial(createAutoTrial(T),[input()],[row()],T,now);
 assert.equal(s.opportunities,0);assert.equal(s.diagnostics.anchors,1);assert.equal(s.diagnostics.reasons.NO_FLOW_CONFIRMATION,1);assert.equal(s.diagnostics.reasons.NO_UNIFIED_ROUTE,1);assert.equal(s.accounts.every(a=>a.balance===50&&!a.pending),true);
 assert.equal(stepAutoTrial(s,[input()],[row()],T,now),s);
});
test('ablation freezes future next open, keeps original gates and same horizon, no duplicate',()=>{
 const p=consolidateMaster(input()).anchors[0];assert.deepEqual(pressureArms(p),{STRICT:false,WITHOUT_FLOW:false,WITHOUT_PRESSURE:false,WITHOUT_BOTH:true,SAFE_BASE:true});
 const s=stepEntryAudit(null,[input()],[row()],T,now);assert.equal(s.expected,1);assert.equal(s.measured,0);
 const bars=Array.from({length:15},(_,i)=>({t:T+(2+i)*M,o:100,h:102,l:99,c:101}));
 const next=stepEntryAudit(s,[input()],[row(bars)],T+17*M,T+17*M);
 const v=entryAuditSummary(next);assert.equal(v.measured,1);assert.equal(v.expected,1);
 const a=v.cohorts[0].arms;assert.equal(a.find(x=>x.arm==='STRICT').n,0);assert.ok(Math.abs(a.find(x=>x.arm==='WITHOUT_BOTH').meanNetBps-74)<1e-8);
 assert.ok(Math.abs(a.find(x=>x.arm==='WITHOUT_BOTH').meanStressBps-64)<1e-8);
 assert.equal(v.news.find(x=>x.key==='WITHOUT_CONTEXT').n,1);
 assert.equal(stepEntryAudit(next,[input()],[row(bars)],T+17*M,T+17*M),next);
});
test('missing future bar stays missing and no fabricated returns',()=>{
 const a=stepEntryAudit(null,[input()],[row()],T,now);
 const b=stepEntryAudit(a,[],[row()],T+20*M,T+20*M);
 assert.equal(b.missing,1);assert.equal(b.measured,0);assert.equal(b.pending.length,0);
});
test('closed-trade review is read-only and counts same-signal accounts as dependent',()=>{
 const s=createAutoTrial(T);assert.equal(tradeReview(s).state,'NO_CLOSED_TRADES');
 s.accounts[0].history.push({direction:'LONG',route:'BALANCED',reason:'STOP',netEur:-.5,modeledCostEur:.03});
 const copy=JSON.stringify(s),r=tradeReview(s);assert.equal(r.closed,1);assert.equal(r.net,-.5);assert.equal(r.cost,.03);assert.equal(r.notIndependentAcrossLeverage,true);assert.equal(JSON.stringify(s),copy);
});
test('primary publication check requires allowlisted publisher and explicit timezone; never infer market direction',async()=>{
 const e={sourceId:'FED',sourceKind:'OFFICIAL_FEED',title:'Fed release',url:'https://www.federalreserve.gov/newsevents/pressreleases/test.htm',possibleAssets:['BTC'],feedPublishedAt:new Date(T-M).toISOString(),observedAt:new Date(T).toISOString()};
 const s=mergeNewsMemory(null,{status:'FETCHED',candidates:[e]},T);
 assert.equal(officialLink({...s.events[0],url:'https://www.federalreserve.gov.evil.test/x'}),null);
 assert.equal(primaryPublication('<meta name="datePublished" content="2026-12-11">'),null);
 const html='<meta property="article:published_time" content="'+new Date(T-M).toISOString()+'">';
 const urls=[];await verifyOfficialPublication(s,()=>T,async(url)=>{urls.push(url);return new Response(html)});
 assert.deepEqual(urls,[e.url]);const v=newsMemorySummary(s,T);assert.equal(v.publicationTimesMatched,1);assert.equal(v.verified,0);assert.equal(s.events[0].primaryTimeVerified,false);assert.equal(s.events[0].marketImpact,'UNKNOWN');
});
