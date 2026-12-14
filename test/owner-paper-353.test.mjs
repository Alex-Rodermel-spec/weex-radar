import test from 'node:test';import assert from 'node:assert/strict';
import {createUnifiedPilot,applyOwnerPaperMode,unifiedPilotView,stepUnifiedPilot} from '../lib/unified-paper-pilot-347.mjs';
import {createUnifiedPaper,stepUnifiedPaper} from '../lib/mega-unified-paper.mjs';
import {researchRiskPlan,stepCanonicalTiming,canonicalTimingView} from '../lib/canonical-timing.mjs';
import {stepDecisionDesk} from '../lib/decision-desk-350.mjs';
const M=60000,t=1800000000000,now=t+2000;
const p={id:'a',symbol:'BTCUSDT',key:'CRYPTO/LONG',source:'SMART_LINKED',d:1,first:t+2*M,checkFrom:t,observedAt:now,level:100,stop:99.5,take1:102,target:104,cost:30,plan:researchRiskPlan(1,100,99.5,104,30)};
const bars=Array.from({length:32},(_,i)=>({t:t+i*M,o:100.1,h:101,l:99.9,c:100.5}));
const rows=slot=>[{symbol:p.symbol,at:slot+500,sessionPreference:'IN_MODEL_SESSION',book:{spreadBps:4},closedBars:bars.filter(b=>b.t<slot)}];
test('owner migration preserves balance/history/open positions, changes only future margin rules',()=>{
 let s=createUnifiedPilot(t);s.balance=248.5;s.equity=248.2;s.history=[{id:'old',netBeforeFunding:-1.5,stressBeforeFunding:-1.6}];s.positions=[{id:'open',leverage:1,reserved:100,plannedRisk:1}];
 const n=applyOwnerPaperMode(s,t+M);assert.equal(n.balance,248.5);assert.deepEqual(n.history,s.history);assert.deepEqual(n.positions,s.positions);assert.equal(n.endAt,s.endAt);assert.equal(n.leverage,20);assert.equal(n.maxConcurrent,5);assert.equal(n.ownerMode.closedBefore,1);assert.equal(applyOwnerPaperMode(n,t+2*M),n);assert.equal(unifiedPilotView(n).leverage,20);assert.equal(unifiedPilotView(n).ordersSent,0);assert.equal(s.maxConcurrent,1);
});
test('X20 margin notional and stop risk, fees reserved, no fake 20x PnL',()=>{
 let s={...createUnifiedPaper(t,{'CRYPTO/LONG/SMART_LINKED':'DELAY_0'},{maxConcurrent:5,leverage:20}),research:{room:false}};
 s=stepUnifiedPaper(s,[p],rows(t),t,now);
 s=stepUnifiedPaper(s,[],rows(t+3*M),t+3*M,t+3*M+1000);
 assert.equal(s.positions.length,1);let x=s.positions[0];assert.equal(x.leverage,20);assert.equal(x.margin,x.notional/20);assert.ok(x.plannedRisk<=.25+1e-8);assert.ok(x.reserved>x.margin);assert.equal(x.liquidationModel,'UNVERIFIED');
 s=stepUnifiedPaper(s,[],rows(t+32*M),t+32*M,t+32*M+1000);let h=s.history[0];assert.equal(h.leverage,20);assert.equal(h.margin,x.margin);assert.ok(Math.abs(h.netBeforeFunding-x.notional*(10000*(h.exitPrice/h.entryPrice-1)-h.costBps)/10000)<1e-8);assert.equal(s.ordersSent,0);
});
test('X20 rejects unverified wide-stop buffer, risk plan caps notional; X1 unchanged',()=>{
 const a=researchRiskPlan(1,100,99.99,104,0,250,20),b=researchRiskPlan(1,100,99.99,104,0);
 assert.ok(a.notional>b.notional);assert.ok(a.plannedRisk<=1.25+1e-8);assert.equal(b.leverage,1);
 let s={...createUnifiedPaper(t,{'CRYPTO/LONG/SMART_LINKED':'DELAY_0'},{maxConcurrent:5,leverage:20}),research:{room:false}};
 s=stepUnifiedPaper(s,[{...p,stop:95}],rows(t),t,now);s=stepUnifiedPaper(s,[],rows(t+3*M),t+3*M,t+3*M+1000);assert.equal(s.positions.length,0);assert.equal(s.reasons.LEVERAGE_STOP_BUFFER,1);
});
test('existing desk expands prospectively, preserves prior research and starts four X20 variants',()=>{
 const life={slot:t,observedAt:now,records:{}},timing={slot:t,pending:[]};let s=stepDecisionDesk(null,timing,life,[],t,now);
 for(const k of Object.keys(s.arms))if(k.endsWith('_X20'))delete s.arms[k];s.arms.BASE_1.stats.trades=7;
 const slot=t+M,n=stepDecisionDesk(s,{slot,pending:[]},{slot,observedAt:slot+1000,records:{}},[],slot,slot+1000);
 assert.equal(n.arms.BASE_1.stats.trades,7);assert.equal(n.arms.BASE_5_X20.ledger.startAt,slot);assert.equal(n.arms.BASE_10_X20.ledger.maxConcurrent,10);assert.equal(n.arms.BASE_10_X20.ledger.leverage,20);
});
test('research measures valid missed candidate despite portfolio position limit, no real allocation',()=>{
 let s=stepCanonicalTiming(null,{records:{}},[],t,now);s.pending=[{...p,phase:'TRAIN'}];
 const slot=t+32*M,n=stepCanonicalTiming(s,{records:{}},rows(slot),slot,slot+1000,{audit:[{id:p.id,reason:'POSITION_LIMIT'}]});
 const z=canonicalTimingView(n).independent;assert.equal(z.measured,1);assert.equal(z.blocked.POSITION_LIMIT.measured,1);assert.equal(z.portfolioAllocated,false);assert.equal(n.pending.length,0);
});
