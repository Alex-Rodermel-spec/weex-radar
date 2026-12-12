import test from 'node:test';
import assert from 'node:assert/strict';
import {marketContext,stepQualityLab,qualityLabView} from '../lib/quality-lab.mjs';
import {replayProtection,stepEntryExitStudy,entryExitView} from '../lib/entry-exit-study.mjs';
import {mergeNewsMemory,newsMemorySummary} from '../lib/news-memory.mjs';
import {NEWS_DISCOVERY_SOURCES} from '../lib/v110-news-discovery.mjs';
const M=60000,T=1797063960000;
const bar=(t,o=100,c=100,h=Math.max(o,c),l=Math.min(o,c),v=10,b=5)=>({t,o,c,h,l,v,b});
const plan={d:1,entry:100,notional:100,cost:.0026,stopPrice:98,takePrice:102,liqPrice:95,margin:5,first:T};
test('lower protection threshold can activate only after close; baseline unchanged',()=>{
 const bars=[bar(T,100,100.4,100.45,99.9),bar(T+M,100.4,100.1,100.4,100.05),...Array.from({length:13},(_,i)=>bar(T+(i+2)*M,100.1,100.1))];
 assert.equal(replayProtection(plan,bars,'BASE').reason,'TIME');
 assert.equal(replayProtection(plan,bars,'BREAK_EVEN').reason,'TIME');
 const a=replayProtection(plan,bars,'BREAK_EVEN',{activation:.001});
 assert.equal(a.reason,'PROTECTED_STOP');assert.equal(a.exitAt,T+2*M);assert.ok(Math.abs(a.netEur)<1e-9);
 assert.equal(replayProtection(plan,bars,'BASE',{hold:3}).exitAt,T+3*M);
});
test('reversal uses next open, not favorable hindsight or later intrabar extreme',()=>{
 const a=[bar(T,100,99.9),bar(T+M,99.9,99.8),bar(T+2*M,99.7,99.7,101,94)];
 const v=replayProtection(plan,a,'BASE',{reversal:true});assert.equal(v.reason,'REVERSAL_NEXT_OPEN');assert.equal(v.exitAt,T+3*M);assert.ok(Math.abs(v.netEur+.56)<1e-9);
});
test('ATR context requires complete prior bars, labels proxy not prediction',()=>{
 const a=Array.from({length:20},(_,i)=>bar(T+i*M,100+i*.1,100+(i+1)*.1));
 const q=marketContext(a,1,26);assert.equal(q.regime,'TREND_ALIGNED');assert.ok(q.ratio>0);assert.equal(marketContext(a.slice(1),1,26),null);
});
test('new trigger freezes earlier and delayed future opens; no lookahead or account writes',()=>{
 const slot=T,now=slot+1000,first=T+M;
 const past=Array.from({length:20},(_,i)=>bar(T+(i-20)*M,100,100,100.1,99.9));
 const row={symbol:'ETHUSDT',group:'CRYPTO',at:now,live:{time:slot},sessionPreference:'IN_MODEL_SESSION',book:{spreadBps:1},closedBars:past,lifecycle:{scenario:{state:'WAIT_ENTRY',triggerObservedAt:now,checkFrom:slot,first:first+M,d:1,entry:99.9,stop:98,take1:102}}};
 const copy=JSON.stringify(row),s=stepQualityLab(null,[],[row],slot,now);
 assert.equal(s.pending.length,1);assert.equal(s.pending[0].early,first);assert.equal(s.pending[0].reference,first+M);assert.equal(JSON.stringify(row),copy);
 const future=Array.from({length:17},(_,i)=>bar(T+i*M,100,100.1,100.2,100));
 const end=first+16*M;
 const v=qualityLabView(stepQualityLab(s,[],[{symbol:'ETHUSDT',closedBars:[...past,...future]}],end,end));
 assert.equal(v.timing[0].early.entered,1);assert.equal(v.timing[0].meanLeadMinutes,1);assert.equal(v.cohorts[0].arms.length,13);assert.equal(v.automaticPromotion,false);
});
test('COMPLETE result paired with available X2 when X20 inactive',()=>{
 const p={...plan,symbol:'ETHUSDT'},q={direction:'LONG',paperEntry:99,entryAt:T-M,createdAt:T-2*M,state:'ACTIVE'};
 const s=stepEntryExitStudy(null,{accounts:[{leverage:2,position:p,history:[]}]},[],[{symbol:'ETHUSDT',closedBars:[],lifecycle:{scenario:q}}],T+M,T+M);
 assert.equal(s.pairStats.matched,1);
 const h={symbol:'ETHUSDT',direction:'LONG',entryAt:T,exitAt:T+15*M,entryPrice:100,exitPrice:100.1,netEur:-.16,modeledCostEur:.26,notionalEur:100,reason:'TIME'};
 const v=entryExitView(stepEntryExitStudy(s,{accounts:[{leverage:2,history:[h]}]},[],[{symbol:'ETHUSDT',closedBars:[],lifecycle:{scenario:{...q,state:'COMPLETE',netBps:30,exitAt:T+10*M}}}],T+15*M,T+15*M));
 assert.equal(v.scenario.completed,1);assert.equal(v.scenario.recent[0].autoLeverage,2);
});
test('official links survive media flood; publication diagnostics do not imply verified events',()=>{
 const source=NEWS_DISCOVERY_SOURCES.find(x=>x.kind==='OFFICIAL_FEED'),url=new URL('/release/320',source.url).href;
 const event=(u,sourceId,sourceKind,at)=>({url:u,sourceId,sourceKind,feedPublishedAt:new Date(at-M).toISOString(),observedAt:new Date(at).toISOString(),possibleAssets:[]});
 const a=mergeNewsMemory(null,{status:'FETCHED',candidates:[event(url,source.id,source.kind,T-M),...Array.from({length:110},(_,i)=>event('https://example.com/'+i,'MEDIA','MEDIA_DISCOVERY',T))]},T);
 assert.equal(a.events.length,100);const v=newsMemorySummary(a,T);assert.equal(v.officialFeedLinks,1);assert.equal(v.publicationDiagnostics.NOT_CHECKED,1);assert.equal(v.verified,0);assert.equal(v.eventVerificationState,'NOT_IMPLEMENTED');
});

