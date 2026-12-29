import test from 'node:test';
import assert from 'node:assert/strict';
import {create420} from '../lib/paper-epoch-420.mjs';
import {activePaperEvidence426} from '../lib/active-paper-evidence-426.mjs';
const T=1797895200000,M=60000;
test('active EUR diagnostics reconcile model amounts and distinguish both stress scales',()=>{
 const s=create420(T,{sha256:'proof'});s.slot=s.active.slot=T+M;
 s.active.history=[{id:'one',symbol:'BTCUSDT',direction:'LONG',arm:'MANAGED_422',entryAt:T,exitAt:T+M,entryPrice:100,exitPrice:100.1,notional:50,costBps:30,margin:50,leverage:1,netBeforeFunding:-.1,stressBeforeFunding:-.15,funding:'UNKNOWN',plannedRisk:.7}];
 s.active.balance=999.9;s.active.equity=999.9;
 const a=activePaperEvidence426(s,T+M);
 assert.equal(a.source,'paper420');assert.equal(a.currency,'EUR');assert.equal(a.trades,1);assert.equal(a.netEUR,-.1);assert.ok(Math.abs(a.modeledCostEUR-.15)<1e-10);assert.ok(Math.abs(a.stress1_5EUR+.175)<1e-10);
 assert.equal(a.costs.actualFeeRate,null);assert.equal(a.costs.fundingUnknown,1);assert.equal(a.profitProven,false);assert.equal(a.byPolicy.LEGACY_UNTAGGED.trades,1);
 assert.equal(activePaperEvidence426({...s,ordersSent:1},T+M).state,'SOURCE_UNAVAILABLE');
});
