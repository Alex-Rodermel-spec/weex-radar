import test from 'node:test';
import assert from 'node:assert/strict';
import {instrumentRanking394,forecastRanking394,paperRanking394,wilsonSort394,HORIZONS394} from '../lib/instrument-ranking-394.mjs';
import {MEMORY_SYMBOLS} from '../memory-universe.mjs';
const M=60000,D=1440*M,T=1800000000000,S=T-2*M;
const id=n=>n.toString(16).padStart(32,'0');
function f(n,symbol='BTCUSDT',direction='LONG',move=40,sentAt=T-3*D+(n%3)*D){
 return {id:id(n),symbol,direction,sentAt,windows:Object.fromEntries(HORIZONS394.map(h=>[h,{status:'OBSERVED',moveBps:move}]))};
}
function p(history=[]){return {pilot:'weex-unified-paper-347-v1',state:'MODEL_RUNNING',initial:250,balance:250+history.reduce((a,t)=>a+t.netBeforeFunding,0),slot:S,startAt:T-4*D,notTrade:true,ordersSent:0,missingCycles:0,history};}
function trade(n,symbol='BTCUSDT',direction='LONG',net=1,notional=1000,entryPrice=100,exitPrice=101){
 return {id:id(n),symbol,direction,entryPrice,exitPrice,entryAt:T-3*D+(n%3)*D,exitAt:T-3*D+(n%3)*D+M,netBeforeFunding:net,stressBeforeFunding:net-notional/1000,notional,costBps:20};
}
test('forecast preserves 30 instruments, 60 separate sides, exact maturity, and unavailable long horizons',()=>{
 const rows=[...Array.from({length:20},(_,i)=>f(i+1)),f(21,'BTCUSDT','SHORT',-20),f(22,'BTCUSDT','LONG',30,T-2*M),f(23,'JPYUSDT')];
 const v=forecastRanking394(rows,T);assert.equal(Object.keys(v.markets).length,30);assert.equal(v.markets.JPYUSDT,undefined);
 assert.deepEqual(v.unmeasuredHorizons,[60,120,240]);
 const l=v.markets.BTCUSDT.LONG[15],s=v.markets.BTCUSDT.SHORT[15];
 assert.equal(l.observed,20);assert.equal(l.pending,1);assert.equal(l.favorablePct,100);assert.equal(l.sample,'DESCRIPTIVE_SAMPLE');
 assert.equal(s.favorablePct,0);assert.equal(s.sample,'INSUFFICIENT_SAMPLE');assert.equal(s.sortScore,null);
 assert.equal(v.markets.ETHUSDT.LONG[15].sample,'NO_OBSERVATIONS');assert.equal(v.retired,1);
});
test('mature pending or missing windows count as missing and prevent ranking; no fabricated outcomes',()=>{
 const rows=Array.from({length:30},(_,i)=>f(i+1));
 for(const r of rows.slice(20))r.windows[15]={status:'PENDING'};
 const z=forecastRanking394(rows,T).markets.BTCUSDT.LONG[15];assert.equal(z.observed,20);assert.equal(z.missing,10);assert.equal(z.coveragePct,66.67);assert.equal(z.sortScore,null);
});
test('duplicate notices never inflate statistics; conflicting duplicates are excluded',()=>{
 const a=f(1),b=f(2),c={...b,windows:{...b.windows,15:{status:'OBSERVED',moveBps:-100}}};
 const v=forecastRanking394([a,structuredClone(a),b,c],T);
 assert.equal(v.records,1);assert.equal(v.conflictingIds,1);assert.equal(v.markets.BTCUSDT.LONG[15].observed,1);
});
test('paper equal-notional mean distinguishes direction correct, net profitability and account dollars',()=>{
 const a=trade(1,'AMDUSDT','LONG',-2,1000,100,101),b=trade(2,'AMDUSDT','LONG',.3,100,100,102),c=trade(3,'AMDUSDT','SHORT',.2,100,100,99);
 const h=[a,b,c,trade(4,'JPYUSDT')],source=p(h),before=structuredClone(source),v=paperRanking394(source),l=v.markets.AMDUSDT.LONG,s=v.markets.AMDUSDT.SHORT;
 assert.equal(l.n,2);assert.equal(l.favorablePct,100);assert.equal(l.winPct,50);assert.equal(l.netUSD,-1.7);assert.equal(l.meanNetBps,5);assert.equal(l.meanStressBps,-5);assert.equal(l.normalizedProfitFactor,1.5);
 assert.equal(s.n,1);assert.equal(s.favorablePct,100);assert.equal(v.records,4);assert.equal(v.activeTrades,3);assert.equal(v.retired,1);assert.deepEqual(source,before);assert.equal(l.sortScore,null);
 assert.equal(paperRanking394({...source,balance:250}),null);
});
test('paper ranks only adequate complete stress data and multiple observed days',()=>{
 const source=p(Array.from({length:20},(_,i)=>trade(i+1)));const m=paperRanking394(source).markets.BTCUSDT.LONG;assert.equal(m.sample,'DESCRIPTIVE_SAMPLE');assert.equal(m.sortScore,0);
 source.history[0].stressBeforeFunding=null;assert.equal(paperRanking394(source).markets.BTCUSDT.LONG.sortScore,null);
});
test('unavailable independent source stays unavailable, stale checkpoint does not rank; no raw ids',()=>{
 const row=f(1),j={exists:true,forecastRows:[row]},b={slot:S,completedAt:S+1000,unifiedPilot:p([trade(1)])};
 const v=instrumentRanking394({batch:b,journal:j,now:T});assert.equal(v.state,'DESCRIPTIVE_ONLY');assert.equal(v.configured,MEMORY_SYMBOLS.length);assert.equal(v.ordersSent,0);assert.equal(v.automaticPromotion,false);
 assert.equal(JSON.stringify(v).includes(row.id),false);
 const old=instrumentRanking394({batch:{...b,completedAt:T-4*M},journal:j,now:T});assert.equal(old.state,'PARTIAL');assert.equal(old.paper,null);assert.ok(old.forecast);
 assert.equal(instrumentRanking394({now:T}).state,'UNAVAILABLE');
});
test('descriptive score downweights small perfect samples',()=>{assert.ok(wilsonSort394(5,5)<wilsonSort394(90,100));assert.equal(wilsonSort394(1,0),null);});
