import test from 'node:test';
import assert from 'node:assert/strict';
import {alignedReturns,pearsonPairs,correlationView,portfolioOverlap,evidenceView} from '../lib/portfolio-evidence-342.mjs';
import {newsTimingView,officialRelease} from '../lib/news-release-audit-342.mjs';
import {parseDiscoveryFeed,NEWS_DISCOVERY_SOURCES} from '../lib/v110-news-discovery.mjs';
import {trainingBrief,runAstraWeek,weekStart,astraWeekStatus,astraDailyStatus,hourlyAstraDiagnostics,dayStart} from '../lib/astra-weekly-342.mjs';
import {PRO_ARMS} from '../lib/self-evolution-pro.mjs';
const M=60000,DAY=1440*M,T=1800000000000;
const bar=(t,o,c)=>({t,o,h:Math.max(o,c),l:Math.min(o,c),c});
const row=(symbol,sign=1,missing=false)=>({symbol,at:T,closedBars:Array.from({length:180},(_,i)=>bar(T-(180-i)*M,100,100*Math.exp(sign*Math.sin(Math.floor(i/5))*.001))).filter((_,i)=>!missing||i%5!==0)});
test('correlation uses identical timestamps, signed direction, not price level',()=>{const v=correlationView([row('BTC'),row('ETH'),row('XRP',-1)],T);assert.equal(v.measuredPairs,3);assert.ok(v.pairs.find(x=>x.a==='BTC'&&x.b==='ETH').r>.999);assert.equal(portfolioOverlap({symbol:'BTC',d:1},[{symbol:'ETH',d:1}],v).state,'CONCENTRATED');assert.equal(portfolioOverlap({symbol:'BTC',d:1},[{symbol:'XRP',d:-1}],v).state,'CONCENTRATED');assert.equal(portfolioOverlap({symbol:'BTC',d:1},[{symbol:'ETH',d:-1}],v).state,'MEASURED');});
test('unknown pair not zero and duplicate/incomplete bars excluded',()=>{const a=row('BTC'),b=row('ETH',1,true);assert.equal(alignedReturns(b,T).size,0);const v=correlationView([a,b],T);assert.equal(v.unknownPairs,1);assert.equal(portfolioOverlap({symbol:'BTC',d:1},[{symbol:'ETH',d:1}],v).state,'UNKNOWN');a.closedBars.push(a.closedBars[0]);assert.equal(alignedReturns(a,T).size,35);});
test('evidence cannot pass from zero trades or uncertain funding',()=>{const r=evidenceView({state:'RUNNING',history:[],cycles:20,missingCycles:0});assert.equal(r.state,'NOT_ESTABLISHED');assert.ok(r.reasons.includes('MIN_100_CLOSED_POSITIONS'));assert.ok(r.reasons.includes('MIN_20_UTC_DAYS'));const h={entryAt:T-M,exitAt:T,netBeforeFunding:10,fundingState:'UNVERIFIED'};assert.equal(evidenceView({history:[h]}).net,null);});
test('evidence gate never promotes even if necessary thresholds pass',()=>{const history=Array.from({length:100},(_,i)=>({entryAt:T-i*DAY-M,exitAt:T-i*DAY,quantity:1,entryPrice:100,exitPrice:102,netBeforeFunding:2,estimatedFunding:0,fundingState:'PUBLIC_HISTORY'}));const r=evidenceView({history,cycles:500,missingCycles:0,state:'FINISHED'});assert.equal(r.state,'REVIEW_ONLY');assert.equal(r.automaticPromotion,false);});
const e={id:'a',sourceId:'FED',sourceKind:'OFFICIAL_FEED',url:'https://www.federalreserve.gov/newsevents/pressreleases/monetary20261214a.htm',feedPublishedAt:T-1000,primaryPagePublishedAt:T-1000,primaryPageVerified:true,firstSeenAt:T};
test('publication latency verified only from matched official page; not underlying event',()=>{const v=newsTimingView({events:[e]},T);assert.equal(v.verifiedReleasePublications,1);assert.equal(v.verifiedUnderlyingEvents,0);assert.equal(v.medianLatencySeconds,1);assert.equal(officialRelease({...e,primaryPagePublishedAt:T+M},T),null);assert.equal(officialRelease({...e,url:'https://other.invalid/newsevents/pressreleases/monetary20261214a.htm'},T),null);});
test('official RSS unzoned time rejected',()=>{const s=NEWS_DISCOVERY_SOURCES.find(x=>x.id==='FED'),xml='<rss><channel><item><title>A</title><link>https://www.federalreserve.gov/newsevents/pressreleases/a.htm</link><pubDate>2027-01-15T00:00:00</pubDate></item></channel></rss>';assert.equal(parseDiscoveryFeed(xml,s,T).length,0);});
const epoch=Math.floor(T/DAY)*DAY,day=Math.floor(epoch/DAY);
const batch={slot:T,selfEvolutionPro:{phase:0,epoch,slot:T,pending:[],frozen:{},selected:{},decisions:{},days:{[day]:{CRYPTO_LONG:{expected:40,measured:40,newsKnown:0,newsUnknown:40,arms:PRO_ARMS.map(()=>[40,-400,-800,200,30])}}}}};
function store(){const m=new Map();return {read:async k=>m.has(k)?{stream:new Response(m.get(k)).body}:null,write:async(k,v)=>{if(m.has(k))throw Error('exists');m.set(k,v);}};}
test('Astra training-only aggregate, not holdout',()=>{assert.ok(trainingBrief(batch).rows.length);assert.equal(trainingBrief({...batch,selfEvolutionPro:{...batch.selfEvolutionPro,phase:1}}),null);});
test('one paid attempt per UTC week, fail closed on missing lock',async()=>{const s=store();let calls=0;const fetchImpl=async()=>{calls++;return {ok:true,json:async()=>({model:'openai/gpt-6.3-astra',choices:[{message:{content:JSON.stringify({finding:'a',limitation:'b',nextTest:'c'})}}],usage:{total_tokens:12}})}};const a=await runAstraWeek(batch,T,{...s,enabled:true,token:'fake',fetchImpl});assert.equal(a.state,'REVIEW_RECEIVED');assert.equal((await runAstraWeek(batch,T,{...s,enabled:true,token:'fake',fetchImpl})).state,'ALREADY_ATTEMPTED');assert.equal(calls,1);assert.equal((await astraWeekStatus(T,s)).state,'REVIEW_RECEIVED');const b=await runAstraWeek(batch,T,{...s,read:async()=>null,write:async()=>{throw Error('storage');},enabled:true,token:'fake',fetchImpl});assert.equal(b.state,'LOCK_UNAVAILABLE');assert.equal(calls,1);});

