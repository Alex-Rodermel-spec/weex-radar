import test from 'node:test';
import assert from 'node:assert/strict';
import {compareScenarioExits,addScenarioExitResearch,scenarioExitResearchView} from '../lib/scenario-exit-research.mjs';
import {evaluateExitPath} from '../lib/scenario-timing-exit.mjs';
const M=60000,T=1800000000000,seed={d:1,first:T,stop:95,target:110};
const flat=()=>Array.from({length:30},(_,i)=>({t:T+i*M,o:100,h:100.2,l:99.8,c:100,v:10,b:5}));
const mirror=a=>a.map(x=>({...x,o:200-x.o,c:200-x.c,h:200-x.l,l:200-x.h,b:x.v-x.b}));
test('structure and executed-volume reversal exit next open on either side',()=>{
 const a=flat();a[3]={...a[3],l:99,c:99.5,v:20,b:5};a[4]={...a[4],o:99.4,l:99.3};
 for(const [s,b,price] of [[seed,a,99.4],[{...seed,d:-1,stop:105,target:90},mirror(a),100.6]]){
  const r=compareScenarioExits(s,b);assert.deepEqual(r.baseline,evaluateExitPath(s,b));
  for(const name of ['STRUCTURE_BREAK_3','VOLUME_REVERSAL']){assert.equal(r.arms[name].exitAt,T+4*M);assert.ok(Math.abs(r.arms[name].exit-price)<1e-8);}
 }
});
test('trailing protection uses completed close, not intrabar peak, and never modifies baseline',()=>{
 const a=flat();a[0]={...a[0],h:101,c:100};let r=compareScenarioExits(seed,a);assert.equal(r.arms.TRAIL_10.reason,'TIME');
 a[0]={...a[0],h:101,c:100.7};a[1]={...a[1],o:100.7,h:100.8,l:100.4,c:100.5};
 r=compareScenarioExits(seed,a);assert.equal(r.arms.TRAIL_10.reason,'TRAIL_STOP');assert.equal(r.arms.TRAIL_10.exitAt,T+2*M);assert.ok(Math.abs(r.arms.TRAIL_10.exit-100.6)<1e-8);assert.equal(r.baseline.reason,'TIME');
 const q=compareScenarioExits({...seed,d:-1,stop:105,target:90},mirror(a));assert.equal(q.arms.TRAIL_10.reason,'TRAIL_STOP');assert.ok(Math.abs(q.arms.TRAIL_10.exit-99.4)<1e-8);
});
test('missing executed volume is not counted as a win; incomplete paths are invalid',()=>{
 const a=flat();delete a[5].b;const r=compareScenarioExits(seed,a);assert.equal(r.arms.VOLUME_REVERSAL,null);assert.ok(r.arms.STRUCTURE_BREAK_3);
 assert.equal(compareScenarioExits(seed,a.slice(1)),null);
 const prior={since:T,cohorts:{},recent:[]};
 addScenarioExitResearch(prior,seed,a,{createdAt:T-1},T+30*M);assert.equal(Object.keys(prior.cohorts).length,0);
 const v=scenarioExitResearchView(addScenarioExitResearch(prior,seed,a,{createdAt:T},T+30*M));assert.equal(v.automaticPromotion,false);
 const arms=v.cohorts[0].arms;assert.equal(arms.find(x=>x.arm==='VOLUME_REVERSAL').missing,1);assert.equal(arms.find(x=>x.arm==='VOLUME_REVERSAL').paired,0);assert.equal(arms.find(x=>x.arm==='TRAIL_10').paired,1);
});
test('conservative stop before target even on reversal confirmation bar',()=>{
 const a=flat();a[3]={...a[3],l:94,h:111,c:99,v:20,b:5};const r=compareScenarioExits(seed,a);
 assert.equal(r.baseline.reason,'STOP');assert.ok(Object.values(r.arms).every(x=>x.reason==='STOP'));
});
