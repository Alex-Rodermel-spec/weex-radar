import test from 'node:test';
import assert from 'node:assert/strict';
import {qualifyGeometry,triangleGeometry,patternSnapshot} from '../lib/pattern-confluence.mjs';
import {stepFibZones,fibAgreement} from '../lib/fib-context.mjs';
const M=60000,t=1800000000000;
test('a late shape outside known boundaries is rejected, even after reentry',()=>{
 const w={at:t+3*M,upper:110,lower:100,upperSlope:0,lowerSlope:0,pivotTimes:[1,2,3,4],kind:'RISING_WEDGE'};
 const pts=w.pivotTimes.map(time=>({time,confirmedAt:t+M}));
 const bars=[{time:t,close:112},{time:t+M,close:105},{time:t+2*M,close:105}];
 assert.equal(qualifyGeometry(w,pts,bars,M).valid,false);
 assert.equal(qualifyGeometry(w,pts,bars.map(b=>({...b,close:105})),M).valid,true);
 assert.equal(patternSnapshot([],M).state,'UNAVAILABLE');
});
test('fib must be armed before a touch and missing context is unknown',()=>{
 const c={d:1,origin:80,extreme:120,fib:[95,105],confirmedAt:t-M};
 const row=(at,close,low)=>({live:{time:at},closedBars:[{t:at-M,c:close,l:low,h:close+1}]});
 const a=stepFibZones(null,{30:c},row(t,110,100));
 assert.equal(a[30].state,'WAIT_PULLBACK');assert.equal(a[30].touchAt,null);
 const b=stepFibZones(a,{30:c},row(t+M,104,101));
 assert.equal(b[30].state,'TOUCHED');assert.equal(fibAgreement(b,1,t+M)[30],'TOUCH_ALIGNED');
 assert.equal(fibAgreement(b,1,t+M)[60],'UNKNOWN');
 const z=stepFibZones(b,{30:c},row(t+2*M,90,79));assert.equal(z[30].state,'INVALIDATED');
});
test('symmetric triangle is direction-neutral until a crossing',()=>{
 const points=[{kind:'HIGH',time:t,price:112,confirmedAt:t+3*M},{kind:'LOW',time:t+M,price:100,confirmedAt:t+4*M},{kind:'HIGH',time:t+6*M,price:109,confirmedAt:t+9*M},{kind:'LOW',time:t+7*M,price:104,confirmedAt:t+10*M}];
 assert.equal(triangleGeometry(points,t+10*M,M)?.d,0);
});
