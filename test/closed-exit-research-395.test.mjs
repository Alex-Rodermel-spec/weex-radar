import test from 'node:test';
import assert from 'node:assert/strict';
import {closedExitReplay375,matureHour375,EXIT_ARMS395,runClosedExitReplay375} from '../lib/closed-exit-replay-375.mjs';
import {evaluateExitPath} from '../lib/scenario-timing-exit.mjs';
import {compareScenarioExits} from '../lib/scenario-exit-research.mjs';
import {replayPartial1R395} from '../lib/scenario-profit-capture.mjs';
const M=60000,slot=600*M,first=310*M;
const candle=(i,o=100,h=o,l=o,c=o)=>({t:first+i*M,o,h,l,c,v:10,b:5});
const path=()=>Array.from({length:240},(_,i)=>candle(i));
const mirror=b=>({...b,o:200-b.o,h:200-b.l,l:200-b.h,c:200-b.c});
const seed={d:1,first,stop:95,target:110,cost:25};
function fixture(bars,{direction='LONG',symbol='BTCUSDT',planned=first}={}){
 const d=direction==='LONG'?1:-1,entry=bars[0].o,exit=bars[29-(first-planned)/M].c;
 const trade={id:symbol, symbol,direction,arm:'DELAY_0',plannedEntryAt:planned,entryAt:first,exitAt:planned+30*M,entryPrice:entry,exitPrice:exit,stop:100-d*5,target:100+d*10,notional:100,costBps:25,netBeforeFunding:100*(10000*d*(exit/entry-1)-25)/10000,reason:'TIME'};
 const unifiedPilot={pilot:'weex-unified-paper-347-v1',state:'MODEL_RUNNING',initial:250,balance:250+trade.netBeforeFunding,startAt:first-M,slot,notTrade:true,ordersSent:0,history:[trade]};
 const batch={slot,unifiedPilot,rows:[{symbol,closedBars:bars.filter(b=>b.t>=slot-220*M)}]};
 const archiveSlot=matureHour375(batch).archiveSlot,older={slot:archiveSlot,rows:[{symbol,closedBars:bars.filter(b=>b.t<archiveSlot)}]};
 return {batch,older};
}
const row=(s,k,cohort)=> (cohort?s.byInstrumentDirection[cohort]:s.totals)[EXIT_ARMS395.indexOf(k)];
test('fixed ledger parity, fill-relative H30 vs planned H30, and H60 TP',()=>{
 const bars=path();bars[45]=candle(45,100,111,100,110);
 const {batch,older}=fixture(bars,{planned:first-5*M});
 const copy=structuredClone(batch);
 const r=closedExitReplay375(batch,older,slot+M);
 assert.deepEqual(batch,copy);assert.equal(r.state,'COMPLETE_DIAGNOSTIC');assert.equal(r.matched,1);
 const s=r.research395;assert.equal(s.selectionEligible,false);assert.equal(s.fundingVerified,false);assert.equal(s.universe.length,30);
 assert.equal(row(s,'BASE_30')[3],-.25);assert.equal(row(s,'H60')[3],9.75);
 assert.equal(row(s,'TP_SL_ONLY')[0],1);assert.equal(row(s,'TP_SL_ONLY')[3],9.75);
 assert.deepEqual(row(s,'H60','BTCUSDT/LONG'),row(s,'H60'));
});
test('bounded TP/SL-only is censored, not a realized exit; separate SHORT cohort',()=>{
 const bars=path().map(mirror),{batch,older}=fixture(bars,{direction:'SHORT',symbol:'LINKUSDT'});
 const r=closedExitReplay375(batch,older,slot);
 assert.equal(r.matched,1);const s=r.research395;
 assert.deepEqual(row(s,'TP_SL_ONLY','LINKUSDT/SHORT'),[0,1,0,0,0,0,0,-.25]);
 assert.equal(row(s,'H240')[3],-.25);
 assert.equal(row(s,'H240')[4],-.35);
});
test('missing candle and logged baseline mismatch never contribute a winner',()=>{
 let {batch,older}=fixture(path());older.rows[0].closedBars=older.rows[0].closedBars.filter(b=>b.t!==first+10*M);
 let r=closedExitReplay375(batch,older,slot);assert.equal(r.missing,1);assert.equal(row(r.research395,'H240')[0],0);
 ({batch,older}=fixture(path()));batch.unifiedPilot.history[0].exitPrice=101;
 r=closedExitReplay375(batch,older,slot);assert.equal(r.mismatch,1);assert.equal(row(r.research395,'H240')[0],0);
});
test('volume disagreement does not invalidate OHLC baseline or create volume evidence',()=>{
 const {batch,older}=fixture(path());
 const b=batch.rows[0].closedBars[0];batch.rows[0].closedBars[0]={...b,v:11};
 const r=closedExitReplay375(batch,older,slot);
 assert.equal(r.matched,1);assert.equal(row(r.research395,'VOLUME_REVERSAL')[2],1);assert.equal(row(r.research395,'H60')[0],1);
});
test('protection uses submitted modeled cost and is effective on next bar only',()=>{
 const bars=path();
 bars[0]=candle(0,100,106,99,105);bars[1]=candle(1,105,106,100,100.1);
 const v=evaluateExitPath(seed,bars,0,'PROTECT_1R',{horizon:240,costBps:25});
 assert.equal(v.reason,'PROTECTED_STOP');assert.equal(v.exitAt,first+2*M);assert.ok(Math.abs(v.exit-100.25)<1e-8);assert.ok(Math.abs(v.netBps)<1e-8);
 assert.equal(evaluateExitPath(seed,bars.slice(0,30),0,'BRACKET').exitAt,first+30*M);
 assert.equal(evaluateExitPath(seed,bars,0,'BRACKET'),null);
});
test('partial 1R charges weighted notional, uses stop-first ambiguity and next-bar protection',()=>{
 let bars=path();bars[0]=candle(0,100,106,99,105);bars[1]=candle(1,105,106,100,100.1);
 let v=replayPartial1R395(seed,bars,{horizon:240});
 assert.equal(v.partialTaken,true);assert.equal(v.reason,'PROTECTED_STOP');assert.ok(Math.abs(v.netBps-237.5)<1e-7);
 bars=path();bars[0]=candle(0,100,106,94,105);v=replayPartial1R395(seed,bars,{horizon:240});assert.equal(v.partialTaken,false);assert.equal(v.reason,'STOP');
 const short={...seed,d:-1,stop:105,target:90};bars=path();bars[0]=candle(0,100,106,99,105);bars[1]=candle(1,105,106,100,100.1);
 v=replayPartial1R395(short,bars.map(mirror),{horizon:240});assert.equal(v.partialTaken,true);assert.ok(Math.abs(v.netBps-237.5)<1e-7);
});
test('structure target confirmed only after pivot confirmation, no retrospective fill',()=>{
 const bars=path();bars[0]=candle(0,100,101,99,101);bars[1]=candle(1,101,103,100,102);bars[2]=candle(2,102,102.5,100,101);bars[3]=candle(3,101,103.1,100,102);
 const v=compareScenarioExits(seed,bars,{horizon:240,costBps:25,structureTarget:true}).arms.STRUCTURE_TARGET;
 assert.equal(v.reason,'TARGET');assert.equal(v.exit,103);assert.equal(v.exitAt,first+4*M);
 const short=compareScenarioExits({...seed,d:-1,stop:105,target:90},bars.map(mirror),{horizon:240,costBps:25,structureTarget:true}).arms.STRUCTURE_TARGET;
 assert.equal(short.exit,97);assert.equal(short.exitAt,first+4*M);
});
test('read bound remains one archived snapshot, no requests on empty ledger',async()=>{
 const {batch,older}=fixture(path());let reads=0;
 const read=async s=>{reads++;assert.equal(s,older.slot);return older;};
 const r=await runClosedExitReplay375(batch,slot,read);assert.equal(r.matched,1);assert.equal(reads,1);
 batch.unifiedPilot.history=[];batch.unifiedPilot.balance=250;
 const empty=await runClosedExitReplay375(batch,slot,read);assert.equal(empty.state,'NO_TRADES');assert.equal(reads,1);
});