test('extended holds are opt-in and retain frozen bracket',()=>{
 const bars=Array.from({length:30},(_,i)=>bar(T+i*M,100,100+(i+1)*.02));
 assert.equal(replayProtection(plan,bars,'BASE').exitAt,T+15*M);
 assert.equal(replayProtection(plan,bars,'BASE',{hold:20}).exitAt,T+20*M);
 assert.equal(replayProtection(plan,bars,'BASE',{hold:30}).exitAt,T+30*M);
 assert.equal(replayProtection(plan,bars,'BASE',{hold:31}),null);
 const stopped=bars.map((b,i)=>i===17?bar(b.t,100,100,100,97):b);
 assert.equal(replayProtection(plan,stopped,'BASE',{hold:30}).reason,'STOP');
});
test('paired horizons require complete 30m path, preserve original cohort, and never promote',()=>{
 const slot=T,now=slot+1000,first=T+M;
 const past=Array.from({length:20},(_,i)=>bar(T+(i-20)*M,100,100,100.1,99.9));
 const row={symbol:'ETHUSDT',group:'CRYPTO',at:now,live:{time:slot},sessionPreference:'IN_MODEL_SESSION',book:{spreadBps:1},closedBars:past,lifecycle:{scenario:{state:'WAIT_ENTRY',triggerObservedAt:now,checkFrom:slot,first:first+M,d:1,entry:99.9,stop:98,take1:102}}};
 const s=stepQualityLab(null,[],[row],slot,now);
 const future=Array.from({length:33},(_,i)=>bar(T+i*M,100,100.1,100.2,100));
 const run=(prior,bars,end)=>stepQualityLab(prior,[],[{symbol:'ETHUSDT',closedBars:[...past,...bars]}],end,end);
 const mid=run(s,future.slice(0,17),first+16*M);assert.equal(mid.horizons.pending.length,1);assert.equal(qualityLabView(mid).cohorts[0].arms.length,13);
 const v=qualityLabView(run(mid,future,first+30*M));assert.equal(v.horizons.pending,0);assert.equal(v.horizons.cohorts[0].arms.length,3);assert.ok(v.horizons.cohorts[0].arms.every(a=>a.entered===1));assert.equal(v.horizons.cohorts[0].arms[1].paired,1);assert.equal(v.automaticPromotion,false);
 const missing=qualityLabView(run(mid,future.filter(b=>b.t!==first+25*M),first+33*M));assert.ok(missing.horizons.cohorts[0].arms.every(a=>a.missing===1&&a.entered===0));
});
