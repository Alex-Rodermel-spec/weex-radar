import test from 'node:test';
import assert from 'node:assert/strict';
import {unifiedRoutes,stepUnifiedPolicy,unifiedPolicySummary,advancePolicy,monitorPolicy,ARMS,policyMetrics} from '../lib/unified-entry-policy.mjs';
import {memoryPairDiagnostic} from '../lib/market-memory.mjs';
const M=60000,DAY=1440*M,T=Date.parse('2026-12-11T18:00:00Z'),key='CRYPTO_LONG';
const proposal=(opts={})=>({id:'r1',symbol:'BTCUSDT',source:'WEDGE',direction:'LONG',at:T,decisionAt:T+1000,entryAt:T+2*M,sessionPreference:'IN_MODEL_SESSION',choch:true,pressure:true,book:true,fib:{30:'UNKNOWN'},receipts:{FORECAST:'ALIGNED',FOLLOWER:'NO_RECENT_RECEIPT'},...opts});
test('non-Fibonacci route accepts structural evidence independently; conflicts block it, missing news does not imply direction',()=>{
 const p={session:true,arms:{STRUCTURE_PRESSURE:true,FLOW:true,MASTER:false},receiptSources:[],receipts:{},discoveryIds:[]};
 const q=unifiedRoutes(p);
 assert.equal(q.BALANCED,true);assert.equal(q.STRUCTURE_FLOW,true);assert.equal(q.FIB_MASTER,false);assert.equal(q.ALL_THREE,false);assert.equal(q.BALANCED_NEWS_CONTEXT,false);
 assert.equal(unifiedRoutes({...p,receiptConflict:true}).BALANCED,false);
 assert.equal(unifiedRoutes({...p,discoveryIds:['x']}).BALANCED_NEWS_CONTEXT,true);
 assert.equal(unifiedRoutes({...p,receiptSources:['RADAR'],receipts:{FORECAST:'ALIGNED',FOLLOWER:'ALIGNED'}}).ALL_THREE,true);
});
test('fresh closed future bars are measured once; no paper or live promotion from one result',()=>{
 const input={slot:T,observedAt:T+1000,rows:[proposal(),proposal({id:'r2',source:'RETEST'})]};
 const a=stepUnifiedPolicy(null,[input],[],T,T+2000);
 assert.equal(a.pending.length,1);assert.equal(a.pending[0].routes.BALANCED,true);
 const bars=Array.from({length:15},(_,i)=>({t:T+(2+i)*M,o:100,h:102,l:100,c:102}));
 const b=stepUnifiedPolicy(a,[input],[{symbol:'BTCUSDT',closedBars:bars}],T+17*M,T+17*M);
 assert.equal(b.pending.length,0);assert.equal(policyMetrics(b,key,0,'BALANCED').trades,1);assert.equal(policyMetrics(b,key,0,'FIB_MASTER').trades,0);
 const c=unifiedPolicySummary(b,T+17*M);assert.equal(c.livePromotion,false);assert.equal(c.preview.length,0);
});
function day(expected,base,selected){const z=Object.fromEntries(ARMS.map(k=>[k,[0,0,0,0,0,0]]));z.D0=base;z.BALANCED=selected;return {[key]:{expected,measured:expected,arms:z}};}
test('train freeze, independent holdout selection and monitored paper rollback',()=>{
 const s=stepUnifiedPolicy(null,[],[],T,T);
 for(let i=0;i<3;i++){s.days[i+'_0']=day(40,[40,-1000,-1400,800,30,4],[40,2000,1600,400,20,30]);}
 advancePolicy(s,1,T+7*DAY);assert.equal(s.frozen[key],'BALANCED');assert.equal(s.selected[key],undefined);
 for(let i=0;i<3;i++){s.days[i+'_1']=day(25,[25,-500,-750,500,30,4],[25,1000,750,250,20,20]);}
 advancePolicy(s,2,T+14*DAY);assert.equal(s.selected[key],'BALANCED');s.stage=2;
 for(let i=0;i<2;i++)s.days[i+'_2']=day(20,[20,0,-200,400,30,10],[20,-400,-600,200,20,2]);
 monitorPolicy(s,T+16*DAY);assert.equal(s.selected[key],null);assert.equal(s.decisions[key].state,'PAPER_ROLLBACK');assert.equal(unifiedPolicySummary(s,T+16*DAY).livePromotion,false);
});
test('wide book with no volume inside fixed band stays price-only',()=>{
 const now=T+1000,klines={receivedAt:now,raw:[[T,'0.0062','0.0062','0.0062','0.0062','100',T+M-1,0,0,'50']]};
 const depth={receivedAt:now,requestMs:100,raw:{lastUpdateId:1,bids:[['0.00617','1']],asks:[['0.00623','1']]}};
 const v=memoryPairDiagnostic('JPYUSDT',klines,depth,now);
 assert.equal(v.reason,'BOOK_NO_VOLUME_IN_BAND');assert.equal(v.price.source,'WEEX_PRICE_ONLY');assert.ok(v.spreadBps>90);
});
