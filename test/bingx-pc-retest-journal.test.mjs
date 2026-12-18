import test from 'node:test';
import assert from 'node:assert/strict';
import {displayRow,paperPair} from '../lib/bingx-pc-retest-journal.mjs';
const M=60000,F=5*M,t=1796772900000;
test('PC shows missing candle without displaying stale price or direction',()=>{
 const r=displayRow({symbol:'BTCUSDT',journalVerified:false,error:'BINGX_109500'},{slot:t,now:t+120000,lastVerifiedClose:t-F,archived:true});
 assert.equal(r.decision,'NO_DATA');assert.equal(r.reason,'BINGX_109500');assert.equal(r.expectedClose,t);assert.equal(r.lastVerifiedClose,t-F);assert.equal(r.price,null);assert.equal(r.direction,null);
 const n=displayRow({symbol:'BTCUSDT',journalVerified:true,status:'OBSERVATION',gate:'NOT_DIRECTIONAL',candleCloseTime:t,price:100,id:'d'},{slot:t,now:t+120000});
 assert.equal(n.decision,'NO_SIGNAL');assert.equal(n.lastVerifiedClose,t);
 const c=displayRow({symbol:'ALGOUSDT',journalVerified:true,status:'CONFIRMED',gate:'PHONE_LONG_SHORT',direction:'SHORT',expiresAt:t+3*M,candleCloseTime:t,price:100,id:'id',delivery:'RELAY_ACCEPTED',ntfyId:'receipt',ownerPhoneConfirmed:true},{slot:t,now:t+5*M,archived:true});
 assert.equal(c.decision,'EXPIRED_CONFIRMATION');assert.equal(c.direction,'SHORT');assert.equal(c.ntfyId,'receipt');assert.equal(c.ownerPhoneConfirmed,true);
});
function fixture(direction='LONG',kind='touch'){
 let five=Array.from({length:12},(_,i)=>({t:t-(13-i)*F,o:100,h:101,l:99,c:100,v:10}));
 five.push({t:t-F,o:100,h:103,l:100,c:102,v:20});
 five.push({t,o:102,h:103,l:kind==='none'?101.5:100.9,c:kind==='cancel'?100.9:102,v:10},{t:t+F,o:102,h:104,l:101.5,c:103,v:10});
 let one=Array.from({length:60},(_,i)=>({t:t+(i-30)*M,o:102,h:103,l:101,c:102,v:2}));
 one.find(b=>b.t===t+M).o=102.2;one.find(b=>b.t===t+F+M).o=101.5;
 if(direction==='SHORT'){const flip=b=>({...b,o:200-b.o,h:200-b.l,l:200-b.h,c:200-b.c});five=five.map(flip);one=one.map(flip);}
 const last=five.find(b=>b.t===t-F);
 return {one,five,seed:{id:'actual',symbol:'ALGOUSDT',direction,candleCloseTime:t,observedAt:t+26000,candle:{open:last.o,high:last.h,low:last.l,close:last.c}}};
}
test('Both directions use original confirmed breakout and never fill before observation; fixed post-entry horizon and costs',()=>{
 for(const d of ['LONG','SHORT']){const f=fixture(d),r=paperPair(f.seed,f.one,f.five,t+30*M);
 assert.equal(r.paired,true);assert.equal(r.immediate.entry,t+M);assert.equal(r.retest.entry,t+F+M);assert.equal(r.immediate.exit-r.immediate.entry,15*M);assert.equal(r.retest.exit-r.retest.entry,15*M);assert.equal(r.costBps,20);assert.ok(r.entryImprovementBps>0);assert.equal(r.delayMinutes,5);assert.equal(r.ordersSent,0);assert.equal(r.marketPush,false);}
});
test('Retest cancellation and missing evidence never become hindsight fills',()=>{
 for(const [kind,state] of [['cancel','CANCEL_BACK_IN_RANGE'],['none','CANCEL_NO_RETURN']]){const f=fixture('LONG',kind),r=paperPair(f.seed,f.one,f.five,t+30*M);assert.equal(r.retest.state,state);assert.equal(r.paired,false);assert.equal(r.resolved,true);assert.equal(r.retest.entryPrice,undefined);}
 const f=fixture();assert.equal(paperPair(f.seed,f.one,f.five.filter(b=>b.t!==t),t+30*M).retest.state,'MISSING_RETURN_CANDLE');
 assert.throws(()=>paperPair({...f.seed,candle:{...f.seed.candle,close:999}},f.one,f.five,t+30*M),/ORIGINAL_BREAKOUT_CONTEXT/);
});
