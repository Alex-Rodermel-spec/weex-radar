import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMarketPhoneReceipt} from '../lib/phone-market-receipt.mjs';
import {parseConfirmedNotification} from '../lib/signal-quality.mjs';
const m={event:'message',title:'🧠 MEGA BRAIN · ВХОДИ · BTCUSDT 🟢 LONG · МОДЕЛЬ 1М',time:Date.UTC(2026,11,6,21,0,0)/1000,message:'Источник: CRYPTO / TEST / NEXT_ZIGZAG_FLOW\nWEEX · NEXT · модель прошла внутреннюю forward-квалификацию\n📍 Вход: 100 USDT\nSL 99 · TP 102\nЧистый R/R (модель): 1.5:1\nГоризонт модели: 15 мин\n⏰ До 22:01:00 · сверь цену в WEEX'};
test('NEXT receipt is displayed without joining legacy performance statistics',()=>{
 const r=parseMarketPhoneReceipt(m);assert.equal(r.model,'NEXT');assert.equal(r.direction,'LONG');assert.equal(r.expiresAt,m.time*1000+60000);assert.equal(parseConfirmedNotification(m),null);
 assert.equal(parseMarketPhoneReceipt({...m,title:'TEST'}),null);
 assert.equal(parseMarketPhoneReceipt({...m,message:m.message.replace('SL 99','SL 101')}),null);
 assert.equal(parseMarketPhoneReceipt({...m,message:m.message.replace('WEEX · NEXT','BYBIT · NEXT')}),null);
});
