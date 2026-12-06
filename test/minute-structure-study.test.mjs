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
