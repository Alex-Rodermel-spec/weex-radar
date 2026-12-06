import test from 'node:test';
import assert from 'node:assert/strict';
import {marketClass,marketHoldMinutes,sessionForMarket,evaluateMarketEntry,liquiditySweepDirection,evaluateMarketReversal,planMarketEntry,evaluateMarketOutcome,rankMarketSetups,MARKET_ENTRY_POLICY} from '../lib/mega-market-entry.mjs';
import {qualifyMarketEntries,marketTrialBoundary,stepMarketStudy,marketSetupsDue,publishQualifiedMarketEntries,parseMarketEntryTitle} from '../lib/mega-market-study.mjs';
const MIN=60000,DAY=86400000,now=Date.UTC(2026,11,4,15,0,10);
test('all four classes are separate and US/FX model sessions respect local time',()=>{
 assert.equal(marketClass('BTCUSDT'),'CRYPTO');assert.equal(marketClass('XAUUSDT'),'METALS');
 assert.equal(marketClass('EURUSDT'),'FX');assert.equal(marketClass('NVDAUSDT'),'EQUITY');
 assert.equal(marketClass('CADUSDT'),null);
 assert.equal(marketHoldMinutes('BTCUSDT'),15);assert.equal(marketHoldMinutes('XAUUSDT'),30);assert.equal(marketHoldMinutes('EURUSDT'),60);assert.equal(marketHoldMinutes('NVDAUSDT'),30);
 assert.equal(sessionForMarket('EQUITY',now),true);
 assert.equal(sessionForMarket('EQUITY',Date.UTC(2026,11,5,15)),false);
 assert.equal(sessionForMarket('FX',Date.UTC(2026,11,4,23)),false);
 assert.equal(sessionForMarket('CRYPTO',Date.UTC(2026,11,5,15)),true);
 assert.equal(evaluateMarketEntry('BTCUSDT',[],[],[],now).state,'NO_SETUP');
});
const setup={state:'SETUP',symbol:'BTCUSDT',group:'CRYPTO',method:MARKET_ENTRY_POLICY.classMethods.CRYPTO,
 direction:'LONG',exchange:'WEEX',at:Math.floor(now/MIN)*MIN,reference:100,atr1:.4,atr5:1,structural:99.6,five:[]};
