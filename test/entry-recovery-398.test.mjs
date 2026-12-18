import test from 'node:test';
import assert from 'node:assert/strict';
import {replayRecordedEntry398,entryTotals398} from '../lib/closed-exit-replay-375.mjs';
import {lossReview397} from '../lib/execution-review-397.mjs';
const M=60000,t=1800000000000;
function fixture(){
 const p={id:'a',symbol:'BTCUSDT',direction:'LONG',arm:'DELAY_0',observedAt:t+1000,plannedEntryAt:t+2*M,entryAt:t+2*M,plannedLevel:100,entryPrice:100.1,stop:98,target:104,costBps:30,notional:10,plannedRisk:.24,reason:'TIME',exitAt:t+32*M,exitPrice:100.3,netBeforeFunding:10*((100.3/100.1-1)-.003)};
 const map=new Map(Array.from({length:105},(_,i)=>{const a=t+(i-28)*M;return [a,{t:a,o:a===t+2*M?100.1:100,h:100.5,l:99.98,c:100.3}];}));
 return {p,map};
}
test('398 uses exact logged bracket and tests only future post-observation entries',()=>{
 const {p,map}=fixture(),r=replayRecordedEntry398(p,map);
 assert.equal(r.state,'MEASURED');assert.equal(r.out.BASE_30.net,p.netBeforeFunding);
 assert.equal(r.out.CHASE8_H30.admitted,false);assert.equal(r.out.CHASE8_H30.reason,'CHASE_LIMIT');
 assert.equal(r.out.EARLY_H30.entryAt,t+M);assert.equal(r.out.EARLY_H30.admitted,true);
 assert.equal(entryTotals398([r]).CHASE8_H30.opportunities,1);
 assert.equal(entryTotals398([r]).CHASE8_H30.net,0);
});
test('398 refuses missing data, changed logged result and impossible observation',()=>{
 const {p,map}=fixture();
 assert.equal(replayRecordedEntry398({...p,exitPrice:101},map).state,'BASELINE_MISMATCH');
 map.delete(t+4*M);assert.equal(replayRecordedEntry398(p,map).state,'MISSING_PATH');
 assert.equal(replayRecordedEntry398({...p,observedAt:p.entryAt},map).state,'PLAN_UNAVAILABLE');
});
test('398 loss review keeps financial outcomes with missing planned levels',()=>{
 const {p}=fixture();
 const r=lossReview397({slot:t+40*M,history:[{...p,plannedLevel:null}]},t+40*M);
 assert.equal(r.all.n,1);assert.equal(r.all.chaseMissing,1);assert.equal(r.all.net,p.netBeforeFunding);
});
