import test from 'node:test';
import assert from 'node:assert/strict';
import {cluster,closedSwing,pullbackEvents} from '../lib/mega-structure-lab.mjs';
const M=60000;
const swing=(d,origin,extreme)=>({d,origin,extreme,span:d*(extreme-origin),levels:[.382,.5,.618,.65,.786].map(r=>({ratio:r,price:extreme-d*r*d*(extreme-origin)}))});
test('local Fibonacci mirrors LONG and SHORT; 0.618 fixed',()=>{
 for(const [d,origin,extreme,expect] of [[1,100,200,138.2],[-1,200,100,161.8]]){
  const s=swing(d,origin,extreme),c=cluster(s,s,s,d,1e-6);
  assert.ok(Math.abs(c.zone-expect)<1e-9);assert.equal(c.dual,true);assert.equal(c.orientation,'ALIGNED');
 }
});
test('missing higher frames are not silently invented',()=>{
 const s=swing(1,100,200);
 assert.equal(cluster(s,null,null,1,.1).state,'HIGHER_STRUCTURE_UNAVAILABLE');
 const c=cluster(s,s,null,1,.1);assert.equal(c.match1,true);assert.equal(c.match4,false);assert.equal(c.dual,false);
 assert.equal(cluster(s,s,s,-1,.1).state,'NO_LOCAL_STRUCTURE');
});
test('no historical structure from incomplete higher candle history',()=>{
 assert.equal(closedSwing([],240,100*M),null);
});
const bar=(t,o,h,l,c)=>({t,o,h,l,c,v:10,b:0});
test('passed level, missing path and broken origin have distinct states',()=>{
 const at=100*M,base={five:new Map(),at,d:1,zone:100,origin:90,tolerance:.1,tail5:()=>[]};
 assert.equal(pullbackEvents({...base,one:new Map()}).state,'MISSING_PATH');
 assert.equal(pullbackEvents({...base,one:new Map([[at+M,bar(at+M,99,102,98,101)]])}).state,'LEVEL_PASSED');
 assert.equal(pullbackEvents({...base,one:new Map([[at+M,bar(at+M,102,103,89,101)]])}).state,'ORIGIN_BROKEN');
});
test('touch is only known at candle close, no fabricated CHoCH when history missing',()=>{
 const at=100*M,b=bar(at+M,102,103,99.9,100.3);
 const e=pullbackEvents({one:new Map([[b.t,b]]),five:new Map(),at,d:1,zone:100,origin:90,tolerance:.1,tail5:()=>[]});
 assert.equal(e.touchAt,at+2*M);assert.equal(e.state,'NO_OPPOSITE_AT_TOUCH');assert.equal(e.breakAt,undefined);
});
test('SHORT touch has same causal timing',()=>{
 const at=100*M,b=bar(at+M,98,100.1,97,99);
 const e=pullbackEvents({one:new Map([[b.t,b]]),five:new Map(),at,d:-1,zone:100,origin:110,tolerance:.1,tail5:()=>[]});
 assert.equal(e.touchAt,at+2*M);assert.equal(e.state,'NO_OPPOSITE_AT_TOUCH');
});
