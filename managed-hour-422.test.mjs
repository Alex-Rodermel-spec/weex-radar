import test from 'node:test';
import assert from 'node:assert/strict';
import {runClosedExitReplay375,matureHour375} from './lib/closed-exit-replay-375.mjs';
const M=60000,slot=Date.UTC(2026,11,26,1,54),range=matureHour375({slot});
function fixture(d=1){
 const entryAt=range.from,symbol='BTCUSDT';
 const t={arm:'MANAGED_422',symbol,id:'a',direction:d===1?'LONG':'SHORT',entryAt,exitAt:entryAt+7*M,
  entryPrice:100,exitPrice:100-2*d,effectiveExitPrice:100-2*d,stop:100-6*d,take1:100+6*d,target:100+12*d,
  costBps:20,notional:100,netBeforeFunding:-2.2,reason:'STRUCTURE',partialAt:null};
 const active={slot,startAt:entryAt-M,state:'MODEL_RUNNING',initial:1000,balance:997.8,history:[t]};
 const paper420={slot,policy:'weex-paper-epoch-420-v1',margin:50,currency:'EUR',state:'MODEL_RUNNING',ordersSent:0,notTrade:true,active};
 const bars=Array.from({length:240},(_,i)=>{
  const o=100+d*(i<6?0:i<8?-2:3),c=100+d*(i<5?0:i<7?-2:3);
  return {t:entryAt+i*M,o,c,l:Math.min(o,c)-1,h:Math.max(o,c)+1};
 });
 const rows=a=>[{symbol,closedBars:a}];
 return {batch:{slot,paper420,rows:rows(bars.slice(160))},older:{slot:range.archiveSlot,rows:rows(structuredClone(bars.slice(0,180)))},t};
}
for(const d of [1,-1])test('matched structure '+d,async()=>{
 const {batch,older,t}=fixture(d),before=structuredClone(batch);
 let reads=0;
 const r=await runClosedExitReplay375(batch,slot,async at=>{reads++;assert.equal(at,range.archiveSlot);return older;});
 assert.equal(reads,1);assert.deepEqual(batch,before);assert.equal(r.matched,1);
 const g=r.byDirection[t.direction];
 assert.equal(Object.keys(g).length,6);assert.ok(Math.abs(g[5].net+.2)<1e-8);
 assert.ok(Math.abs(g[240].structureDelta-5)<1e-8);assert.ok(Math.abs(g[15].stress-2.7)<1e-8);
 assert.equal(r.ordersSent,0);assert.equal(r.automaticPromotion,false);
});
test('conflicting bars and price mismatch are excluded',async()=>{
 const {batch,older,t}=fixture();
 t.exitPrice=99;
 assert.equal((await runClosedExitReplay375(batch,slot,async()=>older)).mismatch,1);
 older.rows[0].closedBars[170].h++;
 assert.equal((await runClosedExitReplay375(batch,slot,async()=>older)).missing,1);
});
test('invalid active ledger never falls back or reads',async()=>{
 const {batch}=fixture();batch.paper420.active.balance=800;
 let reads=0;
 const r=await runClosedExitReplay375(batch,slot,async()=>{reads++});
 assert.equal(r.state,'UNAVAILABLE');assert.equal(r.source,'paper420');assert.equal(reads,0);
});
test('a later stop still applies without structure',async()=>{
 const {batch,older}=fixture();older.rows[0].closedBars[10].l=93;
 const r=await runClosedExitReplay375(batch,slot,async()=>older);
 assert.ok(Math.abs(r.byDirection.LONG[30].net+6.2)<1e-8);
});
test('partial and protected stop are retained',async()=>{
 const {batch,older}=fixture();older.rows[0].closedBars[10].h=107;older.rows[0].closedBars[11].l=100;
 const r=await runClosedExitReplay375(batch,slot,async()=>older);
 assert.ok(Math.abs(r.byDirection.LONG[30].net-2.95)<1e-8);
});

import {paired425} from './lib/closed-exit-replay-375.mjs';
for(const side of [1,-1])test('archive parity and recovery '+side,()=>{
 const {batch,older,t}=fixture(side);t.plannedLevel=100;
 const r=paired425([t],[batch,older]);
 assert.equal(r.matched,1);
 const g=Object.values(r.groups)[0];
 assert.ok(Math.abs(g.hold120.net-2.8)<1e-8);
 assert.equal(g.reclaim5.fills,0);
 assert.equal(g.delay10.fills,0);
 t.exitPrice=20;
 assert.equal(paired425([t],[batch,older]).mismatch,1);
});
