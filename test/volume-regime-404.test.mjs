import test from 'node:test';
import assert from 'node:assert/strict';
import {expectedDay404,profileDay404,previousDays404,dayRegime404,stateSetup,outsideValueMid404,begin404,observe404,freeze404,settle404,compare404,view404,train404} from '../lib/volume-regime-404.mjs';
import {stepCanonicalTiming} from '../lib/canonical-timing.mjs';
const M=60000,DAY=1440*M,T=1800057600000 - 1800057600000%DAY,Q=15*M;
const bars=Array.from({length:96},(_,i)=>({t:T+i*Q,o:100,h:102,l:99,c:101,v:i===0?100:10,b:5}));
test('404 complete closed day, real volume proxy only, no current day or gaps',()=>{
 const p=profileDay404('BTCUSDT',T,bars,T+DAY);
 assert.equal(p.bars,96);assert.equal(p.kind,'NATIVE_15M_TYPICAL_PRICE_PROXY');assert.ok(p.pdl<=p.val&&p.val<=p.vpoc&&p.vpoc<=p.vah&&p.vah<=p.pdh);
 assert.equal(profileDay404('BTCUSDT',T,bars,T+DAY-M),null);
 assert.equal(profileDay404('BTCUSDT',T,bars.slice(1),T+DAY),null);
 assert.equal(profileDay404('BTCUSDT',T,[...bars,bars[0]],T+DAY),null);
 assert.equal(profileDay404('BTCUSDT',T,bars.map(b=>({...b,v:0})),T+DAY),null);
 assert.equal(outsideValueMid404(null,100),null);
 assert.equal(outsideValueMid404(p,(p.val+p.vah)/2),false);
});
test('404 model calendars and unknown two-day regime',()=>{
 const saturday=Date.UTC(2026,11,19);
 assert.equal(expectedDay404('BTCUSDT',saturday).length,96);
 assert.equal(expectedDay404('NVDAUSDT',saturday).length,0);
 assert.equal(previousDays404('NVDAUSDT',saturday+DAY)[0],saturday-DAY);
 const older={open:90,close:92,range:4,vpoc:91,val:90,vah:92},p={open:94,close:100,range:7,vpoc:99,val:98,vah:100};
 assert.equal(dayRegime404(p,older),'TREND_UP');
 assert.equal(dayRegime404(p,null),'UNKNOWN');
 assert.equal(dayRegime404({...p,vpoc:89},older),'MIXED');
});
const q={id:'a',symbol:'BTCUSDT',d:1,first:T+M,level:100,stop:99,target:103,cost:30};
const raw={DELAY_0:{status:'MEASURED',entry:100,entryAt:T+M,netRR:2,netBps:20,stressBps:10}};
const m={phase:'TRAIN',profile:{pdh:105,pdl:95,val:97,vah:102,vpoc:99},older:null,dayRegime:'TREND_UP',intraday:'TREND_UP',setup:{state:'BREAK_IN',d:1}};
const closed=Array.from({length:30},(_,i)=>({t:T+M+i*M,o:100,h:103,l:99.5,c:102.5}));
test('404 uses same control, nearest viable profile target, no wider stop',()=>{
 const a=compare404(q,m,raw,closed);
 assert.equal(a.RR1_CONTROL.netBps,20);
 assert.equal(a.CONFIRMED_SETUP.netBps,20);
 assert.equal(a.PROFILE_TP.reason,'TARGET');
 assert.equal(a.PROFILE_TP.exit,102);
 assert.equal(compare404(q,{...m,profile:{...m.profile,vah:100.1}},raw,closed).PROFILE_TP.skipped,true);
 assert.equal(compare404(q,{...m,profile:null,dayRegime:'UNKNOWN'},raw,closed).REGIME_ALIGNED,null);
 assert.equal(compare404(q,{...m,setup:{state:'UNKNOWN',d:0}},raw,closed).CONFIRMED_SETUP,null);
 assert.equal(compare404(q,{...m,intraday:'TREND_DOWN'},raw,closed).REGIME_ALIGNED.skipped,true);
});
test('404 settles frozen context with separate missing and skipped, no active state changes',()=>{
 const s=begin404(null,T);s.markets.BTCUSDT={observedSlot:T,profiles:{[T-DAY]:m.profile},dates:[T-DAY],dayRegime:m.dayRegime,intraday:m.intraday,setup:m.setup};
 freeze404(s,q,T);s.markets.BTCUSDT.dayRegime='TREND_DOWN';
 settle404(s,q,raw,closed);assert.deepEqual(s.cells['TRAIN/BTCUSDT/LONG'].CONFIRMED_SETUP,[1,1,0,0,20,10,1]);
 assert.equal(view404(s).automaticPromotion,false);
 const a=stepCanonicalTiming(null,null,[],T,T+1),b=stepCanonicalTiming(null,null,[],T,T+1,null,{enable404:true});delete b.audit404;assert.deepEqual(a,b);
});
test('404 first cycle derives prior-day profile without new requests; stale/missing never passed',()=>{
 const s=begin404(null,T+DAY),rows=new Map([['BTCUSDT',{fifteen:bars,closedBars:[]}]]);
 observe404(s,rows,T+DAY);assert.equal(view404(s).marketProfilesAvailable,1);
 assert.equal(view404(s).markets.BTCUSDT.dayRegime,'UNKNOWN');
 observe404(s,new Map(),T+DAY+M);assert.equal(view404(s).marketProfilesAvailable,0);
});
test('404 TRAIN summary ignores holdout; phase crossing excluded',()=>{
 const s=begin404(null,T);s.slot=T;s.cells={'TRAIN/BTCUSDT/LONG':{RR1_CONTROL:[10,5,5,0,15,5,3]},'HOLDOUT/BTCUSDT/LONG':{RR1_CONTROL:[100,100,0,0,10000,10000,100]}};
 assert.deepEqual(train404(s,T).rows,[['LONG/RR1_CONTROL',10,5,5,0,15,5,3]]);
 freeze404(s,{...q,first:T+7*DAY-M},T);assert.equal(s.boundary,1);
});

test('404 setup requires completed pullback/acceptance/retest + genuine volume confirmation',()=>{
 const F=5*M,slot=T+3*60*M;
 const a=Array.from({length:22},(_,i)=>({t:slot-(22-i)*F,o:100,h:100.6,l:99.5,c:100.2,v:10+i%3,b:6}));
 a[21]={...a[21],o:100.2,h:102,l:100.1,c:101.8,v:50,b:35};
 const profile={pdh:100.5,pdl:95,vah:100,val:97};
 assert.equal(stateSetup(profile,'TREND_UP','TREND_UP',a,slot).state,'BREAK_IN');
 assert.equal(stateSetup(profile,'TREND_UP','TREND_DOWN',a,slot).state,'NONE');
 assert.equal(stateSetup(profile,'TREND_UP','TREND_UP',a.map(b=>({...b,b:undefined})),slot).state,'UNKNOWN');
 const b=a.map(x=>({...x}));for(let i=17;i<=19;i++)Object.assign(b[i],{o:100.8,h:101.3,l:100.6,c:101});
 Object.assign(b[20],{o:101,h:101.1,l:100.4,c:100.8});
 assert.equal(stateSetup(profile,'BALANCE','RANGE',b,slot).state,'BALANCE_ACCEPTANCE_BREAKOUT');
 assert.equal(stateSetup(profile,'BALANCE','RANGE',b.map((x,i)=>i===20?{...x,l:101,c:101.1}:x),slot).state,'NONE');
});
