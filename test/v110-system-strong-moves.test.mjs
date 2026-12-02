import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {summarizeV110SystemStrongMoves as audit,
 V110_SYSTEM_STRONG_MOVE_POLICY as policy}
 from '../lib/v110-system-strong-moves.mjs';

const M=60_000,DAY=86_400_000,NOW=Date.UTC(2026,11,2,22,0,0);
const at=NOW-40*M;
function row(system,i,moves={},stamp=at,side='LONG',symbol='ALGOUSDT'){
 const follower=system==='follower',early=system==='early';
 const direction=early?(side==='SHORT'?'SHORT_BIAS':'LONG_BIAS'):side;
 const field=early||follower?'horizons':'windows';
 const measure=early||follower?'signedBps':'moveBps';
 const horizons=early||follower?[5,10,15]:[5,10,15,30];
 return {id:'strong-study-'+system+'-'+symbol+'-'+i,symbol,
  direction,[early||follower?'frozenAt':'sentAt']:stamp,
  [field]:Object.fromEntries(horizons.map(h=>[h,
   moves[h]===null?{status:'NO_DATA',[measure]:null}:
   moves[h]===undefined?{status:'PENDING',[measure]:null}:
   {status:'OBSERVED',[measure]:moves[h]}
  ]))};
}
test('the same signed-close rule distinguishes 0.5%, 1% from tiny correct directions in ALL systems',()=>{
 const r=audit({
  followerRows:[row('follower',1,{5:67,10:120,15:-65}),
   row('follower',2,{5:3,10:5,15:5}),row('follower',1,{5:67,10:120,15:-65})],
  earlyControlRows:[row('early',1,{5:50,10:100,15:120})],
  forecastRows:[row('forecast',1,{5:49.9,10:50,15:100,30:110})],
  confirmedRows:[row('confirmed',1,{5:100,10:0,15:-50,30:-60})]
 },NOW);
 assert.equal(r.status,'RESEARCH_ONLY');
 const f=r.bySystem.followerCandidates.horizons;
 assert.equal(f[5].strongDirectionalClose,1);
 assert.equal(f[5].smallFavorableClose,1);
 assert.equal(f[10].veryStrongDirectionalClose,1);
 assert.equal(f[15].strongDirectionalClose,0);
 assert.equal(f[15].adverseAtLeast50Bps,1);
 assert.equal(r.bySystem.followerCandidates.frozenOrSent,2,'retries are NOT independent samples');
 assert.equal(r.bySystem.earlyVsAlignedResearch.horizons[5].strongDirectionalClose,1);
 assert.equal(r.bySystem.publishedForecastAlerts.horizons[5].strongDirectionalClose,0);
 assert.equal(r.bySystem.publishedForecastAlerts.horizons[10].strongDirectionalClose,1);
 assert.equal(r.bySystem.publishedForecastAlerts.horizons[30].veryStrongDirectionalClose,1);
 assert.equal(r.bySystem.confirmed108Alerts.horizons[5].veryStrongDirectionalClose,1);
 assert.equal(r.bySystem.confirmed108Alerts.horizons[15].adverseAtLeast50Bps,1);
 assert.equal(f[5].strongDirectionalPct,null,'one favorable observation never proves an edge');
 assert.equal(r.accuracyValidated,false);
 assert.equal(r.profitabilityValidated,false);
 assert.equal(r.ordersSent,0);
});
test('per-symbol panels keep HYPE 5m, ZEC 15m and SUI forecast 30m separate',()=>{
 const confirmedRows=[
  ...Array.from({length:27},(_,i)=>row('confirmed',i,
   {5:i<20?55:-10,15:i<13?55:-10,30:0},
   NOW-40*M-(i%5)*DAY,i<6?'LONG':'SHORT','HYPEUSDT')),
  ...Array.from({length:25},(_,i)=>row('confirmed',100+i,
   {5:-55,15:i<16?55:-10,30:55},
   NOW-40*M-(i%5)*DAY,i<7?'LONG':'SHORT','ZECUSDT'))
 ];
 const forecastRows=Array.from({length:14},(_,i)=>row('forecast',i,
  {5:0,10:0,15:0,30:i===0?55:-10},
  NOW-40*M-(i%5)*DAY,'SHORT','SUIUSDT'));
 const r=audit({confirmedRows,forecastRows},NOW);
 const c=r.bySystem.confirmed108Alerts.bySymbol;
 const hype=c.HYPEUSDT,zec=c.ZECUSDT;
 assert.equal(hype.frozenOrSent,27);
 assert.equal(hype.horizons[5].observed,27);
 assert.equal(hype.horizons[5].strongDirectionalClose,20);
 assert.equal(hype.horizons[5].strongDirectionalPct,null,'HYPE remains below N=30');
 assert.equal(hype.byDirection.LONG.horizons[5].observed,6);
 assert.equal(hype.byDirection.SHORT.horizons[5].observed,21);
 assert.equal(zec.frozenOrSent,25);
 assert.equal(zec.horizons[15].observed,25);
 assert.equal(zec.horizons[15].strongDirectionalClose,16);
 assert.equal(zec.horizons[15].strongDirectionalPct,null,'ZEC remains below N=30');
 const sui=r.bySystem.publishedForecastAlerts.bySymbol.SUIUSDT;
 assert.equal(sui.frozenOrSent,14);
 assert.equal(sui.horizons[30].observed,14);
 assert.equal(sui.horizons[30].strongDirectionalClose,1);
 assert.equal(sui.horizons[30].strongDirectionalPct,null,'SUI remains below N=30');
 assert.equal(sui.byDirection.SHORT.horizons[30].observed,14);
 assert.equal(r.bySystem.followerCandidates.horizons[30],undefined,
  'FOLLOW does not claim a 30m source horizon');
});
test('missing, NO_DATA and PENDING are separate and never counted as losses',()=>{
 const live=NOW-3*M;
 const unknown=row('follower',5,{},at);
 delete unknown.horizons[5];
 const r=audit({
  followerRows:[row('follower',1,{5:70},live),
   row('follower',2,{5:null,10:null,15:null}),
   row('follower',3,{}),
   row('follower',4,{5:-53,10:60,15:120}),unknown]
 },NOW);
 const h=r.bySystem.followerCandidates.horizons[5];
 assert.equal(h.matured,4);
 assert.equal(h.observed,1);
 assert.equal(h.missingOrPending,3);
 assert.equal(h.noData,1);
 assert.equal(h.pending,1);
 assert.equal(h.unknown,1);
 assert.equal(h.strongDirectionalClose,0);
 assert.equal(h.adverseAtLeast50Bps,1);
});
test('descriptive rates require 30 observations spanning five Berlin dates, and separate sides',()=>{
 const sparse=Array.from({length:30},(_,i)=>row('confirmed',i,
  {5:55,10:55,15:55,30:55},NOW-40*M,'SHORT'));
 const a=audit({confirmedRows:sparse},NOW);
 assert.equal(a.bySystem.confirmed108Alerts.horizons[5].strongDirectionalPct,null);
 const across=Array.from({length:30},(_,i)=>row('confirmed',i,
  {5:i<15?55:4,10:i<15?110:0,15:i<15?-60:60,30:60},
  NOW-40*M-(i%5)*DAY,'SHORT'));
 const b=audit({confirmedRows:across},NOW);
 assert.equal(b.bySystem.confirmed108Alerts.horizons[5].strongDirectionalPct,50);
 assert.equal(b.bySystem.confirmed108Alerts.horizons[10].veryStrongDirectionalPct,50);
 assert.equal(b.bySystem.confirmed108Alerts.byDirection.SHORT.horizons[5].strongDirectionalPct,50);
 assert.equal(b.bySystem.confirmed108Alerts.byDirection.LONG.horizons[5].strongDirectionalPct,null);
});
test('bad archives fail closed and no trade path, polling, secret or alert changes',()=>{
 const bad=audit({followerRows:null},NOW);
 assert.equal(bad.status,'INVALID_INPUT');
 const src=readFileSync(new URL('../lib/v110-system-strong-moves.mjs',import.meta.url),'utf8');
 const route=readFileSync(new URL('../lib/journal-route.mjs',import.meta.url),'utf8');
 assert.match(route,/strongMove5m15m:summarizeV110SystemStrongMoves\(/);
 assert.match(route,/followerRows:leadLagRows,earlyControlRows/);
 assert.match(route,/forecastRows,confirmedRows:confirmedAuditRows/);
 for(const word of ['fetch(', 'process.env','ntfy.sh','placeOrder(', '/capi/v3/order','trade-confirm','PUSH_CRON_KEY'])
  assert.equal(src.includes(word),false,word);
 assert.equal(policy.noTradeGateChanges,true);
 assert.equal(policy.noAdditionalMarketRequests,true);
 assert.equal(policy.noNewAlerts,true);
 assert.equal(policy.horizonAvailability.publishedForecastAlerts.includes(30),true);
 assert.equal(policy.horizonAvailability.confirmed108Alerts.includes(30),true);
});