test('canonical timing TRAIN evidence only, minimum sample enforced',()=>{const m={n:30,net:60,stress:-240};const b=trainingBrief({...batch,canonicalTiming:{cohorts:{'TRAIN/EQUITY/SHORT/COMMON':{DELAY_5:m,DELAY_10:{...m,n:29}},'HOLDOUT/EQUITY/SHORT/COMMON':{DELAY_5:m},'FORWARD/CRYPTO/LONG/SMART_LINKED':{RETEST_5:m}}}});assert.ok(b.rows.some(r=>r.cohort==='TRAIN_EQUITY_SHORT_COMMON'&&r.arm==='DELAY_5'));assert.ok(!b.rows.some(r=>r.cohort.startsWith('HOLDOUT_')||r.cohort.startsWith('FORWARD_')||r.cohort==='TRAIN_EQUITY_SHORT_COMMON'&&r.arm==='DELAY_10'));});

test('daily ASTRA locks concurrent calls, retains previous result, and resets on UTC day boundary',async()=>{
 const s=store();let calls=0;
 const fetchImpl=async()=>{calls++;return {ok:true,json:async()=>({model:'openai/gpt-6.3-astra',choices:[{message:{content:JSON.stringify({finding:'a',limitation:'b',nextTest:'c'})}}],usage:{total_tokens:12}})}};
 const options={...s,enabled:true,token:'fake',fetchImpl,cadence:'daily'};
 const a=await Promise.all([runAstraWeek(batch,T,options),runAstraWeek(batch,T,options)]);
 assert.equal(calls,1);assert.ok(a.some(x=>x.state==='REVIEW_RECEIVED'));assert.equal((await astraDailyStatus(T,s)).state,'REVIEW_RECEIVED');
 assert.equal((await runAstraWeek({...batch,slot:T+M},T+M,options)).state,'ALREADY_ATTEMPTED');
 const next=dayStart(T)+DAY;const previous=await astraDailyStatus(next,s);assert.equal(previous.state,'SCHEDULED');assert.equal(previous.lastReview.state,'REVIEW_RECEIVED');
 const fresh={slot:next,canonicalTiming:{cohorts:{'TRAIN/EQUITY/SHORT/COMMON':{DELAY_5:{n:30,net:60,stress:-240}}}}};
 assert.equal((await runAstraWeek(fresh,next,options)).state,'REVIEW_RECEIVED');assert.equal(calls,2);
});
test('daily ASTRA fails closed on stale evidence, disabled mode, missing training and storage failure',async()=>{
 let calls=0;const s=store();const opts={...s,enabled:true,token:'fake',cadence:'daily',fetchImpl:async()=>{calls++;throw Error('unexpected');}};
 assert.equal((await runAstraWeek(batch,T,{...opts,enabled:false})).requests,0);
 assert.equal((await runAstraWeek(batch,T+6*M,opts)).requests,0);
 assert.equal((await runAstraWeek({slot:T},T,opts)).requests,0);
 assert.equal((await runAstraWeek(batch,T,{...opts,write:async()=>{throw Error('storage');}})).state,'LOCK_UNAVAILABLE');
 assert.equal(calls,0);
});
test('hourly local ASTRA diagnostic rejects missing and stale ledger, with zero paid calls',()=>{
 assert.equal(hourlyAstraDiagnostics(null,T).state,'STALE_OR_MISSING');
 assert.equal(hourlyAstraDiagnostics(batch,T).state,'LEDGER_UNAVAILABLE');
 assert.equal(hourlyAstraDiagnostics(batch,T+6*M).requests,0);
});

