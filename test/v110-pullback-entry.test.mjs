import test from 'node:test';
import assert from 'node:assert/strict';
import {parseEarlyNotification,summarizeEarlyStudy} from '../lib/early-study.mjs';
import {mergeEarlyArchive} from '../lib/early-journal.mjs';
import {capturePullbackStudy,summarizePullbackEntry} from '../lib/v110-pullback-entry.mjs';
const MIN=60000,T=Date.UTC(2026,11,2,9,10,30),START=Math.ceil(T/MIN)*MIN,NOW=START+40*MIN;
function alert(side='SHORT'){
 return parseEarlyNotification({event:'message',time:T/1000,title:'🔮 ПРОГНОЗ · HYPEUSDT '+(side==='SHORT'?'🟥 ⬇️ SHORT':'🟩 ⬆️ LONG')+' · 🔵 ОБЫЧНЫЙ',
 message:'WEEX · 📍 Сейчас: 100 USDT\n❌ Отмена сценария: '+(side==='SHORT'?'выше 100.5':'ниже 99.5')});
}
function bars(side='SHORT'){
 const s=side==='SHORT'?-1:1;
 return Array.from({length:30},(_,i)=>{
 const signed=i<5?-(i+1)*4:i<9?-20+(i-4)*5:(i-8)*6;
 const close=100*(1+s*signed/10000);
 return {time:START+i*MIN,closeTime:START+(i+1)*MIN,open:close,high:close+.01,low:close-.01,close};
 });
}
test('real modern PRE_BREAK title is parsed with original cancellation level',()=>{
 for(const s of ['LONG','SHORT']){const a=alert(s);assert.equal(a.watchType,'PRE_BREAK');assert.equal(a.direction,s);assert.equal(a.invalidationPrice,s==='SHORT'?100.5:99.5);}
 assert.equal(parseEarlyNotification({event:'message',time:T/1000,title:'🔮 ПРОГНОЗ · HYPEUSDT 🟥 ⬇️ SHORT',message:'WEEX · 📍 Сейчас: 100 USDT'}),null);
});
test('pullback recovery selects first causal confirmation symmetrically and does not look ahead',()=>{
 for(const s of ['LONG','SHORT']){
 const a=alert(s),b=bars(s),x=capturePullbackStudy(a,b,NOW);
 assert.equal(x.condition,'TRIGGERED');assert.equal(x.conditional.minute,7);
 assert.deepEqual(x.fixed.map(r=>r.minute),[0,5,9,10,15]);
 const modified=b.map((r,i)=>i>=7?{...r,close:100}:r);
 assert.equal(capturePullbackStudy(a,modified,NOW).conditional.minute,7);
 assert.equal(capturePullbackStudy(a,b.slice(0,29),NOW),null);
 assert.equal(capturePullbackStudy(a,b,START+29*MIN),null);
 const invalid=b.map((r,i)=>i===1?{...r,close:s==='SHORT'?101:99}:r);
 assert.equal(capturePullbackStudy(a,invalid,NOW).condition,'INVALIDATED');
 }
});
test('new closed-candle study survives merge; old rows remain unknown',()=>{
 const a=alert(),b=bars(),study=summarizeEarlyStudy([a],new Map([[a.symbol,b]]),[],NOW);
 const old={...study.rows[0]};delete old.pullbackStudy;
 const rows=mergeEarlyArchive([old],study.rows,NOW).rows;
 assert.equal(rows[0].pullbackStudy.conditional.minute,7);
 const sum=summarizePullbackEntry(rows,[],NOW);
 assert.equal(sum.observed,1);assert.equal(sum.unknown,0);
 assert.equal(sum.SHORT.conditional.n,1);
 assert.equal(summarizePullbackEntry([old],[],NOW).unknown,1);
});
test('legacy fixed-deadline calculation uses new reference denominator',()=>{
 const row={symbol:'HYPEUSDT',direction:'SHORT',sentAt:T,windows:Object.fromEntries([5,10,15,20,30].map(h=>[h,{status:'OBSERVED',moveBps:h===30?100:-20}]))};
 const sum=summarizePullbackEntry([], [row], NOW);
 assert.equal(sum.legacyForecast.all.byEntry[10].meanBps,119.76);
 assert.equal(sum.legacyForecast.all.byEntry[0].meanBps,100);
});
