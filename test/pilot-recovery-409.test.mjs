import test from 'node:test';
import assert from 'node:assert/strict';
import {createUnifiedPilot,applyOwnerPaperMode,applyDynamicCapacity,applyEntryQuality} from '../lib/unified-paper-pilot-347.mjs';
import {validPilot409,findPilot409,restorePilot409} from '../lib/pilot-recovery-409.mjs';
const M=60000,T=1800000000000,S=T+4325*M,O=S+4*M,N=O+12*M;
function ledger(){
 let p=createUnifiedPilot(T);
 p=applyEntryQuality(applyDynamicCapacity(applyOwnerPaperMode(p,T+M),T+M),T+M);
 p={...p,slot:S,cycles:4326,history:[{id:'old',entryAt:S-5*M,exitAt:S-4*M,netBeforeFunding:-2,stressBeforeFunding:-2.1}],balance:248,equity:248,maxDrawdown:2,adaptive:{active:'OWNER_DYNAMIC_X20',status:'BASELINE_CONTINUATION',events:[],generation:null},research:{room:false,exitPolicy:'BRACKET'}};
 return p;
}
const marker={unifiedPilot:{pilot:'weex-unified-paper-347-v1',state:'CHECKPOINT_LOST',slot:O}};
const hit=p=>({state:'VALID',batch:{slot:S,unifiedPilot:p}});
const find=p=>findPilot409(marker,N,{probe:async t=>t===S?hit(p):{state:'ABSENT'}});
test('409 restores original balance, complete history, settings and missed count; no new entry',async()=>{
 const p=ledger();p.pending=[{id:'pending',symbol:'BTCUSDT',d:1}];
 const before=structuredClone(p);const a=await find(p);assert.equal(a.report.sourceSlot,S);
 const b=restorePilot409(a,[],N,N+1000);
 assert.equal(b.report.state,'RECOVERED');assert.equal(b.pilot.balance,248);assert.deepEqual(b.pilot.history,p.history);assert.equal(b.pilot.startAt,T);assert.equal(b.pilot.maxConcurrent,30);assert.equal(b.pilot.leverage,20);assert.equal(b.pilot.ordersSent,0);assert.equal(b.pilot.pending.length,0);assert.equal(b.pilot.reasons.RECOVERY_GAP,1);assert.equal(b.pilot.missingCycles,(N-S)/M-1);assert.deepEqual(p,before);
});
test('409 ambiguous newer archive blocks rollback to an older ledger',async()=>{
 const a=await findPilot409(marker,N,{probe:async t=>t===O-M?{state:'UNAVAILABLE'}:t===S?hit(ledger()):{state:'ABSENT'}});
 assert.equal(a.source,null);assert.equal(a.report.reason,'ARCHIVE_READ_UNVERIFIED');assert.equal(a.report.seek,O-M);
});
test('409 inconsistent ledger and unknown source do not create a replacement wallet',async()=>{
 const p=ledger();p.balance=250;assert.equal(validPilot409(p,S),false);const a=await find(p);
 assert.equal(a.source,null);assert.equal(a.report.reason,'ARCHIVE_LEDGER_NOT_RECONCILED');
});
test('409 bounded search advances only over confirmed absent minutes',async()=>{
 let calls=0;const a=await findPilot409(marker,N,{probe:async()=>{calls++;return {state:'ABSENT'};}});
 assert.equal(calls,6);assert.equal(a.report.seek,O-7*M);
 const b=await findPilot409({...marker,pilotRecovery409:a.report},N+M,{probe:async t=>t===O-7*M?{state:'UNAVAILABLE'}:{state:'ABSENT'}});
 assert.equal(b.report.seek,O-7*M);
});
test('409 refuses to restore an open position without verified exit path',async()=>{
 const p=ledger();p.positions=[{id:'open',symbol:'BTCUSDT',first:S-M,entryAt:S-M,markNetBeforeFunding:0,d:1,cost:22,delay:0,entryPrice:100,notional:20}];
 const a=await find(p);assert.equal(a.report.sourceSlot,S);
 const b=restorePilot409(a,[],N,N+1000);assert.equal(b.pilot,null);assert.equal(b.report.reason,'EXIT_PATH_UNVERIFIED');
});
