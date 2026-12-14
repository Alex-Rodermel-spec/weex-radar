import test from 'node:test';import assert from 'node:assert/strict';
import {stepDecisionDesk,paperResearchPolicy} from '../lib/decision-desk-350.mjs';
import {createUnifiedPilot,stepAdaptivePilot,runUnifiedPilot,unifiedPilotView} from '../lib/unified-paper-pilot-347.mjs';
const M=60000,DAY=1440*M,t=1800000000000;
const fresh=(slot)=>[{slot,pending:[]},{slot,observedAt:slot+1000,records:{}}];
const step=(s,slot)=>{const [a,b]=fresh(slot);return stepDecisionDesk(s,a,b,[],slot,slot+1000);};
function evidence(s,good){
 s.phaseCycles=10080;s.phaseInputMissing=0;s.slot=s.phaseEnd-M;
 for(const [k,a] of Object.entries(s.arms)){a.ledger.slot=s.slot;a.ledger.cycles=10080;a.ledger.missingCycles=0;a.ledger.pending=[];a.ledger.positions=[];a.stats.trades=120;a.stats.net=k==='ROOM_3'&&good?15:1;a.stats.stress=k==='ROOM_3'&&good?10:.5;a.stats.days=[1,2,3];}
 return s;
}
test('continuous research nominates train winner, verifies exact holdout, monitors and restarts',()=>{
 let s=step(null,t);s=evidence(s,true);s=step(s,s.phaseEnd);assert.equal(s.phase,'HOLDOUT');assert.equal(s.nomination,'ROOM_3');assert.equal(s.governance.active,'BASE_1');
 s=evidence(s,true);s=step(s,s.phaseEnd);assert.equal(s.phase,'MONITOR');assert.equal(s.governance.active,'ROOM_3');assert.equal(paperResearchPolicy(s,s.slot),null);assert.equal(paperResearchPolicy(s,s.slot+M).name,'ROOM_3');
 s=evidence(s,true);s=step(s,s.phaseEnd);assert.equal(s.phase,'TRAIN');assert.equal(s.governance.active,'ROOM_3');assert.equal(s.governance.epoch,2);
});
test('failed holdout and deterioration roll back, no retrospective selection',()=>{
 let s=step(null,t);s=evidence(s,true);s=step(s,s.phaseEnd);s=evidence(s,false);s=step(s,s.phaseEnd);assert.equal(s.phase,'TRAIN');assert.equal(s.governance.active,'BASE_1');
 s=evidence(s,true);s=step(s,s.phaseEnd);s=evidence(s,true);s=step(s,s.phaseEnd);s.arms.ROOM_3.stats.net=-3;s=step(s,s.slot+M);assert.equal(s.governance.active,'BASE_1');assert.equal(s.governance.status,'ROLLED_BACK');
});
test('original trial is immutable until finished; continuation preserves balance/history and pauses on stale research',async()=>{
 const p=createUnifiedPilot(t);p.balance=249.44;p.equity=249.44;const original=JSON.stringify(p);
 const [tim,life]=fresh(t+M);assert.equal(stepAdaptivePilot(p,tim,life,[],t+M,t+M+1000,null),p);assert.equal(JSON.stringify(p),original);
 p.state='FINISHED';p.slot=p.endAt;p.history=[{id:'a',netBeforeFunding:-.56,stressBeforeFunding:-.7}];const slot=p.endAt+M;const [a,b]=fresh(slot);const n=await runUnifiedPilot(p,a,b,[],slot,slot+1000,{read:()=>{throw Error('must not start again')},write:()=>{throw Error('must not reset')}});assert.equal(n.balance,249.44);assert.equal(n.history.length,1);assert.equal(n.adaptive.frozenTrial.balance,249.44);assert.equal(n.adaptive.status,'PAUSED_RESEARCH_DATA');assert.equal(unifiedPilotView(n).ordersSent,0);assert.equal(unifiedPilotView(n).initial,250);
});
test('qualified research applies only on later fresh cycle, paper loss blocks same generation',()=>{
 let d=step(null,t);d=evidence(d,true);d=step(d,d.phaseEnd);d=evidence(d,true);d=step(d,d.phaseEnd);
 const slot=d.slot+M,p=createUnifiedPilot(t);p.state='FINISHED';p.slot=p.endAt;p.balance=249;p.equity=249;let [a,b]=fresh(slot);
 let n=stepAdaptivePilot(p,a,b,[],slot,slot+1000,d);assert.equal(n.adaptive.active,'ROOM_3');assert.equal(n.maxConcurrent,3);assert.equal(n.balance,249);
 n.balance=246;n.equity=246;d=step(d,slot);[a,b]=fresh(slot+M);n=stepAdaptivePilot(n,a,b,[],slot+M,slot+M+1000,d);assert.equal(n.adaptive.active,'BASE_1');assert.equal(n.maxConcurrent,1);assert.ok(n.adaptive.blockedGeneration);assert.equal(n.balance,246);
});
test('incomplete or halted original never restarts',()=>{const p=createUnifiedPilot(t);p.state='INCOMPLETE';const slot=p.endAt+M;const [a,b]=fresh(slot);assert.equal(stepAdaptivePilot(p,a,b,[],slot,slot+1000,null),p);p.state='FINISHED';p.halt='TOTAL_DRAWDOWN';assert.equal(stepAdaptivePilot(p,a,b,[],slot,slot+1000,null),p);});

test('current input loss cancels waiting plans; old research snapshot is not a fresh permit',()=>{let d=step(null,t);const slot=t+M,p=createUnifiedPilot(t-4*DAY);p.state='FINISHED';p.slot=slot-M;const [a,b]=fresh(slot);let n=stepAdaptivePilot(p,a,b,[],slot,slot+1000,d);assert.equal(n.adaptive.status,'BASELINE_CONTINUATION');n.pending=[{id:'p',symbol:'BTCUSDT',d:1}];d=step(d,slot);n=stepAdaptivePilot(n,null,null,[],slot+M,slot+M+1000,d);assert.equal(n.pending.length,0);assert.equal(n.reasons.ADAPTIVE_INPUT_GAP,1);assert.equal(n.adaptive.status,'PAUSED_INPUT_DATA');const gap=stepDecisionDesk(d,null,null,[],slot+M,slot+M+1000);assert.equal(paperResearchPolicy(gap,slot+2*M),null);});
