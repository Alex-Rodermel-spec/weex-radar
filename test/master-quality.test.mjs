import test from 'node:test';import assert from 'node:assert/strict';
import {consolidateMaster,evaluateMaster,stepMasterLedger,qualification} from '../lib/master-quality.mjs';
const M=60000,t=1800000000000;
const proposal=(symbol='BTCUSDT',direction='LONG',id='a')=>({symbol,direction,id,source:'WEDGE',at:t,decisionAt:t+1000,entryAt:t+2*M,choch:true,pressure:true,fib:{30:'TOUCH_ALIGNED'},book:true,receipts:{FORECAST:'ALIGNED',FOLLOWER:'UNKNOWN'},news:'UNKNOWN',sessionPreference:'IN_MODEL_SESSION'});
const input=rows=>({slot:t,observedAt:t+1000,rows});
test('one candidate per symbol, conflict blocked, missing news not positive',()=>{
 const r=consolidateMaster(input([proposal(),proposal('BTCUSDT','LONG','b'),proposal('ETHUSDT','LONG','c'),proposal('ETHUSDT','SHORT','d')]));
 assert.equal(r.anchors.length,1);assert.deepEqual(r.conflicts,['ETHUSDT']);assert.equal(r.anchors[0].arms.MASTER,true);assert.equal(r.anchors[0].arms.NEWS_ALIGNED,false);
 const q=consolidateMaster(input([{...proposal(),receipts:{FORECAST:'UNKNOWN',FOLLOWER:'UNKNOWN'}}]));
 assert.equal(q.anchors[0].arms.MASTER,false);
});
test('frozen event is measured only on common complete horizon, no duplicate entries',()=>{
 const v=input([proposal()]),s=stepMasterLedger(null,[v],[],t);assert.equal(s.pending.length,1);
 const first=s.pending[0].first,bars=Array.from({length:30},(_,i)=>({t:first+i*M,o:100,h:102,l:99,c:101}));
 assert.equal(evaluateMaster(s.pending[0],bars.slice(1)),null);
 const q=stepMasterLedger(s,[v],[{symbol:'BTCUSDT',closedBars:bars}],first+30*M);
 assert.equal(q.pending.length,0);assert.equal(q.outcomes.length,1);assert.equal(q.outcomes[0].status,'MEASURED');assert.equal(q.outcomes[0].arms.NEWS_ALIGNED.entered,false);assert.ok(Math.abs(q.outcomes[0].arms.BASELINE.netBps-74)<1e-8);assert.equal(q.readyForLivePromotion,false);
});
test('no evidence does not qualify; same training winner required in holdout',()=>{
 assert.equal(qualification({daily:{}},'CRYPTO',t).state,'INSUFFICIENT_QUALIFIED_TRAINING');
 const day=k=>new Date(t-k*86400000).toISOString().slice(0,10);
 const daily={};for(const k of [14,13,12,7,6,5])daily[day(k)]={CRYPTO:{anchors:12,missing:0,arms:{MASTER:{entered:12,positive:10,sum:360,stress:240,paired:180,symbols:['BTCUSDT','ETHUSDT']},BASELINE:{entered:12,positive:8,sum:180,stress:60,paired:0,symbols:['BTCUSDT','ETHUSDT']}}}};
 const r=qualification({daily},'CRYPTO',t);assert.equal(r.state,'RESEARCH_QUALIFIED');assert.equal(r.selected,'MASTER');assert.equal(r.readyForLivePromotion,false);
 daily[day(6)].CRYPTO.arms.MASTER.sum=-1000;assert.equal(qualification({daily},'CRYPTO',t).state,'HOLDOUT_NOT_QUALIFIED');
});
