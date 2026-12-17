import test from 'node:test';import assert from 'node:assert/strict';
import {createUnifiedPilot,applyOwnerPaperMode,applyDynamicCapacity,unifiedPilotView,stepAdaptivePilot} from '../lib/unified-paper-pilot-347.mjs';
import {stepUnifiedPaper} from '../lib/mega-unified-paper.mjs';
import {researchRiskPlan} from '../lib/canonical-timing.mjs';
import {stepDecisionDesk} from '../lib/decision-desk-350.mjs';
import {paperSnapshot} from '../paper-live-view.mjs';
import {MEMORY_SYMBOLS} from '../memory-universe.mjs';
const M=60000,t=1800000000000,now=t+2000;
const base=()=>applyOwnerPaperMode(createUnifiedPilot(t),t);
test('capacity migration is idempotent and preserves the entire existing ledger',()=>{
 const s=base();s.balance=247;s.equity=246.8;s.history=[{id:'closed',netBeforeFunding:-3,stressBeforeFunding:-3.1}];s.positions=[{id:'open',plannedRisk:.247,reserved:2,leverage:20}];s.pending=[{id:'waiting'}];
 const n=applyDynamicCapacity(s,t+M);assert.equal(n.maxConcurrent,30);assert.equal(n.balance,s.balance);assert.equal(n.equity,s.equity);assert.equal(n.endAt,s.endAt);assert.deepEqual(n.history,s.history);assert.deepEqual(n.positions,s.positions);assert.deepEqual(n.pending,s.pending);assert.equal(n.capacityMode.previousMaxConcurrent,5);assert.equal(applyDynamicCapacity(n,t+2*M),n);assert.equal(s.maxConcurrent,5);assert.equal(unifiedPilotView(n).riskPerPosition,null);assert.equal(unifiedPilotView(n).ordersSent,0);
 const halted={...s,halt:'TOTAL_DRAWDOWN'};assert.equal(applyDynamicCapacity(halted,t+M),halted);
});
test('owner ledger opens seven eligible distinct symbols within aggregate risk; duplicate symbol is refused',()=>{
 const symbols=MEMORY_SYMBOLS.slice(0,7);
 const plans=symbols.map((symbol,i)=>({id:'dynamic'+i,symbol,key:'CRYPTO/LONG',source:'COMMON',d:1,first:t+2*M,checkFrom:t,observedAt:now,level:100,stop:99.5,take1:102,target:104,cost:30,plan:researchRiskPlan(1,100,99.5,104,30)}));
 plans.push({...plans[0],id:'duplicate'});
 const rows=slot=>symbols.map((symbol,i)=>({symbol,at:slot+500,closedBars:[...Array.from({length:180},(_,j)=>{const c=100*Math.exp(.001*Math.sin(2*Math.PI*(i+1)*Math.floor(j/5)/36));return {t:t+(j-180)*M,o:100,c,h:Math.max(c,100)+.01,l:Math.min(c,100)-.01};}),...Array.from({length:(slot-t)/M},(_,j)=>({t:t+j*M,o:100,c:100,h:100.05,l:99.95}))]}));
 let s=applyDynamicCapacity(base(),t);
 s=stepUnifiedPaper(s,plans,rows(t),t,now);
 const end=t+3*M;s=stepUnifiedPaper(s,[],rows(end),end,end+1000);
 assert.equal(s.positions.length,7);assert.equal(s.reasons.SAME_SYMBOL,1);assert.ok(s.positions.reduce((n,x)=>n+x.plannedRisk,0)<=s.balance*.005+1e-8);assert.ok(s.positions.every(x=>x.plannedRisk<=s.balance*.001+1e-8));assert.equal(s.ordersSent,0);
});
test('continuation does not silently reintroduce a five-position limit or promote fixed-count policies',()=>{
 let p=applyDynamicCapacity(base(),t);p.state='FINISHED';p.slot=p.endAt;
 const slot=p.endAt+M,prev=slot-M,life={slot:prev,observedAt:prev+1000,records:{}};
 const desk=stepDecisionDesk(null,{slot:prev,pending:[]},life,[],prev,prev+1000);
 const n=stepAdaptivePilot(p,{slot,pending:[]},{slot,observedAt:slot+1000,records:{}},[],slot,slot+1000,desk);
 assert.equal(n.adaptive.active,'OWNER_DYNAMIC_X20');assert.equal(n.maxConcurrent,30);assert.equal(n.balance,p.balance);assert.equal(unifiedPilotView(n).automaticPaperSelection,false);
});
test('LIVE accepts more than ten configured positions and preserves display-only validation',()=>{
 const positions=MEMORY_SYMBOLS.slice(0,12).map((symbol,i)=>({id:String(i),symbol,d:1,entryAt:t-60000,entryPrice:100,notional:5,cost:30}));
 const d={state:'FRESH',completedAt:t,unifiedPilot:{policy:'weex-unified-paper-347-v1',notTrade:true,ordersSent:0,initial:250,balanceBeforeFunding:247,positions}};
 assert.equal(paperSnapshot(d,now).p.positions.length,12);assert.equal(paperSnapshot({...d,unifiedPilot:{...d.unifiedPilot,ordersSent:1}},now),null);
});

