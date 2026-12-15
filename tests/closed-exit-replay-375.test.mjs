import test from 'node:test';
import assert from 'node:assert/strict';
import {matureHour375,closedExitReplay375,runClosedExitReplay375} from '../lib/closed-exit-replay-375.mjs';
const M=60000,slot=Date.UTC(2026,11,15,15,54);
const range=matureHour375({slot}),entryAt=range.from+10*M;
function fixture({short=false,collision=false,gap=false,delayed=false}={}){
 const d=short?-1:1,price=x=>100+d*x;
 const plannedEntryAt=entryAt-(delayed?5*M:0);
 const bar=t=>{
  const i=(t-entryAt)/M,c=price(i<30?.1:i<60?.2:i<120?.4:i<150?.6:2);
  if(i===2&&collision)return {t,o:100,h:102,l:98,c:100};
  if(i===2&&gap)return {t,o:price(-3),h:price(-3),l:price(-3),c:price(-3)};
  return {t,o:100,h:Math.max(100,c),l:Math.min(100,c),c};
 };
 const rows=end=>[{symbol:'BTCUSDT',closedBars:Array.from({length:220},(_,i)=>bar(end-(220-i)*M))}];
 const exitPrice=collision?price(-2):gap?price(-3):price(.1);
 const trade={id:'a',symbol:'BTCUSDT',direction:short?'SHORT':'LONG',arm:delayed?'DELAY_5':'DELAY_0',plannedEntryAt,entryAt,exitAt:collision?entryAt+3*M:gap?entryAt+2*M:plannedEntryAt+30*M,entryPrice:100,exitPrice,stop:price(-2),target:price(2),notional:100,costBps:20,netBeforeFunding:100*(d*10000*(exitPrice/100-1)-20)/10000,reason:collision?'STOP':gap?'STOP_GAP':'TIME'};
 const pilot={pilot:'weex-unified-paper-347-v1',state:'MODEL_RUNNING',initial:250,balance:250+trade.netBeforeFunding,startAt:range.from-M,slot,notTrade:true,ordersSent:0,history:[trade]};
 return {batch:{slot,rows:rows(slot),unifiedPilot:pilot},older:{slot:range.archiveSlot,rows:rows(range.archiveSlot)},trade};
}
test('replay requires exact original entry and exit, then compares 60/120/240 from same fill',()=>{
 const {batch,older}=fixture();const r=closedExitReplay375(batch,older,slot);
 assert.equal(r.state,'COMPLETE_DIAGNOSTIC');assert.equal(r.expected,1);assert.equal(r.matched,1);
 assert.ok(Math.abs(r.variants.BASE_30.netBeforeFundingUSD+.1)<1e-8);
 assert.ok(Math.abs(r.variants.H120.netBeforeFundingUSD-.2)<1e-8);
 assert.ok(Math.abs(r.variants.H240.netBeforeFundingUSD-1.8)<1e-8);
 assert.ok(Math.abs(r.variants.H240.feeSensitivity[0].netUSD-1.96)<1e-8);
 assert.equal(r.variants.H240.reasons.TARGET,1);assert.equal(r.portfolioVerified,false);assert.equal(r.automaticPromotion,false);
});
test('short and delayed entries preserve original planned-clock baseline',()=>{
 for(const args of [{short:true},{delayed:true}]){const {batch,older}=fixture(args);const r=closedExitReplay375(batch,older,slot);assert.equal(r.matched,1);assert.equal(r.variants.H240.reasons.TARGET,1);}
});
test('same-candle conflict chooses stop and opening gap takes priority',()=>{
 for(const args of [{collision:true},{gap:true},{collision:true,short:true}]){const {batch,older,trade}=fixture(args);const r=closedExitReplay375(batch,older,slot);assert.equal(r.matched,1);for(const v of Object.values(r.variants)){assert.equal(v.reasons[trade.reason],1);assert.ok(Math.abs(v.netBeforeFundingUSD-trade.netBeforeFunding)<1e-8);}}
});
test('missing snapshot, conflicting candles, wrong entry and baseline are never wins',()=>{
 let {batch,older,trade}=fixture();
 assert.equal(closedExitReplay375(batch,null,slot).missing,1);
 const shared=older.rows[0].closedBars.find(b=>b.t===slot-190*M);assert.ok(shared);shared.h+=1;
 assert.equal(closedExitReplay375(batch,older,slot).missing,1);
 ({batch,older,trade}=fixture());trade.exitAt+=M;let r=closedExitReplay375(batch,older,slot);assert.equal(r.mismatch,1);assert.equal(r.matched,0);
 ({batch,older,trade}=fixture());trade.entryPrice=100.001;r=closedExitReplay375(batch,older,slot);assert.equal(r.reasons.ENTRY_PRICE_MISMATCH,1);
});
test('stale or unreconciled ledger is unavailable; no candidate means no extra read',async()=>{
 const {batch,older}=fixture();assert.equal(closedExitReplay375(batch,older,slot+6*M).state,'UNAVAILABLE');
 let reads=0;const read=async s=>{reads++;assert.equal(s,range.archiveSlot);return older;};
 const r=await runClosedExitReplay375(batch,slot,read);assert.equal(r.matched,1);assert.equal(reads,1);
 batch.unifiedPilot.history=[];batch.unifiedPilot.balance=250;
 assert.equal((await runClosedExitReplay375(batch,slot,read)).state,'NO_TRADES');assert.equal(reads,1);
 batch.unifiedPilot.balance=249;
 assert.equal((await runClosedExitReplay375(batch,slot,read)).state,'UNAVAILABLE');assert.equal(reads,1);
});
