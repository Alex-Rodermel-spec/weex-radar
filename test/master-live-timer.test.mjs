import test from 'node:test';
import assert from 'node:assert/strict';
import {liveMasterObservation,liveMasterReport} from '../lib/master-live-timer.mjs';
const MIN=60000,t=Date.UTC(2026,11,4,8),first=t+MIN;
const receipt={id:'a'.repeat(32),symbol:'BTCUSDT',direction:'LONG',reference:100,sentAt:t+1000};
const barsFor=prices=>prices.map((close,i)=>({time:first+i*MIN,closeTime:first+(i+1)*MIN,open:close,high:close,low:close,close,volume:10}));
test('independent follower recognizes only closed, complete checkpoint; no future candles',()=>{
 const bars=barsFor(Array(5).fill(100.08));
 const args={source:'FOLLOWER',receipt,leaderCount:6,bars};
 assert.equal(liveMasterObservation({...args,now:first+5*MIN}).state,'WATCH');
 const result=liveMasterObservation({...args,now:first+5*MIN+1000});
 assert.equal(result.state,'CANDIDATE');
 assert.equal(result.proposal.delay,5);
 assert.equal(result.proposal.at,first+5*MIN);
 assert.equal(result.fresh,true);
 assert.equal(liveMasterObservation({...args,bars:bars.slice(1),now:first+5*MIN+1000}).state,'MISSING');
 assert.equal(liveMasterObservation({...args,bars:[...bars,bars[0]],now:first+5*MIN+1000}).state,'MISSING');
 assert.equal(liveMasterObservation({...args,leaderCount:5,now:first+5*MIN+1000}).state,'UNKNOWN');
});
test('forecast recovery is independent and short direction is mirrored',()=>{
 const bars=barsFor([...Array(5).fill(99.88),...Array(5).fill(99.95)]);
 const now=first+10*MIN+1000;
 const a=liveMasterObservation({source:'FORECAST',receipt,bars,now});
 assert.equal(a.state,'CANDIDATE');assert.equal(a.proposal.delay,10);
 const short=liveMasterObservation({source:'FORECAST',receipt:{...receipt,direction:'SHORT'},bars:barsFor([...Array(5).fill(100.12),...Array(5).fill(100.05)]),now});
 assert.equal(short.proposal.direction,'SHORT');assert.equal(short.proposal.delay,10);
 assert.equal(liveMasterObservation({source:'FOLLOWER',receipt,leaderCount:6,bars:barsFor(Array(5).fill(100.4)),now:first+5*MIN+1000}).state,'EXPIRED');
});
test('router produces observation only, no phone or orders, and retains independent decisions',()=>{
 const now=first+5*MIN+1000;
 const x=liveMasterObservation({source:'FOLLOWER',receipt,leaderCount:6,bars:barsFor(Array(5).fill(100.08)),now});
 const a=liveMasterReport({observations:[{source:'FOLLOWER',...x}],history:{FOLLOWER:true},now});
 assert.equal(a.freshCandidates.length,1);assert.equal(a.completeHistory,false);
 assert.equal(a.phoneNotices,0);assert.equal(a.ordersSent,0);assert.equal(a.readyForPromotion,false);
 const radar={id:'RADAR|b',source:'RADAR',symbol:'BTCUSDT',direction:'SHORT',at:now-2*MIN,delay:0};
 const b=liveMasterReport({radarProposals:[radar],observations:[{source:'FOLLOWER',...x}],history:{RADAR:true,FORECAST:true,FOLLOWER:true},now});
 assert.equal(b.freshCandidates.length,0);assert.equal(b.routingCounts.conflictingActiveScenario,1);
});
