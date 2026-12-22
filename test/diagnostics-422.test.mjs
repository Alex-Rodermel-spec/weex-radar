import test from 'node:test';
import assert from 'node:assert/strict';
import {hourlyAstraDiagnostics,diagnosticsBrief422} from '../lib/astra-weekly-342.mjs';
import {create420} from '../lib/paper-epoch-420.mjs';
import {finance422} from '../lib/financial-reporting-372.mjs';
test('EUR diagnostic uses current journal, no #347 fallback or new trigger',()=>{
 const t=1797895200000,p=create420(t,{sha256:'proof'});p.slot=p.active.slot=t+60000;
 p.active.history.push({id:'privateID',entryAt:t,exitAt:p.slot,symbol:'BTCUSDT',direction:'LONG',netBeforeFunding:1,notional:50,costBps:26,reason:'TARGET',margin:50,stressBeforeFunding:.95});
 p.active.balance=p.active.equity=1001;
 const b={paper420:p,slot:p.slot,unifiedPilot:{slot:1},entryExit370:{cohorts:{TRAIN:{'CRYPTO/LONG':{BASE_30:{expected:2,measured:1,missing:0,net:-5,stress:-15}}}}}};
 const h=hourlyAstraDiagnostics(b,p.slot);assert.equal(h.source,'paper420');assert.equal(h.n,1);assert.equal(h.requests,0);
 assert.equal(finance422(p,p.slot).count,1);assert.equal(diagnosticsBrief422(b,null),null);
 const v=diagnosticsBrief422(b,{rows:[],phase:'TRAIN'});assert.equal(v.paper420Diagnostic.hour[0],1);assert.equal(v.trainPairs.rows.length,1);assert.ok(!JSON.stringify(v).includes('privateID'));
 p.active.balance=50;assert.equal(hourlyAstraDiagnostics(b,p.slot).state,'LEDGER_UNAVAILABLE');
});