test('hourly local ASTRA reconciles original ledger, counts only trailing hour and never spends',()=>{
 const history=[{id:'a',symbol:'BTCUSDT',direction:'LONG',entryAt:T-120*M,exitAt:T-61*M,netBeforeFunding:1,notional:100,costBps:10,reason:'TARGET'},{id:'b',symbol:'BTCUSDT',direction:'SHORT',entryAt:T-10*M,exitAt:T-M,netBeforeFunding:-2,notional:100,costBps:10,reason:'TIME'}];
 const p={pilot:'weex-unified-paper-347-v1',state:'MODEL_RUNNING',initial:250,balance:249,startAt:T-180*M,slot:T,notTrade:true,ordersSent:0,history};
 const h=hourlyAstraDiagnostics({slot:T,unifiedPilot:p},T);
 assert.equal(h.state,'OBSERVED');assert.equal(h.n,1);assert.equal(h.netBeforeFunding,-2);assert.equal(h.byDirection.SHORT.n,1);assert.equal(h.byReason.TIME.n,1);assert.equal(h.modeledCost,.1);assert.equal(h.requests,0);assert.equal(h.fundingVerified,false);assert.equal(h.automaticPromotion,false);
 assert.equal(hourlyAstraDiagnostics({slot:T,unifiedPilot:{...p,balance:248}},T).state,'LEDGER_UNAVAILABLE');
});
