import test from 'node:test';
import assert from 'node:assert/strict';
import {receiptAgreement,newsAgreement,buildUnifiedStudy} from '../lib/unified-structure-study.mjs';
const M=60000,t=1800000000000;
test('receipt history is unknown rather than confirmation; future receipts rejected',()=>{
 const observations=[{source:'FORECAST',receipt:{symbol:'BTCUSDT',direction:'LONG',sentAt:t+1}},{source:'FOLLOWER',receipt:{symbol:'BTCUSDT',direction:'SHORT',sentAt:t-M}}];
 assert.deepEqual(receiptAgreement(observations,{FORECAST:true,FOLLOWER:true},'BTCUSDT','LONG',t),{FORECAST:'NO_RECENT_RECEIPT',FOLLOWER:'CONFLICT'});
 assert.equal(newsAgreement(null,'BTCUSDT','LONG',t),'UNKNOWN');
});
test('frozen real memory proposal joins causal sources, not permission',()=>{
 const b={slot:t,completedAt:t+2000,rows:[{symbol:'BTCUSDT',at:t+1000,wedge:{frames:{3:{break:{id:'w',d:1,confirmedAt:t,choch:true,pressure:false}}}},fib:{30:{slot:t,state:'TOUCHED',d:1}}}]};
 const r=buildUnifiedStudy({batch:b,master:{history:{FORECAST:true,FOLLOWER:false}},observations:[],now:t+3000});
 assert.equal(r.length,1);assert.equal(r[0].fib[30],'TOUCH_ALIGNED');assert.equal(r[0].receipts.FOLLOWER,'UNKNOWN');assert.equal(r[0].notTrade,true);assert.equal(buildUnifiedStudy({batch:b,now:t+1000}).length,0);
});
