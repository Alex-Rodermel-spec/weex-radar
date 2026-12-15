import test from 'node:test';
import assert from 'node:assert/strict';
import {profileEvidence,advanceProfileArm,stepMarketProfiles,marketProfilesView,PROFILE_ARMS,PROFILES} from '../lib/market-profiles-367.mjs';
import {trainingBrief} from '../lib/astra-weekly-342.mjs';
const M=60000,t=Date.UTC(2026,11,15,15,0),now=t+2000;
const candle=(t,patch={})=>({t,o:100,h:100.3,l:99.7,c:100,v:100,b:50,...patch});
const candles=(end,n=105)=>Array.from({length:n},(_,i)=>candle(end-(n-i)*M));
const q=(patch={})=>({id:'a',symbol:'BTCUSDT',d:1,first:t+2*M,checkFrom:t,observedAt:now,level:100,stop:99,take1:101.2,target:102.4,cost:30,plan:{rewardBps:210},...patch});
const row=(symbol='BTCUSDT',patch={})=>({symbol,book:{spreadBps:10},closedBars:candles(t),...patch});
const btc=(slot,dir=-1)=>({fifteen:Array.from({length:60},(_,i)=>{const c=200+dir*i;return candle(Math.floor(slot/(15*M))*15*M-(60-i)*15*M,{o:c,h:c+.1,l:c-.1,c});})});
test('four market profiles and distinct spread limits; no Forex exclusion',()=>{
 assert.deepEqual(Object.keys(PROFILES),['CRYPTO','METALS','FX','EQUITY']);
 for(const [sym,limit] of [['BTCUSDT',5],['ETHUSDT',5],['ALGOUSDT',15],['XAUUSDT',6],['AUDUSDT',5],['NVDAUSDT',10]])assert.equal(profileEvidence(q({symbol:sym}),row(sym),btc(t),t).spreadMax,limit);
 const e=profileEvidence(q(),row(),btc(t),t);
 assert.ok(Math.abs(e.atr-.6)<1e-8);assert.ok(Math.abs(e.atrBps-60)<1e-7);
 assert.deepEqual(profileEvidence(q(),row('BTCUSDT',{closedBars:[...candles(t),candle(t,{h:200})]}),btc(t),t),e);
 assert.equal(profileEvidence(q(),row('BTCUSDT',{closedBars:candles(t,104)}),btc(t),t).atr,null);
});
test('BTC context mirrors LONG and SHORT, unknown data is not a rejection proof',()=>{
 const symbol='ALGOUSDT';
 assert.equal(profileEvidence(q({symbol}),row(symbol),btc(t),t).context,'BTC_DIRECTION_CONFLICT');
 assert.equal(profileEvidence(q({symbol,d:-1}),row(symbol),btc(t),t).context,'PASS');
 assert.equal(profileEvidence(q({symbol}),row(symbol),null,t).context,'BTC_CONTEXT_MISSING');
});
test('NY timezone adapts to daylight savings and XAUT has its own session',()=>{
 const s=Date.UTC(2026,6,15,13,45),p=q({symbol:'NVDAUSDT',first:s});
 const r=row('NVDAUSDT',{closedBars:candles(s).map((b,i)=>i>=100?{...b,v:200}:b)});
 assert.equal(profileEvidence(p,r,null,s).context,'PASS');
 assert.equal(profileEvidence({...p,first:s-M},r,null,s).context,'PROFILE_SESSION');
 assert.equal(profileEvidence(q({symbol:'XAUUSDT',first:t+5*60*M}),row('XAUUSDT'),null,t).context,'PROFILE_SESSION');
 assert.equal(profileEvidence(q({symbol:'XAUTUSDT',first:t+5*60*M}),row('XAUTUSDT'),null,t).context,'PASS');
});
test('same candidates, independent per-side counters, skips distinct from missing, no source mutation',()=>{
 const timing={slot:t,pending:[q(),q({id:'b',symbol:'ALGOUSDT',d:-1,stop:101,take1:98.8,target:97.6})]};
 const rows=[row(),row('ALGOUSDT')],before=JSON.stringify({timing,rows});
 let s=stepMarketProfiles(null,timing,rows,t,now);
 assert.equal(s.pending.length,2);assert.equal(s.pending[0].arms.SPREAD.reason,'PROFILE_SPREAD');
 assert.equal(s.pending[1].arms.SESSION_CONTEXT.state,'MISSING');
 assert.equal(JSON.stringify({timing,rows}),before);
 const bars=[candle(t),candle(t+M),candle(t+2*M,{h:104,l:96})];
 const slot=t+3*M;
 s=stepMarketProfiles(s,{slot,pending:[]},[row('BTCUSDT',{closedBars:bars}),row('ALGOUSDT',{closedBars:bars})],slot,slot+2000);
 assert.equal(s.resolved,2);assert.equal(s.cohorts.TRAIN['CRYPTO/LONG'].BASE_30.measured,1);
 assert.equal(s.cohorts.TRAIN['CRYPTO/LONG'].BASE_30.reasons.STOP,1);
 assert.equal(s.cohorts.TRAIN['CRYPTO/LONG'].SPREAD.skipped,1);
 assert.equal(s.cohorts.TRAIN['CRYPTO/SHORT'].SESSION_CONTEXT.missing,1);
 const v=marketProfilesView(s,slot+2000);assert.equal(Object.keys(v.candidates).length,8);
 assert.equal(v.changesPortfolio,false);assert.equal(v.automaticPromotion,false);assert.equal(v.ordersSent,0);
 assert.equal(stepMarketProfiles(s,{slot,pending:[]},[],slot,slot+2000),s);
});
test('model RR and stop buffer checked before hypothetical opening',()=>{
 const p={...q({stop:99.9,take1:100.1,target:100.3}),evidence:{group:'CRYPTO',atr:1}};
 const a={state:'WAIT',scheduled:p.first};advanceProfileArm(p,a,PROFILE_ARMS.BASE_30,candle(p.first));
 assert.equal(a.state,'SKIP');assert.equal(a.reason,'TARGET_BELOW_COST');
 const b={state:'WAIT',scheduled:p.first};advanceProfileArm({...p,stop:96,target:104},b,PROFILE_ARMS.BASE_30,candle(p.first));
 assert.equal(b.reason,'LEVERAGE_STOP_BUFFER');
});
test('Maker proxy requires a closed retest then a strictly through price, not mere touch',()=>{
 const p={...q(),evidence:{group:'CRYPTO',atr:.6}},spec=PROFILE_ARMS.MAKER_RETEST,a={state:'WAIT',scheduled:null,orderAt:null};
 advanceProfileArm(p,a,spec,candle(p.first,{o:100.2,h:100.5,l:100,c:100.2}));
 assert.equal(a.orderAt,p.first+M);assert.equal(a.state,'WAIT');
 advanceProfileArm(p,a,spec,candle(p.first+M,{o:100.2,h:100.6,l:100,c:100.2}));
 assert.equal(a.state,'WAIT');
 advanceProfileArm(p,a,spec,candle(p.first+2*M,{o:100.2,h:103,l:99.8,c:100.3}));
 assert.equal(a.state,'OPEN');assert.equal(a.entry,100);assert.equal(a.cost,30);
 advanceProfileArm(p,a,spec,candle(p.first+3*M,{o:100.3,h:103,l:99.8,c:102}));
 assert.equal(a.reason,'TARGET');
 const b={state:'WAIT',scheduled:null,orderAt:p.first+M};
 advanceProfileArm(p,b,spec,candle(p.first+M,{o:99.9,h:100.3,l:99.5,c:100}));
 assert.equal(b.reason,'LIMIT_MARKETABLE_OR_GAP');
});
test('time-decay uses only closed MFE then next open; original stop has priority',()=>{
 const p={...q(),evidence:{group:'CRYPTO',atr:1}},a={state:'WAIT',scheduled:p.first};
 for(let i=0;i<30;i++)advanceProfileArm(p,a,PROFILE_ARMS.TIME_DECAY_60,candle(p.first+i*M));
 assert.equal(a.state,'OPEN');assert.equal(a.decayNext,true);
 advanceProfileArm(p,a,PROFILE_ARMS.TIME_DECAY_60,candle(p.first+30*M,{o:100.1,h:100.3,l:99.7,c:100}));
 assert.equal(a.reason,'TIME_DECAY_NEXT_OPEN');assert.equal(a.exitAt,p.first+30*M);
});
test('ASTRA gets TRAIN only, bounded bytes and no need for another paid review',()=>{
 const metric={measured:20,expected:30,net:20,stress:-180,pairedNet:5};
 const b={slot:t,marketProfiles:{cohorts:{TRAIN:{'CRYPTO/LONG':{BASE_30:metric,PROFILE_ALL:metric}},HOLDOUT:{'CRYPTO/LONG':{BASE_30:{...metric,net:12345678}}}}}};
 const x=trainingBrief(b);assert.equal(x.marketProfileTrain.length,2);assert.equal(x.marketProfileTrain[0].expected,30);
 assert.ok(!JSON.stringify(x).includes('12345678'));assert.ok(Buffer.byteLength(JSON.stringify(x))<=6000);
});
