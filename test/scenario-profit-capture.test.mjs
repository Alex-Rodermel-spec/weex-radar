import test from 'node:test';
import assert from 'node:assert/strict';
import {replayProfitExit,createProfitCapture,recordProfitCapture,profitCaptureView} from '../lib/scenario-profit-capture.mjs';
import {evaluateExitPath} from '../lib/scenario-timing-exit.mjs';
const M=60000,first=1800000000000;
const plan={id:'ETHUSDT/1/'+first,key:'CRYPTO/LONG',first,d:1,stop:99,target:102,cost:26};
const candles=()=>Array.from({length:30},(_,i)=>({t:first+i*M,...([{o:100,h:100.55,l:99.9,c:100.5},{o:100.5,h:100.55,l:100.4,c:100.43},{o:100.43,h:100.45,l:100.32,c:100.34},{o:100.34,h:100.35,l:100.2,c:100.25}][i]??{o:99.9,h:100,l:99.8,c:99.9})}));
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
test('same entry: lock and trailing only activate after closed profitable bar, reversal next open',()=>{
 const b=candles(),original=replayProfitExit(plan,b,'ORIGINAL'),lock=replayProfitExit(plan,b,'PROFIT_LOCK'),trailing=replayProfitExit(plan,b,'TRAILING'),smart=replayProfitExit(plan,b,'SMART_EXIT');
 near(original.netBps,-36);near(lock.netBps,5);near(trailing.netBps,12);near(smart.netBps,8);
 assert.equal(lock.exitAt,first+4*M);assert.equal(trailing.exitAt,first+3*M);assert.equal(smart.exitAt,first+3*M);
 near(original.peakCloseNetBps,24);assert.equal(original.peakAt,first+M);
 assert.equal(lock.reason,'PROTECTED_STOP');assert.equal(smart.reason,'REVERSAL_NEXT_OPEN');
});
test('short protection mirrors long and preserves gap risk',()=>{
 const p={...plan,d:-1,stop:101,target:98},b=candles().map(x=>({...x,o:200-x.o,h:200-x.l,l:200-x.h,c:200-x.c}));
 near(replayProfitExit(p,b,'PROFIT_LOCK').netBps,5);
 const g=candles();g[1]={t:first+M,o:99.9,h:100,l:99.8,c:99.9};
 const v=replayProfitExit(plan,g,'PROFIT_LOCK');near(v.netBps,-36);assert.equal(v.reason,'STOP_GAP');
});
test('ambiguous original candle uses stop before target, malformed path rejected',()=>{
 const b=candles();b[0]={t:first,o:100,h:103,l:98,c:100.5};
 const v=replayProfitExit(plan,b,'PROFIT_LOCK');assert.equal(v.reason,'STOP');assert.equal(v.peakCloseNetBps,null);
 assert.equal(replayProfitExit(plan,b.slice(0,29),'ORIGINAL'),null);
});
test('matched accounting verifies baseline and separates canceled, missing, unknown, mismatched',()=>{
 const s=createProfitCapture(first-M),b=candles(),base=evaluateExitPath(plan,b);
 recordProfitCapture(s,plan,b,{BASE:base});
 recordProfitCapture(s,plan,b,{BASE:{skipped:true}});
 recordProfitCapture(s,plan,b,{BASE:null});
 recordProfitCapture(s,plan,null,null);
 recordProfitCapture(s,plan,b,{BASE:{...base,netBps:base.netBps+1}});
 const v=profitCaptureView(s,2);
 assert.equal(v.expected,5);assert.equal(v.skipped,1);assert.equal(v.unknown,1);assert.equal(v.missing,1);assert.equal(v.mismatch,1);assert.equal(v.pending,2);assert.equal(v.ordersSent,0);
 const a=Object.fromEntries(v.cohorts[0].arms.map(x=>[x.arm,x]));
 assert.equal(a.ORIGINAL.positiveToLoss,1);near(a.ORIGINAL.meanGivebackBps,60);near(a.PROFIT_LOCK.meanLiftBps,41);near(a.PROFIT_LOCK.meanStressBps,-5);assert.equal(a.PROFIT_LOCK.n,1);
});

test('target extension captures continued SHORT only after closed candle, without changing original target',async()=>{
 const {replayTargetExtension,replayProfitExit}=await import('../lib/scenario-profit-capture.mjs');
 const m=60000,first=1800000000000,p={d:-1,first,stop:102,target:99,cost:26};
 const bars=Array.from({length:30},(_,i)=>{const o=i===0?100:98.8-(i-1)*.025,c=98.8-i*.025;return {t:first+i*m,o,h:Math.max(o,c)+.01,l:Math.min(o,c)-.01,c};});
 const base=replayProfitExit(p,bars,'ORIGINAL'),ext=replayTargetExtension(p,bars);
 assert.equal(base.exit,99);assert.equal(ext.extended,true);assert.ok(ext.netBps>base.netBps);assert.ok(ext.exitAt>base.exitAt);
});
test('target rejection cannot claim old target retrospectively; next open may be worse',async()=>{
 const {replayTargetExtension}=await import('../lib/scenario-profit-capture.mjs');
 const m=60000,first=1800000000000,p={d:-1,first,stop:102,target:99,cost:26};
 const bars=Array.from({length:30},(_,i)=>({t:first+i*m,o:100.2,h:100.3,l:100.1,c:100.2}));bars[0]={t:first,o:100,h:100.1,l:98.9,c:99.5};
 const ext=replayTargetExtension(p,bars);assert.equal(ext.exit,100.2);assert.equal(ext.exitAt,first+m);assert.equal(ext.extended,false);assert.ok(ext.netBps<0);
});
test('new extension study does not change original metrics or backfill invalid data',async()=>{
 const {createExtensionStudy,recordExtensionStudy,extensionStudyView,replayTargetExtension}=await import('../lib/scenario-profit-capture.mjs');
 const s=createExtensionStudy(1800000000000);recordExtensionStudy(s,{},[],null);
 assert.equal(s.expected,1);assert.equal(s.missing,1);assert.equal(Object.keys(s.cohorts).length,0);
 assert.equal(replayTargetExtension({d:1},[]),null);assert.equal(extensionStudyView(s).automaticPromotion,false);
});
