import test from 'node:test';import assert from 'node:assert/strict';
import {spotClosedBars,spotAbsorption,spotRetest,battleZone,verifiedPoc,summarizeSpotStudy,stepSpotStudy} from '../lib/spot-absorption-study.mjs';
const M=60000,at=1800000000000;
const candle=(t,m,{o=100,h=101,l=99,c=100,v=10,q=1000,b=5,bq=500,n=2}={})=>[t,o,h,l,c,v,t+m*M-1,q,n,b,bq,0];
test('Spot signed quote delta, closed candles, duplicate and gap rejection',()=>{
 const t=at-5*M,a=candle(t,5,{bq:700});const x=spotClosedBars([a,candle(at,5)],5,at);assert.equal(x.length,1);assert.equal(x[0].delta,400);assert.equal(spotClosedBars([a,a],5,at).length,0);
});
test('absorption uses previous 48 bars and rejection wick; retest requires subsequent delta shift',()=>{
 const end=Math.floor(at/(15*M))*15*M,raw=Array.from({length:53},(_,i)=>candle(end-(53-i)*15*M,15,{q:1000+i%3*20,bq:500+i%5*10}));
 raw[52]=candle(end-15*M,15,{o:100,h:102,l:90,c:101,v:50,q:5000,bq:100});
 const a=spotClosedBars(raw,15,end);assert.equal(spotAbsorption(a).d,1);
 const later=end+10*M,rs=Array.from({length:14},(_,i)=>candle(later-(14-i)*5*M,5,{o:91,h:94,l:90,c:91,bq:400}));rs[13]=candle(end+5*M,5,{o:90.2,h:94,l:90,c:93,bq:750});
 const five=spotClosedBars(rs,5,later);assert.equal(spotRetest(a,five).d,1);assert.equal(spotRetest(a,five.slice(0,-1)).d,0);
});
test('POC requires actual trade reconciliation and never rounds cheap coins to zero',()=>{
 const b={t:at,end:at+240*M,l:.01,h:.03,v:5,q:.08,n:3};
 const a=[{a:1,f:1,l:2,T:at,p:'.01',q:'2',m:true},{a:2,f:3,l:3,T:at+100,p:'.02',q:'3',m:false}];
 assert.equal(verifiedPoc(a,b).poc,.02);assert.equal(verifiedPoc(a.slice(0,1),b).poc,null);assert.equal(verifiedPoc([a[0],{...a[1],a:3}],b).state,'TRADE_GAP_OR_INVALID');
});
test('H4 peak uses prior 30 closed candles; insufficient input is unknown',()=>{
 const a=Array.from({length:31},(_,i)=>({v:i===30?50:10,t:i}));assert.equal(battleZone(a).t,30);assert.equal(battleZone(a.slice(0,30)),null);assert.equal(summarizeSpotStudy({},at).state,'INCOMPLETE_CLOSED_HISTORY');
});
test('matched study only freezes a future candidate, no portfolio changes or missing-as-rejection',()=>{
 const p={id:'a',symbol:'BTCUSDT',key:'CRYPTO/LONG',d:1,first:at+2*M,checkFrom:at,observedAt:at+1000,level:100,stop:98,take1:102,target:104,cost:30};
 const o={symbol:p.symbol,state:'OBSERVED',deltaShare5:.2,cvd1hQuote:20,retest:{state:'NO_RETEST',d:0},absorption:{d:0},battle:{poc:{state:'NOT_COLLECTED'}}};
 const s=stepSpotStudy(null,o,{pending:[p]},[],at,at+2000);assert.equal(s.pending.length,1);assert.equal(s.pending[0].arms.H4_POC,null);
 const next=stepSpotStudy(s,null,{pending:[]},[],at+35*M,at+35*M+1000);assert.equal(next.cohorts[p.key].H4_POC.missing,1);assert.equal(next.cohorts[p.key].SPOT_DELTA.n,0);assert.equal(next.pending.length,0);
});
