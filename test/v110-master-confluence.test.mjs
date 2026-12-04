import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeMasterConfluence} from '../lib/v110-master-confluence.mjs';
const MIN=60000,t=Date.parse('2026-12-01T08:20:00Z'),now=t+40*MIN;
const r=(side,delta,extra={})=>({symbol:'HYPEUSDT',direction:side,sentAt:t+delta*MIN,...extra});
const c={...r('LONG',0),id:'confirmed1',windows:{5:{status:'OBSERVED',moveBps:55},15:{status:'OBSERVED',moveBps:-60}}};
test('master joins strictly prior same-symbol receipts, ignores outcomes and retains baseline',()=>{
 const d=summarizeMasterConfluence({confirmedRows:[c],
  forecastRows:[r('LONG',-2,{windows:{5:{moveBps:-100}}}),r('SHORT',0),r('SHORT',1)],
  earlyRows:[r('LONG',-3,{watchType:'PRE_BREAK'}),r('SHORT',-1,{watchType:'BREAKOUT'})],
  followerRows:[{...r('SHORT',-16),source:'OIDC_JOURNAL_PROSPECTIVE_16_CRYPTO',frozenAt:t-16*MIN}],
  earlyControlRows:[{...r('SHORT_BIAS',-2),symbol:'ZECUSDT',source:'V110_OIDC_20M_SAMPLED_16_CRYPTO',frozenAt:t-2*MIN}]
 },now);
 assert.equal(d.calendarForward.baseline.total,1);
 assert.equal(d.calendarForward.selected.total,1);
 assert.equal(d.all.selected.horizons[5].strong50bps,1);
 assert.equal(d.all.selected.horizons[15].favorable,0);
 assert.equal(d.all.selected.horizons[5].favorablePct,null);
 assert.equal(d.all.sourceCoverage.FOLLOWER.UNKNOWN,1);
 assert.equal(d.all.sourceCoverage.EARLY_CONTROL.UNKNOWN,1);
 assert.equal(d.policy.newsIntegrated,false);
});
test('newest opposite receipt or tied conflicting receipt blocks selection; unknown is not a vote',()=>{
 const earlyRows=[r('LONG',-4,{watchType:'PRE_BREAK'})];
 const follow={...r('LONG',-2),source:'OIDC_JOURNAL_PROSPECTIVE_16_CRYPTO',frozenAt:t-2*MIN};
 const d=summarizeMasterConfluence({confirmedRows:[c,c],earlyRows,followerRows:[follow],
  forecastRows:[r('LONG',-5),r('SHORT',-1)]},now);
 assert.equal(d.all.baseline.total,1);
 assert.equal(d.all.selected.total,0);
 assert.equal(d.all.sourceCoverage.FORECAST.CONFLICT,1);
 const tie=summarizeMasterConfluence({confirmedRows:[c],earlyRows,followerRows:[follow],
  forecastRows:[r('LONG',-1),r('SHORT',-1)]},now);
 assert.equal(tie.all.selected.total,0);
 assert.equal(tie.all.sourceCoverage.FORECAST.AMBIGUOUS,1);
 const absent=summarizeMasterConfluence({confirmedRows:[c],earlyRows},now);
 assert.equal(absent.all.selected.total,0);
});
test('early-control bias normalized, missing outcome not counted as loss; future cutoff separated',()=>{
 const old={...c,id:'old',sentAt:t-60*MIN,windows:{5:{status:'NO_DATA'},15:{status:'PENDING'}}};
 const d=summarizeMasterConfluence({confirmedRows:[old,c],
  forecastRows:[r('LONG',-1)],
  earlyControlRows:[{...r('LONG_BIAS',-2),source:'V110_OIDC_20M_SAMPLED_16_CRYPTO',frozenAt:t-2*MIN}]},now);
 assert.equal(d.historical.baseline.total,1);
 assert.equal(d.historical.baseline.horizons[5].unknown,1);
 assert.equal(d.historical.baseline.horizons[15].pending,1);
 assert.equal(d.calendarForward.selected.total,1);
 assert.equal(d.recommendation,'KEEP_108');
});

test('flexible study retains standalone Radar and one supporting module without waiting for all',()=>{
 const d=summarizeMasterConfluence({confirmedRows:[c],forecastRows:[r('LONG',-2)]},now).flexibleDecisionStudy;
 assert.equal(d.historical.radarOnly.total,1);
 assert.equal(d.historical.radarPlusOne.total,1);
 assert.equal(d.historical.radarPlusForecastOrFollower.total,1);
 assert.equal(d.historical.legacyTwoExtra.total,0);
 assert.equal(d.forecastToRadar.historical[5].matchedSameDirection,1);
 assert.equal(d.forecastToRadar.historical[5].afterActualRadar.horizons[15].adverse50bps,1);
});
test('lead-to-Radar does not use future or opposite first receipt as confirmation',()=>{
 const opposite={...c,id:'opp',direction:'SHORT',sentAt:t-MIN};
 const result=summarizeMasterConfluence({confirmedRows:[opposite,c],
  forecastRows:[r('LONG',-2),r('LONG',1),r('SHORT',-1)]},now).flexibleDecisionStudy;
 assert.equal(result.forecastToRadar.anchorCount,1);
 assert.equal(result.forecastToRadar.historical[5].matchedSameDirection,0);
 assert.equal(result.forecastToRadar.historical[5].matchedOppositeFirst,1);
 assert.equal(result.historical.radarNoKnownConflict.total,0);
});
test('unknown evidence is not opposition, and missing forward outcome is not a win',()=>{
 const d=summarizeMasterConfluence({confirmedRows:[{...c,windows:{5:{status:'NO_DATA'}}}]},now).flexibleDecisionStudy;
 assert.equal(d.historical.radarNoKnownConflict.total,1);
 assert.equal(d.historical.radarPlusOne.total,0);
 assert.equal(d.historical.radarOnly.horizons[5].observed,0);
 assert.equal(d.historical.radarOnly.horizons[5].unknown,1);
});
