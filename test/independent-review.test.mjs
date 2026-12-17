import test from 'node:test';
import assert from 'node:assert/strict';
import {contractRates,fundingRates,collectCostReference,costView,stepIndependent,independentView,checkSettlements} from '../lib/independent-review.mjs';
const M=60000,T=1797015060000;
const contract={symbol:'ETHUSDT',apiMakerFeeRate:'0.0002',apiTakerFeeRate:'0.0008',makerFeeRate:0,takerFeeRate:'0.001',maxLeverage:100,minOrderSize:.01};
const fund={symbol:'ETHUSDT',time:T,nextFundingTime:T+60*M,markPrice:'1446',forecastFundingRate:'-0.0001',lastFundingRate:'0.0002'};
test('public fees and funding are separate and missing fields never become zero',async()=>{
 const c=contractRates({symbols:[contract,{symbol:'BTCUSDT',apiTakerFeeRate:''}]},T);
 assert.equal(c.BTCUSDT.apiTaker,null);assert.equal(c.ETHUSDT.apiTaker,.0008);
 assert.equal(fundingRates([fund],T).ETHUSDT.forecast,-.0001);
 const calls=[];const f=async url=>{calls.push(url);return new Response(JSON.stringify(url.endsWith('exchangeInfo')?{symbols:[contract]}:[fund]));};
 const s=await collectCostReference(null,T,()=>T,f);assert.equal(calls.length,2);
 const e=costView(s,T).contracts.find(x=>x.symbol==='ETHUSDT');assert.equal(e.apiTakerBps,8);assert.equal(e.manualTakerBps,10);assert.equal(e.fundingForecastBps,-1);
 await collectCostReference(s,T+M,()=>T+M,f);assert.equal(calls.length,2);
 assert.equal(costView(s,T+121*M).contracts.find(x=>x.symbol==='ETHUSDT').apiTakerBps,null);
});
const hist={symbol:'ETHUSDT',direction:'LONG',signalAt:T-M,entryAt:T,exitAt:T+5*M,entryPrice:100,exitPrice:100.1,netEur:-.16,modeledCostEur:.26,notionalEur:100,reason:'STOP'};
const trial={accounts:[{leverage:20,history:[hist]},{leverage:50,history:[hist]}]};
const bars=Array.from({length:35},(_,i)=>({t:T+i*M,o:100,h:102,l:99,c:101}));
test('one distinct signal, two account outcomes, fixed horizons and no mutation',()=>{
 const orig=JSON.stringify(trial),s=stepIndependent(null,trial,null,[{symbol:'ETHUSDT',closedBars:bars}],T+15*M,T+15*M);
 const v=independentView(s,T+15*M);assert.equal(v.uniqueSignals,1);assert.equal(v.closedAccounts,2);assert.equal(v.horizons[2].n,1);assert.ok(Math.abs(v.horizons[2].meanGrossBps-100)<1e-8);assert.equal(v.exits[0].costDrag,1);assert.equal(JSON.stringify(trial),orig);
});
test('news reaction cannot use pre-observation bars; duplicate polls do not multiply counts',()=>{
 const event={id:'a',firstSeenAt:T,symbols:['ETHUSDT'],sourceKind:'OFFICIAL_FEED'};
 const s=stepIndependent(null,null,{events:[event]},[],T,T);assert.equal(s.newsPending[0].first,T+M);
 const v=stepIndependent(s,null,{events:[event]},[{symbol:'ETHUSDT',closedBars:bars}],T+31*M,T+31*M);
 assert.equal(v.newsPending.length,0);assert.equal(independentView(v,T+31*M).newsResults.length,5);assert.equal(independentView(v,T+31*M).newsResults[0].measured,1);
});
test('funding query records explicit boundary ambiguity and no fabricated zero on failure',async()=>{
 const s=stepIndependent(null,trial,null,[],T+5*M,T+5*M),slot=Math.ceil((T+5*M)/(5*M))*5*M;
 await checkSettlements(s,trial,slot,async()=>new Response(JSON.stringify([{symbol:'ETHUSDT',fundingTime:T+4*M,fundingRate:'.0001',markPrice:'100'}])));
 const f=independentView(s,slot).fundingHistory[0];assert.equal(f.status,'PUBLIC_HISTORY');assert.equal(f.accounts[0].estimatedFundingEur,null);assert.equal(f.accounts[0].boundaryAmbiguous,true);
});


test('news impact paired control is prospective, same symbol, and not duplicated by another headline',()=>{
 const past=Array.from({length:30},(_,j)=>({t:T+(j-30)*M,o:100,h:102,l:99,c:100.5}));
 const events=['a','b'].map(id=>({id,firstSeenAt:T,symbols:['ETHUSDT'],sourceKind:'MEDIA_DISCOVERY'}));
 const first=stepIndependent(null,null,{events},[{symbol:'ETHUSDT',closedBars:past}],T,T);
 assert.equal(first.newsPending.length,2);
 assert.equal(first.newsPending.filter(x=>x.preControl!==null).length,1);
 const later=stepIndependent(first,null,null,[{symbol:'ETHUSDT',closedBars:bars}],T+31*M,T+31*M);
 const r=independentView(later,T+31*M).newsResults.find(x=>x.key==='MEDIA_UNVERIFIED/30');
 assert.equal(r.measured,2);assert.equal(r.pairedControls,1);
 assert.ok(Math.abs(r.meanPreAbsBps-50)<1e-8);assert.ok(Math.abs(r.meanPostAbsPairedBps-100)<1e-8);assert.ok(Math.abs(r.meanExcessAbsBps-50)<1e-8);
});


test('empty public funding history is unverified, including existing checkpoints',async()=>{
 const s=stepIndependent(null,trial,null,[],T+5*M,T+5*M),slot=Math.ceil((T+5*M)/(5*M))*5*M;
 await checkSettlements(s,trial,slot,async()=>new Response('[]'));
 const check=r=>{const f=independentView(r,slot).fundingHistory[0];assert.equal(f.status,'EMPTY_UNVERIFIED');assert.ok(f.accounts.every(a=>a.estimatedFundingEur===null));};
 check(s);Object.values(s.signals)[0].funding.state='PUBLIC_HISTORY';check(s);
});
