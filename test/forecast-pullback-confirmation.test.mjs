import test from 'node:test';
import assert from 'node:assert/strict';
import {replayForecastPullback,normalizeForecastPullback,forecastPullbackStudy,PROTOCOL} from '../lib/forecast-pullback-confirmation.mjs';
const path=(a,last=0)=>[...a,...Array(30-a.length).fill(last)];
test('waits for two recovery closes, scores equal 15m hold after confirmation',()=>{
 const p=replayForecastPullback(path([-12,-8,-6],60),'LONG');
 assert.equal(p.state,'CONFIRMED');assert.equal(p.entry,3);assert.equal(p.at,-6);
 assert.equal(p.result,66.04);assert.deepEqual(normalizeForecastPullback(p),p);
 assert.equal(replayForecastPullback(path([-12,-8,-6],60),'SHORT').result,65.96);
});
test('does not chase, cancels and refuses incomplete path',()=>{
 assert.equal(replayForecastPullback(path([50,-12,-8,-6]),'LONG').state,'ALREADY_MOVED');
 assert.equal(replayForecastPullback(path([-31,-12,-8,-6]),'SHORT').state,'CANCELLED');
 assert.equal(replayForecastPullback(path([-12,-7,-8,-7],-8),'LONG').state,'NO_CONFIRMATION');
 assert.equal(replayForecastPullback(path([-12,-8,-6,null]),'SHORT'),null);
});
test('only matured paths, separately reports unknowns and prospective cohort',()=>{
 const sentAt=PROTOCOL.prospectiveFrom;
 const p=replayForecastPullback(path([-12,-8,-6],60),'LONG');
 const rows=[{sentAt,direction:'LONG',forecastPullback:p},{sentAt,direction:'SHORT'}];
 const s=forecastPullbackStudy(rows,sentAt+3600000);
 assert.equal(s.prospective.all.confirmed,1);assert.equal(s.prospective.all.unknown,1);
 assert.equal(s.historical.all.total,0);assert.equal(s.readyForPromotion,false);
});
