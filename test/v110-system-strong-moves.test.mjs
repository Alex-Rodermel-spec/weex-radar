import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {summarizeV110SystemStrongMoves as audit,
 V110_SYSTEM_STRONG_MOVE_POLICY as policy}
 from '../lib/v110-system-strong-moves.mjs';

const M=60_000,DAY=86_400_000,NOW=Date.UTC(2026,10,28,22,0,0);
const at=NOW-40*M;
function row(system,i,moves={},stamp=at,side='LONG'){
 const follower=system==='follower',early=system==='early';
 const direction=early?(side==='SHORT'?'SHORT_BIAS':'LONG_BIAS'):side;
 const field=early||follower?'horizons':'windows';
 const measure=early||follower?'signedBps':'moveBps';
 return {id:'strong-study-'+system+'-'+i,symbol:'ALGOUSDT',
  direction,[early||follower?'frozenAt':'sentAt']:stamp,
  [field]:Object.fromEntries([5,10,15].map(h=>[h,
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
  forecastRows:[row('forecast',1,{5:49.9,10:50,15:100})],
  confirmedRows:[row('confirmed',1,{5:100,10:0,15:-50})]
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
 assert.equal(r.bySystem.confirmed108Alerts.horizons[5].veryStrongDirectionalClose,1);
 assert.equal(r.bySystem.confirmed108Alerts.horizons[15].adverseAtLeast50Bps,1);
 assert.equal(f[5].strongDirectionalPct,null,'one favorable observation never proves an edge');
 assert.equal(r.accuracyValidated,false);
 assert.equal(r.profitabilityValidated,false);
 assert.equal(r.ordersSent,0);
});
test('missing or not-yet-complete future candles cannot be counted as strong movement',()=>{
 const live=NOW-3*M;
 const r=audit({
  followerRows:[row('follower',1,{5:70},live),
   row('follower',2,{5:null,10:null,15:null}),
   row('follower',3,{}),
   row('follower',4,{5:-53,10:60,15:120})]
 },NOW);
 const h=r.bySystem.followerCandidates.horizons;
 assert.equal(h[5].matured,3);
 assert.equal(h[5].observed,1);
 assert.equal(h[5].missingOrPending,2);
 assert.equal(h[5].strongDirectionalClose,0);
 assert.equal(h[15].strongDirectionalClose,1);
 assert.equal(h[5].adverseAtLeast50Bps,1);
});
test('descriptive rates require 30 observations spanning five Berlin dates, and separate sides',()=>{
 const sparse=Array.from({length:30},(_,i)=>row('confirmed',i,
  {5:55,10:55,15:55},NOW-40*M,'SHORT'));
 const a=audit({confirmedRows:sparse},NOW);
 assert.equal(a.bySystem.confirmed108Alerts.horizons[5].strongDirectionalPct,null);
 const across=Array.from({length:30},(_,i)=>row('confirmed',i,
  {5:i<15?55:4,10:i<15?110:0,15:i<15?-60:60},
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
});
