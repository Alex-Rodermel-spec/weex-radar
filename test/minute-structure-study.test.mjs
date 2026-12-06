import test from 'node:test';
import assert from 'node:assert/strict';
import {minuteStructureStudy,summarizeMinuteStructure} from '../lib/minute-structure-study.mjs';
const m=60000,t=Date.UTC(2026,11,6),first=t+m;
const r={direction:'LONG',reference:100,sentAt:t+1000};
const bars=p=>p.map((c,i)=>({time:first+i*m,closeTime:first+(i+1)*m,open:c,close:c,high:c+.001,low:c-.001}));
test('minute recovery and confirmed pivot are not backdated or based on future bars',()=>{
 const b=bars([100,99.98,99.95,99.90,99.88,99.94,...Array(25).fill(100.3)]);
 const before=minuteStructureStudy({receipt:r,bars:b,now:first+5*m+1000});
 assert.equal(before.models.RECOVERY.state,'WATCH');
 const after=minuteStructureStudy({receipt:r,bars:b,now:first+6*m+1000});
 assert.equal(after.models.RECOVERY.minute,6);assert.equal(after.models.ZIGZAG.minute,6);
 assert.equal(after.models.RECOVERY.outcome.state,'PENDING');
 const later=minuteStructureStudy({receipt:r,bars:b,now:first+31*m+1000});
 assert.equal(later.models.RECOVERY.at,after.models.RECOVERY.at);
 assert.equal(later.models.RECOVERY.outcome.state,'OBSERVED');
 assert.equal(later.models.RECOVERY.outcome.netBps,-26);
 assert.equal(later.bookDepth,'UNKNOWN');assert.equal(later.accumulationVerified,false);
});
test('gaps fail closed and SHORT symmetry',()=>{
 const b=bars([100,100.02,100.05,100.10,100.12,100.06]);
 const input={receipt:{...r,direction:'SHORT'},bars:b,now:first+6*m+1000};
 assert.equal(minuteStructureStudy(input).models.RECOVERY.minute,6);
 assert.equal(minuteStructureStudy({...input,bars:b.filter((_,i)=>i!==3)}).models.RECOVERY.state,'MISSING');
 assert.equal(summarizeMinuteStructure([]).readyForPromotion,false);
});

test('minute recovery compares same-side and opposing executed flow with missing data fail closed',()=>{
 const b=bars([100,99.98,99.95,99.90,99.88,99.94]);
 const before=Array.from({length:10},(_,i)=>({time:first-(10-i)*m,closeTime:first-(9-i)*m,open:100,close:100,high:100,low:100}));
 const withFlow=buy=>[...before,...b].map(x=>({...x,volume:10,takerBuyVolume:buy}));
 const now=first+6*m+1000;
 const a=minuteStructureStudy({receipt:r,bars:withFlow(7),now});
 assert.equal(a.models.FLOW_RECOVERY.minute,6);
 assert.equal(a.models.FLOW_RECOVERY.pressure.buy5,70);
 assert.equal(a.models.OPPOSED_FLOW_RECOVERY.state,'WATCH');
 const other=minuteStructureStudy({receipt:r,bars:withFlow(3),now});
 assert.equal(other.models.OPPOSED_FLOW_RECOVERY.minute,6);
 assert.equal(other.models.FLOW_RECOVERY.state,'WATCH');
 const missing=minuteStructureStudy({receipt:r,bars:b,now});
 assert.equal(missing.models.RECOVERY.minute,6);
 assert.equal(missing.models.FLOW_RECOVERY.state,'MISSING');
 assert.equal(missing.models.OPPOSED_FLOW_RECOVERY.state,'MISSING');
});

test('stable bounded events retain decision timing and matched immediate control',()=>{
 const b=bars([100,99.98,99.95,99.90,99.88,99.94,...Array(25).fill(100.3)]);
 const receipt={...r,id:'a'.repeat(32),symbol:'DOGEUSDT'};
 const input={source:'FORECAST',receipt};
 const at=first+6*m+1000,study=minuteStructureStudy({receipt,bars:b,now:at});
 const a=summarizeMinuteStructure([{...input,minuteStructure:study}],at);
 assert.equal(a.events.filter(e=>e.phase==='CANDIDATE'&&e.model==='RECOVERY').length,1);
 const later=first+22*m+1000,done=minuteStructureStudy({receipt,bars:b,now:later});
 const e=summarizeMinuteStructure([{...input,minuteStructure:done}],later).events.find(e=>e.model==='RECOVERY'&&e.phase==='OUTCOME');
 assert.equal(e.key,receipt.id+'|RECOVERY|outcome');assert.equal(e.netBps,-26);
 assert.ok(Number.isFinite(e.immediateNetBps));assert.equal(e.decisionAt,first+6*m);
 assert.equal(summarizeMinuteStructure([{...input,minuteStructure:done}],later+2*m).events.length,0);
});