const quote={bid:99.99,ask:100.01,time:now};
test('real WEEX quote, valid levels, spread and cost model required',()=>{
 const p=planMarketEntry(setup,quote,now);assert.equal(p.ok,true);assert.ok(p.stop<100&&p.take>100);
 assert.equal(planMarketEntry(setup,{...quote,time:now-31000},now).ok,false);
 assert.equal(planMarketEntry(setup,{...quote,bid:100.4,ask:100.5},now).reason,'PRICE_MOVED');
 assert.equal(planMarketEntry({...setup,atr5:.01,atr1:.003,structural:99.995},quote,now).reason,'WEEX_COST_RISK');
});
test('both stop and take in a candle are counted conservatively and gaps never fabricate a result',()=>{
 const p=planMarketEntry(setup,quote,now),first=Math.ceil((now+1)/MIN)*MIN;
 const bars=Array.from({length:15},(_,i)=>({time:first+i*MIN,closeTime:first+(i+1)*MIN,open:100,close:100,high:100.1,low:99.9,volume:10}));
 bars[0].high=p.take+.1;bars[0].low=p.stop-.1;
 assert.equal(evaluateMarketOutcome(p,bars,first).status,'AMBIGUOUS_AS_SL');
 assert.ok(evaluateMarketOutcome(p,bars,first).netBps<0);
 assert.equal(evaluateMarketOutcome(p,bars.slice(1),first).status,'MISSING');
});
test('automatic admission needs independent live cohorts, automatically withdraws after degradation',()=>{
 const end=marketTrialBoundary(now),split=end-7*DAY;
 const make=(base,netBps)=>Array.from({length:30},(_,i)=>({group:'CRYPTO',direction:'LONG',symbol:i%2?'BTCUSDT':'ETHUSDT',entryAt:base+Math.floor(i/10)*DAY+i*MIN,netBps,status:'TIMEOUT'}));
 const a=make(split-6*DAY,35),b=make(split+DAY,40);
 assert.equal(qualifyMarketEntries(a,now).CRYPTO_LONG.qualified,false);
 assert.equal(qualifyMarketEntries([...a,...b],now).CRYPTO_LONG.qualified,true);
 assert.equal(qualifyMarketEntries([...a,...b.map(x=>({...x,netBps:-15}))],now).CRYPTO_LONG.qualified,false);
 assert.equal(qualifyMarketEntries([...a,...b.map(x=>({...x,entryAt:now+DAY}))],now).CRYPTO_LONG.qualified,false);
 assert.equal(qualifyMarketEntries([...a,...b.map(x=>({...x,netBps:undefined}))],now).CRYPTO_LONG.qualified,false);
 assert.equal(qualifyMarketEntries([...a,...b],now).FX_LONG.qualified,false);
});
test('live study freezes actual quote and emits no unqualified entry',()=>{
 const r=stepMarketStudy(null,[setup],{BTCUSDT:quote},new Map(),now);
 assert.ok(r.state.pending.length>=1&&r.state.pending.length<=3);assert.equal(r.notices.length,0);
 assert.equal(new Set(r.state.pending.map(p=>p.id)).size,r.state.pending.length);
 const second=stepMarketStudy(r.state,[setup],{BTCUSDT:quote},new Map(),now+1000);
 assert.equal(second.state.pending.length,r.state.pending.length);
});
test('new model notice is separate from historical Radar and fail closed without primary history',async()=>{
 assert.deepEqual(parseMarketEntryTitle('🧠 MEGA BRAIN · ВХОДИ · BTCUSDT 🔴 SHORT · МОДЕЛЬ 1М'),{symbol:'BTCUSDT',direction:'SHORT'});
 const r=await publishQualifiedMarketEntries([planMarketEntry(setup,quote,now)],{env:{VERCEL_ENV:'production',NTFY_TOPIC:'private-test-topic-example'},primaryRows:null,now,publish:async()=>assert.fail()});
 assert.equal(r.sent,0);
});

test('choose the bracket on training only; a different forward winner is not substituted',()=>{
 const end=marketTrialBoundary(now),split=end-7*DAY;
 const make=(base,netBps,variant)=>Array.from({length:30},(_,i)=>({group:'CRYPTO',direction:'LONG',symbol:i%2?'BTCUSDT':'ETHUSDT',entryAt:base+Math.floor(i/10)*DAY+i*MIN,netBps,status:'TIMEOUT',variant}));
 const r=qualifyMarketEntries([...make(split-6*DAY,60,'ATR_12_3'),...make(split-6*DAY,40,'ATR_09_3'),
  ...make(split+DAY,-5,'ATR_12_3'),...make(split+DAY,70,'ATR_09_3')],now).CRYPTO_LONG;
 assert.equal(r.selectedVariant,'ATR_12_3');assert.equal(r.qualified,false);
});

test('WEEX quote size is captured as top-of-book context, not fabricated historical order flow',()=>{
 const p=planMarketEntry(setup,{...quote,bidQty:3,askQty:1},now);
 assert.equal(p.bookSideImbalance,.5);assert.equal(planMarketEntry(setup,quote,now).bookSideImbalance,null);
});
test('qualified independent alert contains live price and directional color, suppresses old same-family entry',async()=>{
 const p={...planMarketEntry(setup,quote,now),id:'a'.repeat(32),first:Math.ceil((now+1)/MIN)*MIN};
 const env={VERCEL_ENV:'production',NTFY_TOPIC:'private-test-topic-example'},sent=[];
 const opts={env,primaryRows:[],now,clock:()=>now,publish:async(topic,n)=>sent.push(n)};
 assert.equal((await publishQualifiedMarketEntries([p],opts)).sent,1);
 assert.match(sent[0].title,/BTCUSDT 🟢 LONG · МОДЕЛЬ 1М/);
 assert.match(sent[0].message,/Горизонт модели: 15 мин/);
 assert.equal((await publishQualifiedMarketEntries([p],{...opts,primaryRows:[{title:sent[0].title,time:Math.floor(now/1000)}]})).suppressed,1);
 assert.equal((await publishQualifiedMarketEntries([p],{...opts,clock:()=>now+90000})).suppressed,1);
});
test('qualified epoch automatically withdraws when the newer live cohort deteriorates',()=>{
 const end=marketTrialBoundary(now),split=end-7*DAY;
 const make=(base,netBps,n=30)=>Array.from({length:n},(_,i)=>({group:'CRYPTO',direction:'LONG',symbol:i%2?'BTCUSDT':'ETHUSDT',entryAt:base+Math.floor(i/10)*DAY+i*MIN,netBps,status:'TIMEOUT',variant:'STRUCTURE'}));
 const a=make(split-6*DAY,35),b=make(split+DAY,40),monitor=make(end+MIN,-20,10);
 assert.equal(qualifyMarketEntries([...a,...b],now).CRYPTO_LONG.qualified,true);
 assert.equal(qualifyMarketEntries([...a,...b,...monitor],now).CRYPTO_LONG.withdrawn,true);
 assert.equal(qualifyMarketEntries([...a,...b,...monitor],now).CRYPTO_LONG.qualified,false);
});

