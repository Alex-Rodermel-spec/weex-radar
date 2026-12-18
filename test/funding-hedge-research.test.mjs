import test from 'node:test';
import assert from 'node:assert/strict';
import {fundingWindow,candidateFunding,pairSignal,measurePair,stepFundingHedge,hedgeTrainSummary,hedgeView,carryDiagnostics,collectWeexSpotQuotes,HEDGE_POLICY} from '../lib/funding-hedge-research.mjs';
const M=60000,DAY=1440*M,slot=Date.parse('2026-12-18T12:00:00Z'),now=slot+10000;
function reference(next=slot+4*60*M,rate=.001){return {fundingState:'FETCHED',contractState:'FETCHED',funding:Object.fromEntries(['BTCUSDT','ETHUSDT'].map(s=>[s,{at:now,next,forecast:rate,intervalMinutes:480}])),contracts:Object.fromEntries(['BTCUSDT','ETHUSDT'].map(s=>[s,{at:now,apiTaker:.0008}]))};}
const bar=(t,o,c=o)=>({t,o,c,h:Math.max(o,c),l:Math.min(o,c)});
function signalRows(){
 let x=100,y=50;const a=[bar(slot-121*M,x)],b=[bar(slot-121*M,y)];
 for(let i=0;i<120;i++){const u=.002*Math.sin(i*.7)+.0006*Math.cos(i*.2),v=2*u+.0002*Math.cos(i*1.7)+(i>=100?.0006:0),nx=x*Math.exp(u),ny=y*Math.exp(v),t=slot-(120-i)*M;a.push(bar(t,x,nx));b.push(bar(t,y,ny));x=nx;y=ny;}
 return [{symbol:'BTCUSDT',closedBars:a,book:{receivedAt:now,mid:x,spreadBps:2}},{symbol:'ETHUSDT',closedBars:b,book:{receivedAt:now,mid:y,spreadBps:3}}];
}
test('funding risk sign, actual settlement time and uncertainty',()=>{
 const first=slot+M,end=first+30*M,r=reference(slot+10*M);
 assert.equal(fundingWindow(r,'BTCUSDT',1,first,end,now).forecastBps,-10);
 assert.equal(fundingWindow(r,'BTCUSDT',-1,first,end,now).forecastBps,10);
 assert.equal(fundingWindow(reference(),'BTCUSDT',1,first,end,now).state,'NO_SCHEDULED_SETTLEMENT');
 assert.equal(fundingWindow(reference(end),'BTCUSDT',1,first,end,now).state,'BOUNDARY_UNKNOWN');
 assert.equal(fundingWindow(r,'BTCUSDT',1,first,end,now+21*M).state,'UNKNOWN');
});
test('existing candidate diagnostics never add predicted credit to reward or change trade decision',()=>{
 const seed=d=>({id:String(d),symbol:'BTCUSDT',d,observedAt:now,first:slot+M,plan:{rewardBps:30,riskBps:20}});
 const x=candidateFunding({pending:[seed(1),seed(-1)]},reference(slot+10*M),slot,now);
 assert.equal(x[0].horizons[30].adjustedRewardBps,20);
 assert.equal(x[0].horizons[30].adjustedRiskBps,30);
 assert.equal(x[1].horizons[30].adjustedRewardBps,30);
 assert.ok(x.every(x=>x.changesSignal===false));
});
test('causal beta identifies correlated overextension; future and missing bars not used',()=>{
 const [a,b]=signalRows(),p=pairSignal(a,b,slot);assert.ok(p);assert.ok(p.beta>1.8&&p.beta<2.2);assert.ok(p.corr>.8);assert.equal(p.btcSide,1);
 b.closedBars.push(bar(slot,100,10000));assert.deepEqual(pairSignal(a,b,slot),p);b.closedBars.splice(25,1);assert.equal(pairSignal(a,b,slot),null);
});
test('pair uses gross-capital normalized beta allocation, separately compares equal weights and BTC',()=>{
 const p={symbol:'ETHUSDT',beta:2,btcSide:1,first:slot,baseCost:20,altCost:20};
 const rows=[{symbol:'BTCUSDT',closedBars:Array.from({length:30},(_,i)=>bar(slot+i*M,100,i===29?110:100))},{symbol:'ETHUSDT',closedBars:Array.from({length:30},(_,i)=>bar(slot+i*M,50,i===29?60:50))}];
 const v=measurePair(p,rows,30,slot+30*M);
 assert.ok(Math.abs(v.BETA.netBeforeFundingBps+20)<1e-7);
 assert.ok(Math.abs(v.EQUAL.netBeforeFundingBps+520)<1e-7);
 assert.ok(Math.abs(v.BTC_ONLY.netBeforeFundingBps-980)<1e-7);
 assert.equal(measurePair(p,rows,30,slot+29*M),null);
 rows[0].closedBars.splice(1,1);assert.equal(measurePair(p,rows,30,slot+30*M),null);
});
test('observer uses existing data and never allocates real orders; future settlement excludes pair candidate',()=>{
 const rows=signalRows(),data={rows,costReference:reference(),canonicalTiming:{pending:[]},slot,now};
 const s=stepFundingHedge(null,data);assert.equal(s.policy,HEDGE_POLICY);assert.ok(s.pending);assert.ok(s.pending.first>now);
 assert.equal(hedgeView(s,now).ordersSent,0);assert.equal(hedgeView(s,now).automaticPromotion,false);
 assert.equal(stepFundingHedge(s,data),s);
 assert.equal(stepFundingHedge(null,{...data,costReference:reference(slot+30*M)}).pending,null);
});
test('missing future funding coverage is counted rather than assumed zero',()=>{
 const rows=signalRows(),s=stepFundingHedge(null,{rows,costReference:reference(),slot,now});
 const t=s.pending.first+36*M;
 const z=stepFundingHedge(s,{rows:[],costReference:null,slot:t,now:t+1000});assert.equal(z.cohorts.TRAIN['LONG/30'].missing,1);
});
test('ASTRA summary includes only bounded TRAIN aggregates, not HOLDOUT or data after cutoff',()=>{
 const row={n:1,expected:1,missing:0,betaNet:2,equalNet:1,btcNet:1,betaStress:-8,pairedBetaVsBTC:1,betaMae:3,btcMae:5};
 const s={policy:HEDGE_POLICY,slot,since:slot,cohorts:{TRAIN:{'LONG/30':row},HOLDOUT:{'SHORT/30':{...row,betaNet:9999}}}};
 const x=hedgeTrainSummary(s,slot);assert.equal(x.rows.length,1);assert.ok(!JSON.stringify(x).includes('9999'));assert.equal(hedgeTrainSummary({...s,slot:slot+7*DAY},slot+7*DAY),null);
});
test('spot adapter is public WEEX, bounded, and returns real quote fields only',async()=>{
 const q=await collectWeexSpotQuotes(()=>now,async url=>{assert.ok(url.startsWith('https://api-spot.weex.com/'));return new Response(JSON.stringify([{symbol:'BTCUSDT',bidPrice:'100',askPrice:'101',bidQty:'2',askQty:'2'},{symbol:'XRPUSDT',bidPrice:'1',askPrice:'2',bidQty:'1',askQty:'1'}]));});
 assert.equal(q.length,1);
 const rows=[{symbol:'BTCUSDT',book:{mid:102,spreadBps:2,receivedAt:now}}],d=carryDiagnostics(q,rows,reference(),now);assert.equal(d.length,1);assert.equal(d[0].eligible,false);assert.equal(d[0].spotFees,'UNKNOWN');assert.equal(d[0].actualFunding,'UNVERIFIED');
 assert.equal(carryDiagnostics(q,rows,reference(),now+6000).length,0);
});
test('optional oversized research pauses without corrupting core',async()=>{
 const {packOptionalFundingHedge}=await import('../lib/funding-hedge-research.mjs');
 const core={policy:'market-memory-v1',slot,rows:[{symbol:'BTCUSDT'}]},saved={policy:HEDGE_POLICY,slot,pending:{big:true}};
 const result=packOptionalFundingHedge(core,saved,x=>{if(x.fundingHedge?.pending)throw Error('LIMIT');return x;});
 assert.deepEqual(result.rows,core.rows);assert.equal(result.fundingHedge.state,'STORAGE_PAUSED');
 assert.equal(stepFundingHedge(result.fundingHedge,{rows:[],slot:slot+M,now:slot+M}),result.fundingHedge);
 assert.deepEqual(packOptionalFundingHedge(core,saved,x=>{if(x.fundingHedge)throw Error('LIMIT');return x;}),core);
});
