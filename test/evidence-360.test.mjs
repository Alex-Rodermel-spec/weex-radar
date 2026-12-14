import test from 'node:test';import assert from 'node:assert/strict';
import {scannerEvidence,scannerView,readScannerEvidence,archiveLedger,fundingEstimate,ledgerEvidence} from '../lib/evidence-360.mjs';
import {scenarioPivots} from '../lib/video-scenario-study.mjs';
import {stepFibZones} from '../lib/fib-context.mjs';
const M=60000,t=1800000000000;
test('zero candidates distinct from no scanner evidence; follower is 16 crypto',()=>{
 const v=scannerEvidence(200,{signals:0,independentForecast:{scanned:31,available:30,eligible:0,leaderFollowerResearch:{validCrypto:16,candidateCount:0}}},{total:31,weex:31,unavailable:0},t);
 assert.equal(v.sources.RADAR.state,'FULL');assert.equal(v.sources.FORECAST.state,'PARTIAL');assert.equal(v.sources.FOLLOWER.expected,16);assert.equal(v.sources.FOLLOWER.state,'FULL');
 assert.equal(scannerEvidence(503,{},null,t).sources.RADAR.state,'UNKNOWN');assert.equal(scannerView(v,t+16*M).state,'STALE');
});
test('archive exact readback, no mutation or deletion',async()=>{
 const p={slot:t,startAt:t-M,state:'MODEL_RUNNING',balance:250,history:[{id:'one'}],positions:[],pending:[]};
 const before=JSON.stringify(p),store=new Map(),write=async(k,v)=>store.set(k,v),read=async(k)=>({stream:new Response(store.get(k)).body});
 const a=await archiveLedger(p,null,t,{read,write});assert.equal(a.state,'READBACK_VERIFIED');assert.equal(a.verifiedCount,1);assert.equal(JSON.stringify(p),before);assert.equal(a.independentBackup,false);
 const b=await archiveLedger(p,null,t,{write,read:async()=>({stream:new Response('wrong').body})});assert.equal(b.state,'READBACK_MISMATCH');
});
test('funding empty or ambiguous never assumed zero; signed estimates separate',()=>{
 const h={symbol:'BTCUSDT',direction:'LONG',notional:100,entryPrice:100,entryAt:t,exitAt:t+30*M};
 const x={symbol:h.symbol,fundingTime:t+5*M,fundingRate:.001,markPrice:100};
 assert.equal(fundingEstimate(h,[]).state,'EMPTY_UNVERIFIED');
 assert.equal(fundingEstimate(h,[{...x,fundingTime:t}]).state,'BOUNDARY_AMBIGUOUS');
 assert.equal(fundingEstimate(h,[x,x]).state,'INVALID_RESPONSE');assert.equal(fundingEstimate(h,[x]).estimatedFundingUSD,-.1);
 assert.equal(fundingEstimate({...h,direction:'SHORT'},[x]).estimatedFundingUSD,.1);
});
test('pivot is not visible until both right-side bars close; Fib cannot touch before arming',()=>{
 const dt=5*M,base=t,bs=[100,101,110,102,101].map((h,i)=>({t:base+i*dt,o:99,h,l:98,c:99,v:10,b:5}));
 assert.equal(scenarioPivots(bs,5,base+5*dt-1).length,0);
 const high=scenarioPivots(bs,5,base+5*dt).find(x=>x.kind==='H');assert.equal(high.t,base+2*dt);assert.equal(high.confirmedAt,base+5*dt);
 const at=t+M,ctx={30:{d:1,origin:90,extreme:110,fib:[98,102],confirmedAt:at}};
 const row={live:{time:at},closedBars:[{t:at-M,o:105,h:106,l:99,c:105}]};
 const first=stepFibZones(null,ctx,row);assert.equal(first[30].touchAt,null);assert.equal(first[30].armedAt,at);
 const next=stepFibZones(first,ctx,{live:{time:at+M},closedBars:[{t:at,o:105,h:106,l:99,c:101}]});assert.equal(next[30].touchAt,at+M);
});

test('reuse heartbeat only when genuine matching time and reachable; never invent fresh sample',()=>{const v=scannerEvidence(200,{},null,t);assert.equal(readScannerEvidence(null,{reachable:true,last:{at:t,scanner:v}},t+M),v);assert.equal(readScannerEvidence(null,{reachable:true,last:{at:t+1,scanner:v}},t+M),null);assert.equal(readScannerEvidence(v,{reachable:false},t+M),v);});
