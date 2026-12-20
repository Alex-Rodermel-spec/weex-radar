import test from 'node:test';
import assert from 'node:assert/strict';
import {fillQuality414,receiptSnapshot414,stepExecutionChallenge396,EXECUTION414,executionChallengeView396,executionOwnerPolicy397,DYNAMIC_POLICY} from '../lib/decision-desk-350.mjs';
import {researchRiskPlan} from '../lib/canonical-timing.mjs';
import {MEMORY_SYMBOLS} from '../memory-universe.mjs';
const M=60000,T=1797789000000,CHECK=T-2*M;
const p={id:'quality-414',symbol:'BTCUSDT',key:'CRYPTO/LONG',source:'SMART_LINKED',d:1,first:T,checkFrom:CHECK,observedAt:CHECK+100,level:100,stop:99,take1:101,target:102,cost:26,plan:researchRiskPlan(1,100,99,102,26)};
const bar=t=>({t,o:100,c:100,h:100.1,l:99.9});
const row=t=>({symbol:p.symbol,at:t+50,closedBars:Array.from({length:220},(_,i)=>bar(t-(220-i)*M))});
function decision(t,direction='LONG',direct=['RADAR'],reasons=[]){
 return {slot:t,observedAt:t+100,decisions:[{symbol:p.symbol,state:'CANDIDATE_WATCH',direction,observedAt:t+50,validCount:1,directReceiptSources:direct,reasons,sources:['SMART_SCENARIO','EARLY_WEDGE']}]};
}
function receipt(t,direction='LONG',direct=['RADAR'],reasons=[]){return receiptSnapshot414(decision(t,direction,direct,reasons),t,t+100);}
test('actual opening price, confirmed closed 5m structure, and stress costs are paired without future candles',()=>{
 const r=row(T),before=receipt(T-M);
 const x=fillQuality414(p,100.02,r,T,before);
 assert.equal(x.reason,null);assert.equal(x.evidence.state,'DIRECT_ALIGNED');assert.equal(x.evidence.asOf,T-M+100);
 assert.ok(x.stressRoomR>1);
 assert.equal(fillQuality414(p,100.11,r,T,before).reason,'CHASE_LIMIT');
 assert.equal(fillQuality414(p,100.11,r,T,before,{minRoomR:0,maxChaseBps:20}).reason,null);
 assert.equal(fillQuality414(p,100.21,r,T,before,{minRoomR:0,maxChaseBps:20}).reason,'CHASE_LIMIT');
 const b=r.closedBars.find(b=>b.t===T-30*M);b.h=100.2;
 const y=fillQuality414(p,100.02,r,T,before);
 assert.equal(y.reason,'ROOM_BELOW_STRESS_COST_AT_FILL');assert.equal(y.room.barrier,100.2);
 r.closedBars.push({t:T,o:100,c:100,h:200,l:1});
 assert.deepEqual(fillQuality414(p,100.02,r,T,before),y);
 const missing=row(T);missing.closedBars.pop();
 assert.equal(fillQuality414(p,100,missing,T,before).reason,'STRUCTURE_ROOM_UNKNOWN_AT_FILL');
});
test('receipt provenance is not a direct vote; missing, opposite and future observations fail closed',()=>{
 const r=row(T);
 assert.equal(fillQuality414(p,100,r,T,receipt(T-M,'LONG',[])).evidence.state,'NO_DIRECT_CONFIRMATION');
 assert.equal(fillQuality414(p,100,r,T,receipt(T-M,'SHORT')).reason,'RECEIPT_CONFLICT_AT_FILL');
 assert.equal(fillQuality414(p,100,r,T,receipt(T-M,'LONG',['RADAR'],['RECEIPT_ALIGNMENT_CONFLICT'])).reason,'RECEIPT_CONFLICT_AT_FILL');
 assert.equal(fillQuality414(p,100,r,T,receipt(T)).reason,'RECEIPT_CONTEXT_MISSING');
 assert.equal(fillQuality414(p,100,r,T,null,{historical:true}).evidence.state,'HISTORICAL_RECEIPTS_UNAVAILABLE');
});
function cycle(s,t,dir='LONG',direct=['RADAR']){return stepExecutionChallenge396(s,t===CHECK?[p]:[],[row(t)],t,t+100,true,EXECUTION414,decision(t,dir,direct));}
test('prospective matched shadow uses t-1 receipts at fill, not t or t+1; owner route unchanged',()=>{
 let s=null;
 for(let t=CHECK;t<=T+M;t+=M)s=cycle(s,t,t>=T?'SHORT':'LONG');
 const a=s.arms;
 assert.equal(a.BASE_30.ledger.positions.length,1);
 assert.equal(a.ROOM_DIRECT_H30.ledger.positions.length,1);
 assert.equal(a.CONFIRMED_ROOM_COST_H30.ledger.positions.length,1);
 const q=a.CONFIRMED_ROOM_COST_H30.ledger.positions[0].fillQuality414;
 assert.equal(q.evidence.asOf,T-M+100);assert.equal(q.evidence.state,'DIRECT_ALIGNED');
 assert.equal(executionChallengeView396(s).ownerGateArmed,false);
 assert.equal(executionOwnerPolicy397({policy:DYNAMIC_POLICY,universeSize:MEMORY_SYMBOLS.length,slot:s.slot,lastInputFresh:true,execution414:s},s.slot+M),null);
});
test('unconfirmed and conflicting SMART receipts are separated from the unchanged control',()=>{
 let s=null;for(let t=CHECK;t<=T+M;t+=M)s=cycle(s,t,'LONG',[]);
 assert.equal(s.arms.BASE_30.ledger.positions.length,1);
 assert.equal(s.arms.ROOM_DIRECT_H30.ledger.positions.length,1);
 assert.equal(s.arms.CONFIRMED_ROOM_COST_H30.ledger.reasons.NO_DIRECT_CONFIRMATION_AT_FILL,1);
 let conflict=null;for(let t=CHECK;t<=T+M;t+=M)conflict=cycle(conflict,t,t===T-M?'SHORT':'LONG');
 assert.equal(conflict.arms.BASE_30.ledger.positions.length,1);
 assert.equal(conflict.arms.ROOM_DIRECT_H30.ledger.reasons.RECEIPT_CONFLICT_AT_FILL,1);
 assert.equal(conflict.arms.CONFIRMED_ROOM_COST_H30.ledger.positions.length,0);
});
