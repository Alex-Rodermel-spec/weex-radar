import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateFollowerEvidence as evaluate} from '../lib/v110-follower-evidence.mjs';
const DAY=86400000,MIN=60000,START=Date.UTC(2026,10,1),NOW=START+10*DAY;
const leaders=['BTCUSDT','ETHUSDT','SOLUSDT','XRPUSDT','BNBUSDT','ADAUSDT'];
function rows(){
 const out=[];
 for(let d=0;d<10;d++)for(let i=0;i<4;i++){
  const t=START+d*DAY+(i+1)*60*MIN;
  for(const symbol of ['TRXUSDT','HYPEUSDT']){
   const good=symbol==='HYPEUSDT';
   out.push({symbol,direction:'LONG',frozenAt:t+1000,fiveClosedAt:t,
    leaderSymbols:leaders,leaderCount:6,local5mBodyBps:good?3:0,
    preMove15mBps:1,leadTimeEvidence:'EARLIER_LEADERS_WITH_QUIET_FOLLOWER',
    horizons:Object.fromEntries([5,10,15].map(h=>[h,{status:'OBSERVED',
     signedBps:good&&h>=10?65:0}]))});
  }
 }
 return out;
}
test('historical leader evidence picks proven magnitude, not the quietest coin',()=>{
 const r=evaluate(rows(),NOW);
 assert.equal(r.status,'HISTORICAL_SCREEN_ONLY');
 assert.equal(r.evidenceSelected.n,12);
 assert.equal(r.evidenceSelected.strong,12);
 assert.equal(r.evidenceSelected.exactCheckpoint,12);
 assert.equal(r.matchedOldPolicy.strong,0);
 assert.equal(r.phoneDeliveryApproved,false);
 assert.equal(r.ordersSent,0);
});
test('unproven or missing temporal context produces no selections',()=>{
 const a=rows().map(r=>({...r,leadTimeEvidence:'UNKNOWN_PREVIOUS_BAR'}));
 assert.equal(evaluate(a,NOW).evidenceSelected.n,0);
 const b=rows().map(r=>({...r,horizons:{...r.horizons,15:{status:'PENDING',signedBps:null}}}));
 assert.equal(evaluate(b,NOW).status,'INSUFFICIENT_DAYS');
});
test('future holdout labels cannot change which historical evidence gets selected',()=>{
 const a=rows();
 const b=a.map(r=>r.frozenAt>=START+7*DAY?{...r,horizons:Object.fromEntries([5,10,15].map(h=>[h,{status:'OBSERVED',signedBps:-65}]))}:r);
 assert.equal(evaluate(a,NOW).evidenceSelected.n,evaluate(b,NOW).evidenceSelected.n);
 assert.equal(evaluate(b,NOW).evidenceSelected.strong,0);
});
