import test from 'node:test';
import assert from 'node:assert/strict';
import {evolutionEvidence382} from '../lib/evolution-evidence-382.mjs';
import {sixPointEvidence} from '../lib/six-point-358.mjs';
import {MEMORY_SYMBOLS,MEMORY_GROUPS} from '../memory-universe.mjs';
const M=60000,slot=1797487380000;
const arm=(net,stress,trades=120)=>({startAt:slot-3*M,maxConcurrent:30,leverage:20,state:'MODEL_RUNNING',halt:null,net,stress,trades,days:4,drawdown:2,pf:1.5,missing:0});
function view(){return {state:'FRESH',slot,completedAt:slot+5000,generatedAt:slot+15000,configured:30,recorded:30,researchRecovery376:{studies:{marketProfiles:{state:'CURRENT',checkpointSlot:slot,lagMinutes:0},entryExit370:{state:'CURRENT',checkpointSlot:slot,lagMinutes:0}}},entryExit370:{phase:'TRAIN',since:slot-3*M,cycles:4,missingCycles:0,inputMissing:0,resolved:1,pending:4},dynamicDesk:{slot,universeSize:30,phase:'TRAIN',phaseCycles:4,phaseMissing:0,phaseEnd:slot+10076*M,active:'DYN_RR1',status:'BASELINE',arms:{DYN_RR1:arm(-2,-3),DYN_ROOM:arm(1,.5),OLD:{...arm(100,50),startAt:slot-6*M}}},astra:{state:'REVIEW_RECEIVED',lastReview:{at:slot,sourceSlot:slot-M}},optuna380:{state:'WAITING_COMPLETE_TRAIN',slot},unifiedPilot:{state:'MODEL_RUNNING',trades:227,balanceBeforeFunding:240,netBeforeFunding:-10,aggregatePlannedRiskPct:.5},financial372:{persisted:true,actualCostsVerified:false,fundingVerified:false,current:{WEEK:{trades:227,cost:13}}}};}
test('fresh evidence compares only same-window same-risk models and never promotes positive TRAIN',()=>{
 const v=view(),e=evolutionEvidence382(v);
 assert.equal(e.state,'OBSERVED');assert.equal(e.research.current,true);
 assert.equal(e.comparison.arms.DYN_ROOM.deltaNetUSD,3);
 assert.equal(e.comparison.arms.DYN_ROOM.deltaStressUSD,3.5);
 assert.equal(e.comparison.arms.OLD,undefined);
 assert.equal(e.comparison.paperSelected,false);assert.equal(e.comparison.independentHoldoutPassed,false);
 assert.equal(e.optuna.state,'WAITING_COMPLETE_TRAIN');assert.equal(e.paper.modeledCostUSD,13);
 assert.equal(e.actualProfitProven,false);assert.equal(e.ordersSent,0);assert.equal(e.changesPortfolio,false);
});
test('stale or future response hides research claims; mismatched universe and lag remain partial',()=>{
 const v=view();v.generatedAt=v.completedAt+4*M;assert.equal(evolutionEvidence382(v).state,'UNAVAILABLE_OR_STALE');
 v.generatedAt=v.completedAt-1;assert.equal(evolutionEvidence382(v).state,'UNAVAILABLE_OR_STALE');
 const q=view();q.dynamicDesk.universeSize=31;q.researchRecovery376.studies.entryExit370.lagMinutes=1;
 const e=evolutionEvidence382(q);assert.equal(e.state,'PARTIAL');assert.deepEqual(e.comparison.arms,{});assert.equal(e.research.current,false);
});
test('recorded Gatekeeper and sufficient TRAIN plus HOLDOUT are both needed, virtual application separate',()=>{
 const v=view(),d=v.dynamicDesk;d.phase='MONITOR';d.status='PAPER_SELECTED';d.active=d.nomination='DYN_ROOM';d.train={DYN_RR1:arm(-2,-3),DYN_ROOM:arm(2,1)};d.holdout={DYN_RR1:arm(-1,-2,60),DYN_ROOM:arm(1,.5,59)};
 assert.equal(evolutionEvidence382(v).comparison.paperSelected,false);
 d.holdout.DYN_ROOM.trades=60;let e=evolutionEvidence382(v);assert.equal(e.comparison.paperSelected,true);assert.equal(e.comparison.paperApplied,false);
 v.unifiedPilot.adaptive={status:'PAPER_SELECTED',active:'DYN_ROOM'};e=evolutionEvidence382(v);assert.equal(e.comparison.paperApplied,true);assert.equal(e.actualProfitProven,false);
});
test('six-point scanner health uses current roster not retired 31-market count',()=>{
 const full=n=>({state:'FULL',checked:n,available:n,expected:n});
 const base={policy:'weex-evidence-360-v1',state:'OBSERVED',http:200,at:slot,ageMs:0};
 const scan={...base,sources:{RADAR:full(MEMORY_SYMBOLS.length),FORECAST:full(MEMORY_SYMBOLS.length),FOLLOWER:full(MEMORY_GROUPS.CRYPTO.length)}};
 assert.equal(sixPointEvidence({slot},{scannerEvidence:scan}).sources.scannerHealthVerified,true);
 scan.sources.RADAR=full(31);assert.equal(sixPointEvidence({slot},{scannerEvidence:scan}).sources.scannerHealthVerified,false);
});

test('new fresh snapshot without a financial ledger reports unknown, not zero or an exception',()=>{const v=view();delete v.financial372;delete v.unifiedPilot;const e=evolutionEvidence382(v);assert.equal(e.paper.modeledCostUSD,null);assert.equal(e.paper.closed,null);assert.equal(e.paper.balanceUSD,null);assert.equal(e.paper.actualCostsVerified,false);});
