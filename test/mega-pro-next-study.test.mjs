import test from 'node:test';
import assert from 'node:assert/strict';
import {compareNext} from '../lib/mega-pro-next-study.mjs';
const m=60000,t=Date.UTC(2026,11,6), opts={baselineId:'frozen-base',candidateId:'frozen-next',now:t+60*m};
const row=(arm,anchor=t,extra={})=>({arm,policyId:arm==='baseline'?opts.baselineId:opts.candidateId,
 symbol:'BTCUSDT',anchor,horizon:5,observedAt:anchor+m,completedAt:anchor+7*m,
 state:'ENTERED',side:'LONG',entryAt:anchor+2*m,netBps:-30,costBps:26,maeBps:40,mfeBps:15,...extra});
test('paired comparison counts skips as zero exposure, not winning trades',()=>{
 const r=compareNext([row('baseline'),row('candidate',t,{state:'SKIPPED'})],opts);
 assert.equal(r.horizons[5].pairs,1);assert.equal(r.horizons[5].candidate.entered,0);
 assert.equal(r.horizons[5].candidate.meanNetPerTradeBps,null);
 assert.equal(r.horizons[5].pairedDeltaNetBps,30);assert.equal(r.readyForPromotion,false);
});
test('excludes missing, duplicate, future, mismatched and unpaired data',()=>{
 const r=compareNext([row('baseline'),row('baseline'),row('candidate'),
 row('baseline',t+10*m),row('candidate',t+10*m,{state:'MISSING'}),
 row('baseline',t+20*m),row('candidate',t+30*m,{policyId:'wrong'}),
 row('candidate',t+40*m,{entryAt:t+39*m})],opts);
 assert.equal(r.horizons[5].pairs,0);assert.equal(r.counts.duplicate,1);
 assert.equal(r.counts.missing,1);assert.equal(r.counts.unpaired,1);assert.equal(r.counts.invalid,2);
});
test('does not count overlapping windows twice per symbol',()=>{
 const r=compareNext([row('baseline'),row('candidate'),row('baseline',t+m),row('candidate',t+m),
 row('baseline',t+10*m),row('candidate',t+10*m,{netBps:10})],opts);
 assert.equal(r.horizons[5].pairs,2);assert.equal(r.counts.overlapExcluded,1);
 assert.equal(r.horizons[5].pairedDeltaNetBps,20);
 assert.equal(r.horizons[5].sufficientCountOnly,false);assert.equal(r.ordersSent,0);
});
