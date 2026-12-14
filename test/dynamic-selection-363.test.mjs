import test from 'node:test';import assert from 'node:assert/strict';
import {stepDynamicDesk,dynamicPaperPolicy,dynamicDeskView,DYNAMIC_POLICY} from '../lib/decision-desk-350.mjs';
import {createUnifiedPilot,applyOwnerPaperMode,applyDynamicCapacity,applyEntryQuality,stepAdaptivePilot,unifiedPilotView} from '../lib/unified-paper-pilot-347.mjs';
const M=60000,D=86400000,t=1800000000000,now=t+2000;
const p={id:'a',symbol:'BTCUSDT',key:'CRYPTO/LONG',source:'SMART_LINKED',d:1,first:t+2*M,checkFrom:t,observedAt:now,level:100,stop:98,take1:102,target:104,cost:30};
const life={slot:t,observedAt:now,records:{a:{id:'a',symbol:p.symbol,direction:'LONG',entryAt:p.first,firstSeenAt:now,state:'WAIT_ENTRY_CHECK',commonState:'NO_COMMON_RECEIPT'}}};
const rows=slot=>[{symbol:p.symbol,at:slot+500,closedBars:Array.from({length:3},(_,i)=>({t:t+i*M,o:100.1,h:101,l:99.9,c:100.5})).filter(b=>b.t<slot)}];
test('363 same dynamic risk and RR, separate chase comparator, prior-cycle only',()=>{
 let s=stepDynamicDesk(null,{slot:t,pending:[p]},life,rows(t),t,now);
 assert.equal(dynamicPaperPolicy(s,t),null);assert.equal(dynamicPaperPolicy(s,t+M).name,'OWNER_DYNAMIC_X20');
 for(let i=1;i<=3;i++){const slot=t+i*M;s=stepDynamicDesk(s,{slot,pending:[]},{slot,observedAt:slot+1000,records:{}},rows(slot),slot,slot+1000);}
 assert.equal(s.arms.DYN_RR1.ledger.positions.length,1);
 assert.equal(s.arms.DYN_CHASE8.ledger.positions.length,0);assert.equal(s.arms.DYN_CHASE8.ledger.reasons.CHASE_LIMIT,1);
 assert.ok(s.arms.DYN_RR1.ledger.positions[0].plannedRisk<=.25+1e-8);
 assert.equal(dynamicDeskView(s).automaticPromotion,false);
});
const good=(net,trades)=>({state:'MODEL_RUNNING',halt:null,trades,days:4,net,stress:net-.1,drawdown:1,missing:0,cycles:10080,pf:2});
function qualified(slot){
 const s=stepDynamicDesk(null,{slot:slot-M,pending:[]},{slot:slot-M,observedAt:slot-M+1000,records:{}},[],slot-M,slot-M+1000);
 return {...s,phase:'MONITOR',active:'DYN_CHASE8',status:'PAPER_SELECTED',nomination:'DYN_CHASE8',activatedAt:slot-M,train:{DYN_RR1:good(.1,100),DYN_CHASE8:good(2,100)},holdout:{DYN_RR1:good(.1,60),DYN_CHASE8:good(1,60)}};
}
test('363 requires exact train and holdout evidence and fresh prior slot',()=>{
 const s=qualified(t);assert.equal(dynamicPaperPolicy(s,t).name,'DYN_CHASE8');assert.equal(dynamicPaperPolicy(s,t+M),null);
 assert.equal(dynamicPaperPolicy({...s,holdout:{...s.holdout,DYN_CHASE8:good(-1,60)}},t),null);
 assert.equal(dynamicPaperPolicy({...s,phase:'TRAIN'},t),null);
});
test('363 paper continuation picks qualified dynamic policy only after frozen trial; rollback keeps capital',()=>{
 let p=applyEntryQuality(applyDynamicCapacity(applyOwnerPaperMode(createUnifiedPilot(t),t),t),t);p={...p,state:'FINISHED',slot:p.endAt,balance:245,equity:245};
 const at=p.endAt+M,desk=qualified(at),n=at+1000;
 let s=stepAdaptivePilot(p,{slot:at,pending:[]},{slot:at,observedAt:n,records:{}},[],at,n,null,desk);
 assert.equal(s.adaptive.active,'DYN_CHASE8');assert.equal(s.balance,245);assert.equal(s.maxConcurrent,31);assert.equal(s.research.maxChaseBps,8);assert.equal(s.ordersSent,0);assert.equal(unifiedPilotView(s).dynamicPaperSelection,true);assert.equal(unifiedPilotView(s).automaticPaperSelection,false);
 s={...s,equity:242};const next=at+M,update={...desk,slot:at};
 s=stepAdaptivePilot(s,{slot:next,pending:[]},{slot:next,observedAt:next+1000,records:{}},[],next,next+1000,null,update);
 assert.equal(s.adaptive.active,'OWNER_DYNAMIC_X20');assert.equal(s.adaptive.blockedGeneration,desk.activatedAt);assert.equal(s.balance,245);assert.equal(unifiedPilotView(s).dynamicPaperSelection,false);
});
