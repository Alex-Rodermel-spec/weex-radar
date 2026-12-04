import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceAutoCalibration,summarizeAutoCalibration,validAutoState} from '../lib/mega-auto-calibration.mjs';
import {encryptJournal,decryptJournalArchive} from '../lib/journal-core.mjs';
const DAY=86400000,MIN=60000,now=Date.UTC(2026,11,4,10);
const empty=()=>({RADAR:[],FORECAST:[],FOLLOWER:[]});
function rows(start,days,grid,direction='LONG'){
 return Array.from({length:days*12},(_,i)=>({symbol:'BTCUSDT',direction,
 sentAt:start+Math.floor(i/12)*DAY+(i%12)*60*MIN,entryTimingGrid:grid}));
}
const good=[0,0,0,80,40,20],bad=[0,0,80,0,0,0];
test('learns fixed challenger on historical complete paths and freezes until prospective end',()=>{
 const input={...empty(),FORECAST:rows(now-7*DAY,6,good)};
 const a=advanceAutoCalibration(input,null,now);
 assert.equal(a.changed,true);assert.equal(validAutoState(a.state),true);
 const s=a.state.slots.FORECAST_LONG;
 assert.equal(s.champion,0);assert.equal(s.trial.candidate,5);
 assert.equal(a.state.slots.FORECAST_SHORT.trial,null);
 const early=advanceAutoCalibration({...input,FORECAST:[...input.FORECAST,...rows(s.trial.start,2,bad)]},a.state,s.trial.start+3*DAY);
 assert.deepEqual(early.state.slots.FORECAST_LONG,s);
 assert.equal(early.changed,false);
});
test('prospective success promotes research only; later underperformance automatically rolls back',()=>{
 const initial={...empty(),FORECAST:rows(now-7*DAY,6,good)};
 const a=advanceAutoCalibration(initial,null,now);
 const t=a.state.slots.FORECAST_LONG.trial;
 const nextAt=t.end+36*MIN;
 const history=[...initial.FORECAST,...rows(t.start,6,good)];
 const b=advanceAutoCalibration({...initial,FORECAST:history},a.state,nextAt);
 const s=b.state.slots.FORECAST_LONG;
 assert.equal(s.champion,5);assert.equal(s.last.status,'PROMOTED');
 assert.equal(s.trial.kind,'MONITOR');
 const monitor=s.trial;
 const c=advanceAutoCalibration({...initial,FORECAST:[...history,...rows(monitor.start,6,bad)]},b.state,monitor.end+36*MIN);
 assert.equal(c.state.slots.FORECAST_LONG.champion,0);
 assert.equal(c.state.slots.FORECAST_LONG.last.status,'ROLLED_BACK');
});
test('weak or incomplete forward window never promotes; both sides and sources remain separate',()=>{
 const a=advanceAutoCalibration({...empty(),FOLLOWER:rows(now-7*DAY,6,good,'SHORT')},null,now);
 const t=a.state.slots.FOLLOWER_SHORT.trial;
 assert.equal(t.candidate,5);
 const b=advanceAutoCalibration({...empty(),FOLLOWER:rows(t.start,6,bad,'SHORT')},a.state,t.end+36*MIN);
 assert.equal(b.state.slots.FOLLOWER_SHORT.champion,0);
 assert.equal(b.state.slots.FOLLOWER_SHORT.last.status,'REJECTED');
 const c=advanceAutoCalibration(empty(),a.state,t.end+36*MIN);
 assert.equal(c.state.slots.FOLLOWER_SHORT.last.status,'INSUFFICIENT');
 const d=summarizeAutoCalibration(empty(),c.state,t.end+36*MIN);
 assert.equal(d.policy.liveChanges,0);assert.equal(d.policy.ordersSent,0);
 assert.equal(d.slots.RADAR_LONG.researchChampionDelay,0);
});
test('encrypted state roundtrip and legacy journal compatibility',()=>{
 const env={PUSH_CRON_KEY:'test-key-long-enough-for-encryption',NTFY_TOPIC:'private-test-topic-example'};
 const a=advanceAutoCalibration(empty(),null,now);
 const encoded=encryptJournal([],env,[],[],[],[],[],[],null,a.state);
 assert.deepEqual(decryptJournalArchive(encoded,env).megaAutoState,a.state);
 assert.equal(decryptJournalArchive(encryptJournal([],env),env).megaAutoState,undefined);
 assert.equal(advanceAutoCalibration(empty(),{version:'bad'},now).status,'INVALID_STATE');
});
