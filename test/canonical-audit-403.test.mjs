import test from 'node:test';
import assert from 'node:assert/strict';
import {begin403,compare403,newsContext403,freeze403,settle403,trackRefusal403,observe403,audit403View,audit403Train,ARMS403} from '../lib/canonical-audit-403.mjs';
import {stepCanonicalTiming} from '../lib/canonical-timing.mjs';
const M=60000,DAY=1440*M,T=1800000000000;
const q={id:'a',symbol:'BTCUSDT',d:1,first:T+M,level:100,stop:99,target:103,cost:30};
const v=(entry=100,netRR=2)=>({status:'MEASURED',entry,entryAt:T+M,netRR,netBps:20,stressBps:10});
const meta={atr:60,atrCost:1.3,phase:'TRAIN',news:'UNKNOWN',lineage:'NO_TRACKED_SOURCE',refusal:null};
test('403 matched filter ablations retain positive target and risk constraints',()=>{
 const raw={DELAY_0:v(100.12),DELAY_5:v(),DELAY_10:{skipped:true},RETEST_5:v()};
 const r=compare403(q,meta,raw);
 assert.equal(r.FULL.skipped,true);assert.equal(r.WITHOUT_CHASE8.netBps,20);
 assert.equal(r.ATR_CHASE.netBps,20);assert.equal(r.DELAY5_RR1.netBps,20);
 assert.equal(r.DELAY10_RR1.skipped,true);assert.equal(r.DELAY15_RR1,null);
 const low=compare403(q,meta,{DELAY_0:v(100,.8)});
 assert.equal(low.FULL.skipped,true);assert.equal(low.WITHOUT_RR1.netBps,20);
 assert.equal(compare403({...q,target:100.1},meta,{DELAY_0:v()}).WITHOUT_RR1.skipped,true);
 assert.equal(compare403({...q,stop:97},meta,{DELAY_0:v()}).WITHOUT_RR1.skipped,true);
});
test('403 missing and skipped distinct; missing ATR does not fabricate baseline',()=>{
 const r=compare403(q,{...meta,atr:null},{DELAY_0:v()});
 assert.equal(r.FULL,null);assert.equal(r.WITHOUT_ATR.netBps,20);
 const s=begin403(null,T);s.pending.a={...meta,atr:null};trackRefusal403(s,'a','LOW_FILL_NET_RR');
 settle403(s,q,{DELAY_0:v()});assert.deepEqual(s.cells['TRAIN/BTCUSDT/LONG'].FULL,[1,0,0,1,0,0,0]);
 assert.deepEqual(s.cells['TRAIN/BTCUSDT/LONG'].WITHOUT_ATR,[1,1,0,0,20,10,1]);
 assert.equal(s.refusals['TRAIN/CRYPTO/LONG/LOW_FILL_NET_RR'][1],1);assert.equal(Object.keys(s.pending).length,0);
 assert.equal(Object.keys(s.cells['TRAIN/BTCUSDT/LONG']).length,ARMS403.length);
});
test('403 news as-of discovery only, and no fabricated complete coverage',()=>{
 const n={policy:'weex-news-memory-v1',state:'PARTIAL',checkedAt:T,events:[{firstSeenAt:T+1,symbols:['BTCUSDT']}]};
 assert.equal(newsContext403(n,'BTCUSDT',T),'NO_MATCH_OBSERVED_FEED');
 assert.equal(newsContext403(n,'BTCUSDT',T+1),'MATCHED_RECENT_DISCOVERY');
 assert.equal(newsContext403(n,'ETHUSDT',T+1),'NO_MATCH_OBSERVED_FEED');
 assert.equal(newsContext403(n,'BTCUSDT',T+26*M),'UNKNOWN');
});
test('403 non-overlapping strong movements and unknown receipt coverage',()=>{
 const t=Math.floor(T/(30*M))*30*M,s=begin403(null,t);
 const bars=Array.from({length:30},(_,i)=>({t:t+i*M,o:100,h:102,l:99,c:i===29?101:100}));
 const rows=new Map([['BTCUSDT',{closedBars:bars}]]);
 for(let i=0;i<30;i++)observe403(s,rows,null,null,t+i*M,t+i*M+1);
 observe403(s,rows,null,null,t+30*M,t+30*M+1);
 assert.deepEqual(s.moves['TRAIN/BTCUSDT/LONG'],[1,1,0,0,0,1]);
 assert.equal(s.moveMissing['TRAIN/ETHUSDT'],1);assert.equal(s.recentMoves[0].state,'RECEIPT_COVERAGE_UNKNOWN');
});
test('403 TRAIN brief excludes holdout and does not change canonical state',()=>{
 const s=begin403(null,T);s.slot=T;s.cells={'TRAIN/BTCUSDT/LONG':{RR1:[10,5,5,0,15,5,3]},'HOLDOUT/BTCUSDT/LONG':{RR1:[100,100,0,0,10000,10000,100]}};
 assert.deepEqual(audit403Train(s,T).rows,[['LONG/RR1',10,5,5,0,15,5,3]]);
 assert.equal(audit403Train({...s,slot:T+7*DAY},T+7*DAY),null);
 const a=stepCanonicalTiming(null,null,[],T,T+1),b=stepCanonicalTiming(null,null,[],T,T+1,null,{enable403:true});delete b.audit403;
 assert.deepEqual(a,b);assert.equal(audit403View(s).automaticPromotion,false);
});
test('403 freeze boundary is excluded before knowing outcome',()=>{
 const s=begin403(null,T);freeze403(s,{...q,first:T+7*DAY-M},{sources:[]},null,null,T,T+1,null,null);
 assert.equal(s.boundary,1);assert.deepEqual(s.pending,{});
});
