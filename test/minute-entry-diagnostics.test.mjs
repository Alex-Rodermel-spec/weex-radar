import test from 'node:test';
import assert from 'node:assert/strict';
import {stepEntryDiagnostics,entryDiagnosticsSummary,longContext,nextLongContextSymbol} from '../lib/minute-entry-diagnostics.mjs';
const M=60000,T=1800000000000;
const candle=(t,o=100,c=100)=>({t,o,c,h:Math.max(o,c)+.1,l:Math.min(o,c)-.1,v:10,b:5});
const row=(at,touch=T,bars=[candle(at-M)])=>({symbol:'BTCUSDT',at:at+1000,live:{time:at},closedBars:bars,fib:{60:{id:'impulse',state:'TOUCHED',slot:at,touchAt:touch,d:1,origin:90}}});
test('fresh touch freezes future entry and cannot be duplicated by next minute',()=>{
 const s=stepEntryDiagnostics(null,[row(T)],[],T,T+2000,{});
 const p=s.symbols.BTCUSDT.pending;
 assert.equal(p.first,T+2*M);assert.equal(p.arms.TOUCH.entryAt,p.first);
 assert.equal(p.arms.B,undefined);
 const next=stepEntryDiagnostics(s,[row(T+M)],[],T+M,T+M+2000,{});
 assert.equal(next.symbols.BTCUSDT.anchors,1);
 assert.equal(next.symbols.BTCUSDT.pending.first,p.first);
});
test('mature outcome uses complete path, counts missed move, does not recreate old touch',()=>{
 const s=stepEntryDiagnostics(null,[row(T)],[],T,T+2000,{});
 const p=s.symbols.BTCUSDT.pending;
 const bars=Array.from({length:60},(_,i)=>candle(p.first+i*M,100,101));
 const next=stepEntryDiagnostics(s,[row(p.end,T,bars)],[],p.end,p.end+2000,{});
 const d=entryDiagnosticsSummary(next);
 assert.equal(d.completed,1);assert.equal(d.missed,1);assert.equal(d.models.B.entered,0);
 assert.ok(Math.abs(d.models.TOUCH.meanNetBps-74)<1e-8);
 assert.equal(d.pending,0);
});
test('missing data is not a loss or entry; context expires without new native candles',()=>{
 const s=stepEntryDiagnostics(null,[row(T)],[],T,T+2000,{});
 const p=s.symbols.BTCUSDT.pending;
 const next=stepEntryDiagnostics(s,[],[],p.end+30*M,p.end+30*M+2000,{});
 assert.equal(entryDiagnosticsSummary(next).missing,1);
 assert.equal(entryDiagnosticsSummary(next).models.TOUCH.entered,0);
 assert.deepEqual(longContext({BTCUSDT:{day:{asOf:T-1440*M,direction:1},week:{asOf:T,direction:-1}}},'BTCUSDT',T),{day:null,week:-1});
 assert.equal(nextLongContextSymbol({},[row(T)],T),'BTCUSDT');
});

test('independent audit detects large moves without a zone, without inventing entries',()=>{
 let s=null;const first=T+2*M,end=first+15*M;
 const all=Array.from({length:18},(_,i)=>candle(T+i*M,100,i>=16?101:100));
 for(let slot=T;slot<=end;slot+=M){
  const r={symbol:'BTCUSDT',at:slot+1000,live:{time:slot},closedBars:slot===T?[candle(T-M)]:all.filter(b=>b.t<slot),fib:{}};
  s=stepEntryDiagnostics(s,[r],[],slot,slot+2000,{});
 }
 const d=entryDiagnosticsSummary(s);
 assert.equal(d.anchors,0);assert.equal(d.moveAudit.windows,1);
 assert.equal(d.moveAudit.largeMoves,1);assert.equal(d.moveAudit.withoutMatchingObservation,1);
 assert.equal(d.moveAudit.causes.NO_FRESH_FIB_TOUCH,15);
});

test('valid slow context is reused and failed context has bounded retries',()=>{
 const cache={BTCUSDT:{checkedAt:T,day:{asOf:T,direction:1},week:{asOf:T,direction:1}}};
 assert.equal(nextLongContextSymbol(cache,[row(T)],T+60*M),null);
 assert.equal(nextLongContextSymbol({BTCUSDT:{checkedAt:T,day:null,week:null}},[row(T)],T+59*M),null);
 assert.equal(nextLongContextSymbol({BTCUSDT:{checkedAt:T,day:null,week:null}},[row(T)],T+60*M),'BTCUSDT');
});
