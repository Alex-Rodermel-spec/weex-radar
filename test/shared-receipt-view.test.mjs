import test from 'node:test';
import assert from 'node:assert/strict';
import {receiptView,SOURCE} from '../shared-receipt-view.mjs';
const now=Date.UTC(2026,11,6,13,30);
const alert={symbol:'BTCUSDT',direction:'LONG',entry:100,stop:99,take:102,sentAt:now-60000,expiresAt:now+60000,decisionAtAlert:'CHECK'};
const payload=(signals,generatedAt=now)=>({source:SOURCE,view:'receipts',generatedAt,signals});
test('only actual receipt view, never scan output; stale response fails closed',()=>{
 assert.equal(receiptView(null,now).state,'UNAVAILABLE');
 assert.equal(receiptView({...payload([alert]),source:'scan'},now).state,'UNAVAILABLE');
 assert.equal(receiptView(payload([alert],now-30001),now).state,'UNAVAILABLE');
 const v=receiptView(payload([alert]),now);
 assert.equal(v.state,'CHECK');assert.equal(v.tradeReady,false);assert.equal(v.active.length,1);
});
test('deadline is taken from original notification and expires precisely',()=>{
 const a={...alert,expiresAt:now+1000};
 assert.equal(receiptView(payload([a]),now+999).active.length,1);
 assert.equal(receiptView(payload([a]),now+1000).recent[0].state,'EXPIRED');
 assert.equal(receiptView(payload([{...alert,expiresAt:null}]),now).recent[0].state,'UNKNOWN_DEADLINE');
 assert.equal(receiptView(payload([{...alert,expiresAt:now+240000}]),now).active.length,0);
});
test('latest receipt supersedes earlier candidate, blocked or unknown never grants entry',()=>{
 for(const decisionAtAlert of ['WAIT','SKIP','LEGACY','UNKNOWN']){
 const b={...alert,sentAt:now-1000,decisionAtAlert};
 const v=receiptView(payload([alert,b]),now);
 assert.equal(v.active.length,0);assert.equal(v.recent.length,1);
 }
 const v=receiptView(payload([{...alert,direction:'SHORT',stop:101,take:98}]),now);
 assert.equal(v.active[0].direction,'SHORT');
 assert.equal(receiptView(payload([{...alert,direction:'SHORT'}]),now).active.length,0);
});
