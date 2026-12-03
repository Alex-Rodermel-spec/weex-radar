import test from 'node:test';
import assert from 'node:assert/strict';
import {compareFollowerPriority,compareFollowerQuiet,followerAmplitudeClass,summarizeFollowerAmplitude,FOLLOWER_AMPLITUDE_POLICY} from '../lib/v110-follower-amplitude.mjs';
const START=FOLLOWER_AMPLITUDE_POLICY.forwardStart;
const M=60000;
const row=(symbol,range,body,lead='SAME_WINDOW_OR_WEAK_PRIOR_LEAD',move=0,at=START)=>({
 id:symbol+'-'+at, symbol,direction:'LONG',fiveClosedAt:at,
 frozenAt:at,leaderCount:6,local5mBodyBps:body,preMove15mBps:0,
 recent15mRangeBps:range,leadTimeEvidence:lead,
 horizons:Object.fromEntries([5,10,15].map(h=>[h,{status:'OBSERVED',signedBps:move}]))
});
test('prior lead and actual historical amplitude take priority, never coin name or future outcome',()=>{
 const trx=row('TRXUSDT',12,0,'SAME_WINDOW_OR_WEAK_PRIOR_LEAD',-10);
 const algo=row('ALGOUSDT',80,3,'SAME_WINDOW_OR_WEAK_PRIOR_LEAD',60);
 const eth=row('ETHUSDT',60,4,'EARLIER_LEADERS_WITH_QUIET_FOLLOWER',-40);
 assert.equal([trx,algo,eth].sort(compareFollowerQuiet)[0].symbol,'TRXUSDT');
 assert.deepEqual([trx,algo,eth].sort(compareFollowerPriority).map(r=>r.symbol),['ETHUSDT','ALGOUSDT','TRXUSDT']);
 assert.equal(followerAmplitudeClass(trx),'UNDER_50_BPS');
 assert.equal(followerAmplitudeClass(algo),'AT_LEAST_50_BPS');
 assert.equal(followerAmplitudeClass({recent15mRangeBps:null}),'UNKNOWN');
 assert.equal(followerAmplitudeClass({recent15mRangeBps:-1}),'UNKNOWN');
 assert.equal(compareFollowerPriority({...algo,horizons:trx.horizons},trx),compareFollowerPriority(algo,trx));
});
test('matched prospective ranking excludes historical rows, missing range, unmatured and incomplete cohorts',()=>{
 const a=row('TRXUSDT',12,0,'SAME_WINDOW_OR_WEAK_PRIOR_LEAD',-10);
 const b=row('ALGOUSDT',80,3,'EARLIER_LEADERS_WITH_QUIET_FOLLOWER',60);
 const prior=row('ETHUSDT',100,1,'EARLIER_LEADERS_WITH_QUIET_FOLLOWER',100,START-M);
 const partialA=row('TRXUSDT',10,0,'SAME_WINDOW_OR_WEAK_PRIOR_LEAD',0,START+5*M);
 const partialB=row('SOLUSDT',100,2,'EARLIER_LEADERS_WITH_QUIET_FOLLOWER',60,START+5*M);
 partialB.horizons[15]={status:'NO_DATA',signedBps:null};
 const missing=row('BTCUSDT',null,0,'EARLIER_LEADERS_WITH_QUIET_FOLLOWER',60);
 const pending=row('BNBUSDT',80,1,'EARLIER_LEADERS_WITH_QUIET_FOLLOWER',60,START+60*M);
 const s=summarizeFollowerAmplitude([a,b,prior,partialA,partialB,missing,pending],START+30*M);
 assert.equal(s.forwardQualified,4);assert.equal(s.matchedCohorts,1);
 assert.equal(s.oldQuietFirst.strong,0);assert.equal(s.priorLeadAmplitudeFirst.strong,1);
 assert.equal(s.priorLeadAmplitudeFirst.strongPct,null);
 assert.equal(s.sameSelection,0);assert.equal(s.bySymbol.TRXUSDT.total,2);
 assert.equal(s.policy.accuracyProven,false);
});