test('cooldown filtering precedes the four-candidate cap without raising quote budget',()=>{
 const candidates=['BTCUSDT','DOGEUSDT','ETHUSDT','SOLUSDT','ZECUSDT'].map(symbol=>({...setup,symbol}));
 const ranked=rankMarketSetups(candidates,now,32);
 assert.equal(ranked.length,5);
 const held=ranked.slice(0,4);
 const p=planMarketEntry(setup,quote,now);
 const pending=held.map((x,i)=>({...p,symbol:x.symbol,id:String(i+1).repeat(32),first:Math.ceil((now+1)/MIN)*MIN}));
 const state={version:'market-entry-forward-v2',pending,history:[]};
 assert.equal(marketSetupsDue(state,rankMarketSetups(candidates,now),now).length,0);
 assert.deepEqual(marketSetupsDue(state,ranked,now).map(x=>x.symbol),[ranked[4].symbol]);
 assert.equal(marketSetupsDue(null,ranked,now).length,4);
});

test('research liquidity sweep requires a single failed break, reclaim, and directional candle',()=>{
 const old=Array.from({length:12},()=>({open:100,close:100,low:99.5,high:100.5}));
 const low={open:99.3,close:99.9,low:99.1,high:100};
 const high={open:100.7,close:100.1,low:100,high:100.9};
 assert.equal(liquiditySweepDirection([...old,low],1),'LONG');
 assert.equal(liquiditySweepDirection([...old,high],1),'SHORT');
 assert.equal(liquiditySweepDirection([...old,{...low,high:100.9}],1),null);
 assert.equal(liquiditySweepDirection([...old,{...low,close:99.4}],1),null);
 assert.equal(liquiditySweepDirection([...old,{...low,low:99.5}],1),null);
 assert.equal(liquiditySweepDirection([...old,low],0),null);
 assert.equal(evaluateMarketReversal('XAUUSDT',[],[],[],now).reason,'RESEARCH_CRYPTO_ONLY');
 assert.equal(evaluateMarketReversal('BTCUSDT',[],[],[],now).state,'NO_SETUP');
});

test('historical WEEX replay uses exact bounded pages and fails closed on wrong dates',async()=>{
 const {historicalPages,candles}=await import('../lib/one-minute-entry-research-route.mjs');
 const end=Date.UTC(2026,11,2,9),pages=historicalPages('1m',201,end);
 assert.equal(pages.length,3);assert.deepEqual(pages.map(p=>p.count),[100,100,1]);
 assert.equal(pages[0].end+60000,pages[1].start);assert.ok(pages.at(-1).end+60000<end);
 const mock=async input=>{const u=new URL(input);assert.ok(u.pathname.endsWith('/historyKlines'));const start=Number(u.searchParams.get('startTime')),count=Number(u.searchParams.get('limit'));assert.ok(count<=100);return new Response(JSON.stringify(Array.from({length:count},(_,i)=>[start+i*60000,1,1,1,1,1])))};
 assert.equal((await candles('BTCUSDT','1m',201,mock,end)).length,201);
 await assert.rejects(()=>candles('BTCUSDT','1m',201,async()=>new Response(JSON.stringify([[end,1,1,1,1,1]])),end),/HISTORICAL_PAGE_INCOMPLETE/);
});
