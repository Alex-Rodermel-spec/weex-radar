import test from 'node:test';
import assert from 'node:assert/strict';
import {compareManaged426,qualification426,replayManaged426} from '../lib/managed-replay-426.mjs';
import {BASE_POLICY426} from '../lib/managed-policy-426.mjs';
import {create420,step420} from '../lib/paper-epoch-420.mjs';
const M=60000,T=1797895200000,S='BTCUSDT',NOW=T+500,FIRST=T+M;
const plan={id:'a', symbol:S,d:1,key:'CRYPTO/LONG',first:FIRST,checkFrom:T,observedAt:NOW,level:100,stop:99.8,take1:102,target:104,cost:26};
const life={slot:T,observedAt:NOW,records:{a:{id:'a',symbol:S,direction:'LONG',firstSeenAt:NOW,state:'WAIT_ENTRY_CHECK',commonState:'READY',entryAt:FIRST}}};
const timing={slot:T,pending:[plan]};
const candle=(t,o=100,h=100.1,l=99.9,c=100)=>({t,o,h,l,c});
const frames=(dir=1)=>{
 const bars=Array.from({length:5},(_,i)=>candle(T+i*M));
 bars[4]=candle(T+4*M,100,100.1,99,99.5);
 return Array.from({length:6},(_,i)=>({slot:T+i*M,now:T+i*M+500,timing:i===0?timing:null,lifecycle:i===0?life:null,rows:[{symbol:S,at:T+i*M,sessionPreference:'IN_MODEL_SESSION',closedBars:bars.slice(0,i)}]}));
};
test('A/A uses identical ledger and event digest; all comparison arms share paper420',()=>{
 const r=compareManaged426(frames());assert.equal(r.aa,true);assert.equal(r.deltaAA,0);assert.equal(r.automaticPromotion,false);
 assert.equal(r.arms.A.metrics.trades,1);assert.equal(r.arms.A.history[0].policyId,BASE_POLICY426);
 assert.equal(r.arms.B.metrics.net,r.arms.A.metrics.net);assert.equal(r.arms.C.metrics.trades,0);assert.equal(r.arms.D.metrics.trades,0);
 assert.equal(r.arms.A.metrics.stress1_5,r.arms.A.metrics.net-.5*r.arms.A.metrics.modeledCost);
});
test('policy version frozen on pending and retained through close during candidate change',()=>{
 const f=frames();let s=create420(T,{sha256:'proof'});s=step420(s,timing,life,f[0].rows,T,NOW,true,null,'managed-426-b-no-structure');
 for(const x of f.slice(1))s=step420(s,x.timing,x.lifecycle,x.rows,x.slot,x.now,true,null,BASE_POLICY426);
 assert.equal(s.active.history[0].policyId,'managed-426-b-no-structure');assert.equal(s.active.history[0].reason,'STOP');assert.equal(s.ordersSent,0);
});
test('missing minutes and future candles cannot be replayed; unverified evidence cannot promote',()=>{
 const f=frames();assert.equal(replayManaged426(f.filter((x,i)=>i!==2)).state,'INVALID_OR_GAPPED_FRAMES');f[0].rows[0].closedBars=[candle(T)];
 assert.equal(compareManaged426(f).state,'INVALID_OR_GAPPED_FRAMES');
 const r=qualification426({net:10,independentOOS:297,independentValidation:false});assert.equal(r.state,'REJECTED');assert.ok(r.failures.includes('INSUFFICIENT_INDEPENDENT_OOS'));assert.equal(r.promotion,false);
});
test('frozen study refuses overlapping holdout or changed manifest and never promotes',async()=>{
 const {trainInput426,freezeStudy426,evaluateFrozenStudy426}=await import('../lib/managed-study-426.mjs');
 const input=trainInput426(frames()),choice={phase:'TRAIN',holdoutExposed:false,automaticPromotion:false,ordersSent:0,trials:3,candidate:null,state:'NO_TRAIN_CANDIDATE'};
 assert.throws(()=>freezeStudy426(input,choice,Array(5).fill({first:T,last:T})),/HOLDOUT/);
 const bounds=Array.from({length:5},(_,i)=>({first:T+(300+300*i)*M,last:T+(305+300*i)*M}));
 const x=freezeStudy426(input,choice,bounds);assert.equal(x.selection.candidate,null);assert.equal(evaluateFrozenStudy426(x,[]).promotion,false);
 assert.throws(()=>evaluateFrozenStudy426({...x,embargoMinutes:0},[]),/MANIFEST_INVALID/);
});
