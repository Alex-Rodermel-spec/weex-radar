import test from 'node:test';import assert from 'node:assert/strict';
import {createUnifiedPaper,stepUnifiedPaper,unifiedPaperReview} from '../lib/mega-unified-paper.mjs';
const M=60000,t=1800000000000,now=t+2000;
const p={id:'a',symbol:'BTCUSDT',key:'CRYPTO/LONG',source:'COMMON',d:1,first:t+2*M,checkFrom:t,observedAt:now,level:100,stop:98,take1:102,target:104,cost:30,plan:{netRR:1.6}};
const arm={'CRYPTO/LONG/COMMON':'DELAY_0'};
const bars=Array.from({length:32},(_,i)=>({t:t+i*M,o:100.1,h:101,l:99.9,c:100.5}));
const rows=slot=>[{symbol:'BTCUSDT',closedBars:bars.filter(b=>b.t<slot)}];
test('single capital model scheduled fill, no retroactive or duplicate position',()=>{
 let s=createUnifiedPaper(t,arm);assert.equal(s.balance,250);
 s=stepUnifiedPaper(s,[p,p],rows(t),t,now);assert.equal(s.pending.length,1);assert.equal(s.positions.length,0);
 s=stepUnifiedPaper(s,[],rows(t+M),t+M,t+M+1000);assert.equal(s.positions.length,0);
 s=stepUnifiedPaper(s,[],rows(t+2*M),t+2*M,t+2*M+1000);assert.equal(s.positions.length,0);
 s=stepUnifiedPaper(s,[],rows(t+3*M),t+3*M,t+3*M+1000);assert.equal(s.positions.length,1);assert.equal(s.positions[0].entryPrice,100.1);assert.ok(s.positions[0].plannedRisk<=1.25+1e-8);
 s=stepUnifiedPaper(s,[],rows(t+32*M),t+32*M,t+32*M+1000);assert.equal(s.history.length,1);assert.equal(s.positions.length,0);assert.equal(s.history[0].funding,'UNKNOWN');assert.equal(s.ordersSent,0);assert.equal(s.balance,250+s.history[0].netBeforeFunding);
});
test('missed scheduled fill and unavailable frozen policy never fabricate a trade',()=>{
 let s=stepUnifiedPaper(createUnifiedPaper(t,arm),[p,{...p,id:'b',key:'EQUITY/LONG'}],rows(t),t,now);
 assert.equal(s.reasons.NO_FROZEN_ARM,1);
 s=stepUnifiedPaper(s,[],rows(t+4*M),t+4*M,t+4*M+1000);assert.equal(s.positions.length,0);assert.equal(s.reasons.MISSED_ENTRY_SLOT,1);
});
test('stop first even if target touched, and gaps not hidden',()=>{
 let s=stepUnifiedPaper(createUnifiedPaper(t,arm),[p],[],t,now);
 const a=structuredClone(bars);a[2].l=97;a[2].h=105;
 s=stepUnifiedPaper(s,[],[{symbol:'BTCUSDT',closedBars:a.slice(0,3)}],t+3*M,t+3*M+1000);
 assert.equal(s.history[0].reason,'STOP');assert.equal(s.history[0].exitPrice,98);assert.ok(s.balance<250);
});
test('launch review cannot activate or reuse legacy balance',()=>{
 assert.equal(createUnifiedPaper(t,{}),null);const r=unifiedPaperReview(null,{state:'RUNNING',balance:230});assert.equal(r.state,'NOT_STARTED');assert.equal(r.initialReference,250);assert.ok(r.reasons.includes('LEGACY_EXPERIMENT_RUNNING'));assert.equal(r.automaticPromotion,false);
});


test('pilot restored at existing drawdown threshold latches halt before any new fill and preserves capital',()=>{
 let s={...createUnifiedPaper(t,arm),pilot:'weex-unified-paper-347-v1',balance:225,equity:225,peak:250,maxDrawdown:25};
 s=stepUnifiedPaper(s,[p],rows(t),t,now);
 assert.equal(s.halt,'TOTAL_DRAWDOWN');assert.equal(s.pending.length,0);assert.equal(s.positions.length,0);
 const n=stepUnifiedPaper(s,[],rows(t+3*M),t+3*M,t+3*M+1000);
 assert.equal(n.halt,'TOTAL_DRAWDOWN');assert.equal(n.balance,225);assert.equal(n.history.length,0);assert.equal(n.ordersSent,0);
});
test('pilot halt with unresolved exit cancels waiting plans without inventing closed position',()=>{
 const liveRows=slot=>[{symbol:'BTCUSDT',at:slot+500,closedBars:bars.filter(b=>b.t<slot)}];
 let s={...createUnifiedPaper(t,arm),pilot:'weex-unified-paper-347-v1',audit:[]};
 s=stepUnifiedPaper(s,[p],liveRows(t),t,now);
 s=stepUnifiedPaper(s,[],liveRows(t+3*M),t+3*M,t+3*M+1000);assert.equal(s.positions.length,1);
 s=stepUnifiedPaper(s,[],[],t+4*M,t+4*M+1000);assert.equal(s.positions.length,1);
 const at=t+7*M,seed={...p,id:'later',first:at+2*M,checkFrom:at,observedAt:at+1000};
 s=stepUnifiedPaper(s,[seed],[],at,at+1000);
 assert.equal(s.halt,'EXIT_PATH_MISSING');assert.equal(s.state,'INCOMPLETE');assert.equal(s.pending.length,0);assert.equal(s.positions.length,1);assert.equal(s.history.length,0);assert.equal(s.balance,250);assert.equal(s.ordersSent,0);
});
test('daily realized loss threshold rejects otherwise valid paper fill',()=>{
 const liveRows=slot=>[{symbol:'BTCUSDT',at:slot+500,closedBars:bars.filter(b=>b.t<slot)}];
 let s={...createUnifiedPaper(t,arm),pilot:'weex-unified-paper-347-v1',daily:{[Math.floor(t/86400000)]:-10},audit:[]};
 s=stepUnifiedPaper(s,[p],liveRows(t),t,now);s=stepUnifiedPaper(s,[],liveRows(t+3*M),t+3*M,t+3*M+1000);
 assert.equal(s.positions.length,0);assert.equal(s.pending.length,0);assert.equal(s.reasons.RISK_HALT,1);assert.equal(s.ordersSent,0);
});
