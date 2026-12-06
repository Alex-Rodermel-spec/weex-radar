import test from 'node:test';
import assert from 'node:assert/strict';
import {detectWedge,wedgeBreak,newsContext,replayWedges} from '../lib/wedge-study.mjs';
const M=60000,t=1800000000000;
const points=[{kind:'HIGH',time:t,price:110,confirmedAt:t+3*M},{kind:'LOW',time:t+M,price:100,confirmedAt:t+4*M},{kind:'HIGH',time:t+6*M,price:113,confirmedAt:t+9*M},{kind:'LOW',time:t+7*M,price:106,confirmedAt:t+10*M}];
test('rising and falling wedges are causal and converge',()=>{
 const at=t+10*M,w=detectWedge(points,at,M);assert.equal(w.kind,'RISING_WEDGE');
 assert.equal(detectWedge(points,at-M,M),null);
 assert.equal(wedgeBreak(w,{t:at,o:111,c:108},at+M,M),true);
 assert.equal(wedgeBreak(w,{t:at,o:111,c:112},at+M,M),false);
 const mirror=points.map(p=>({...p,kind:p.kind==='HIGH'?'LOW':'HIGH',price:220-p.price}));
 assert.equal(detectWedge(mirror,at,M).kind,'FALLING_WEDGE');
});
test('news unavailable differs from neutral; reject future and wrong symbol',()=>{
 const e={symbol:'BTCUSDT',publishedAt:t-M,observedAt:t,direction:-1,source:'source',id:'1'};
 assert.equal(newsContext(null,'BTCUSDT',t).state,'UNAVAILABLE');
 assert.equal(newsContext([e],'BTCUSDT',t-M).state,'NO_MATCHED_EVENT');
 assert.equal(newsContext([e],'ETHUSDT',t).state,'NO_MATCHED_EVENT');
 assert.equal(newsContext([e,e],'BTCUSDT',t).count,1);
 assert.equal(newsContext([e,{...e,id:'2',direction:1}],'BTCUSDT',t).state,'MIXED');
});
test('no historical data yields no trades',()=>{assert.equal(replayWedges('BTCUSDT',[]).events.length,0);});
