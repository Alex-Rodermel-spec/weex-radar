import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {freezeV110FutureEntrySetup,normalizeV110FutureEntrySetup,
 summarizeV110FutureEntryStudy,V110_FUTURE_ENTRY_POLICY as policy}
 from '../lib/v110-future-entry-shadow.mjs';
import {collectV110EarlyControl,mergeV110EarlyControl}
 from '../lib/v110-early-control-journal.mjs';
import {encryptJournal,decryptJournalArchive} from '../lib/journal-core.mjs';

const MIN=60000,FIVE=5*MIN,now=Date.UTC(2026,10,28,18,7,30);
const later=now+20*MIN;
const frozen=(side='SHORT_BIAS')=>({
 available:true,exchange:'WEEX',symbol:'BTCUSDT',timeframes:[
  {intervalMinutes:1,closedAt:Math.floor((now-1000)/MIN)*MIN,
   direction:side,price:100,rsi14:side==='SHORT_BIAS'?43:57,
   lastCandleBodyBps:side==='SHORT_BIAS'?-7:7,relativeVolume:1.6},
  {intervalMinutes:5,closedAt:Math.floor((now-1000)/FIVE)*FIVE,
   direction:side,price:100,relativeVolume:1.1},
  {intervalMinutes:10,closedAt:Math.floor((now-1000)/(10*MIN))*10*MIN,
   direction:side,price:100}
 ]
});
test('freeze 5/15 hypothesis from CLOSED 1m candle, volume and five-minute trend',()=>{
 const s=freezeV110FutureEntrySetup(frozen(),now);
 assert.equal(s.status,'POSSIBLE_IN_5_OR_15');
 assert.equal(s.direction,'SHORT_BIAS');
 assert.equal(s.frozenAt,now);
 assert.equal(s.evidence.oneMinuteVolumeRatio,1.6);
 assert.equal(s.evidence.oneMinuteBodySignedBps,7);
 assert.equal(s.reason,'PASS');
 assert.equal(policy.extraMarketRequests,0);
 assert.equal(policy.automaticPromotion,false);
 assert.equal(policy.ordersSent,0);
 assert.equal(policy.newNtfy,false);
 const uncertain=frozen();uncertain.timeframes[0].relativeVolume=1;
 assert.equal(freezeV110FutureEntrySetup(uncertain,now).reason,'INSUFFICIENT_1M_VOLUME');
 const opposite=frozen();opposite.timeframes[1].direction='LONG_BIAS';
 assert.equal(freezeV110FutureEntrySetup(opposite,now).reason,'OPPOSING_5M');
 const exhausted=frozen();exhausted.timeframes[0].rsi14=20;
 assert.equal(freezeV110FutureEntrySetup(exhausted,now).reason,'RSI_EXHAUSTED');
 const chase=frozen();chase.timeframes[0].lastCandleBodyBps=-55;
 assert.equal(freezeV110FutureEntrySetup(chase,now).reason,'SMALL_OR_EXTENDED_BODY');
 const stale=frozen();stale.timeframes[0].closedAt-=3*MIN;
 assert.equal(freezeV110FutureEntrySetup(stale,now),null);
 const unclosed=frozen();unclosed.timeframes[1].closedAt+=FIVE;
 assert.equal(freezeV110FutureEntrySetup(unclosed,now),null);
});
test('same 20m OIDC scan captures frozen setups, old encrypted archive remains backward compatible',async()=>{
 const reader=async(symbol)=>{
  const d=frozen();d.symbol=symbol;return d;
 };
 const scan=await collectV110EarlyControl(now,{reader});
 assert.equal(scan.fresh.length,4);
 assert.ok(scan.fresh.every(r=>r.entrySetup?.status==='POSSIBLE_IN_5_OR_15'));
 const stored=mergeV110EarlyControl([],scan.fresh,null,now);
 assert.equal(stored.rows.length,4);
 assert.ok(stored.rows.every(r=>r.horizons[15].status==='PENDING'));
 const env={NTFY_TOPIC:'t'.repeat(32),PUSH_CRON_KEY:'s'.repeat(40)};
 const sealed=encryptJournal([],env,[],[],[],[],stored.rows);
 assert.equal(JSON.stringify(sealed).includes('POSSIBLE_IN_5_OR_15'),false);
 const decoded=decryptJournalArchive(sealed,env);
 assert.deepEqual(decoded.earlyControlRows,stored.rows);
 const legacy=stored.rows.map(({entrySetup,...r})=>r);
 const old=mergeV110EarlyControl(legacy,[],null,now);
 assert.ok(old.rows.every(r=>!Object.hasOwn(r,'entrySetup')));
 assert.equal(summarizeV110FutureEntryStudy(old.rows,[],later).archivedSamples,0);
});
test('no future lookahead; actual sent 5m notices are separate from move proxies',async()=>{
 const reader=async symbol=>({...frozen(),symbol});
 const scanned=await collectV110EarlyControl(now,{reader});
 const stored=mergeV110EarlyControl([],scanned.fresh,null,now);
 const start=Math.ceil(now/MIN)*MIN;
 const bars=Array.from({length:16},(_,i)=>({
  time:start+i*MIN,closeTime:start+(i+1)*MIN,
  open:100,high:100,low:99.7,close:99.7
 }));
 const observed=new Map(scanned.fresh.map(x=>[x.symbol,bars]));
 const before=mergeV110EarlyControl(stored.rows,[],observed,now+3*MIN);
 assert.ok(before.rows.every(r=>r.horizons[5].status==='PENDING'));
 const scored=mergeV110EarlyControl(before.rows,[],observed,later);
 assert.ok(scored.rows.every(r=>r.horizons[5].status==='OBSERVED'));
 assert.ok(scored.rows.every(r=>r.horizons[15].status==='OBSERVED'));
 const [example]=scored.rows;
 const knownSent=[{symbol:example.symbol,direction:'SHORT',sentAt:now+4*MIN},
  {symbol:example.symbol,direction:'LONG',sentAt:now+2*MIN},
  {symbol:example.symbol,direction:'SHORT',sentAt:now+16*MIN}];
 const summary=summarizeV110FutureEntryStudy(scored.rows,knownSent,later);
 assert.equal(summary.archivedSamples,4);
 assert.equal(summary.candidateCount,4);
 assert.equal(summary.panels.possible.horizons[5].observed,4);
 assert.equal(summary.panels.possible.horizons[5].withHypotheticalCostBuffer,4);
 assert.equal(summary.panels.possible.horizons[5].matchingActuallySent5mNotices,1);
 assert.equal(summary.panels.possible.horizons[15].matchingActuallySent5mNotices,1);
 assert.equal(summary.panels.possible.horizons[5].costBufferPct,null,
  'four samples cannot imply a validated opportunity rate');
 assert.equal(summary.accuracyValidated,false);
 assert.equal(summary.profitValidated,false);
 assert.equal(summary.live108Changes,0);
 assert.equal(summary.phoneAlerts,0);
 const missing=mergeV110EarlyControl(stored.rows,[],new Map(),now+126*MIN);
 const unknown=summarizeV110FutureEntryStudy(missing.rows,[],now+126*MIN);
 assert.equal(unknown.panels.possible.horizons[15].noData,4);
 assert.equal(unknown.panels.possible.horizons[15].withHypotheticalCostBuffer,0);
});
test('no ntfy, trade, paid services, or extra cron; report is independent and audit-only',()=>{
 const src=readFileSync(new URL('../lib/v110-future-entry-shadow.mjs',import.meta.url),'utf8');
 const route=readFileSync(new URL('../lib/journal-route.mjs',import.meta.url),'utf8');
 const early=readFileSync(new URL('../lib/v110-early-control-journal.mjs',import.meta.url),'utf8');
 for(const forbidden of ['fetch(', 'ntfy.sh','publishNtfy','placeOrder',
  'trade-confirm','/capi/v3/order','process.env','@vercel/blob'])
  assert.equal(src.includes(forbidden),false,forbidden);
 assert.match(route,/futureEntry5m15m:summarizeV110FutureEntryStudy\(earlyControlRows,confirmedAuditRows,now\)/);
 assert.match(early,/const setup=freezeV110FutureEntrySetup\(d,now\)/);
 assert.match(early,/entrySetup:setup/);
 assert.equal(policy.scannedMarketsPer20m,4);
 assert.equal(policy.newCron,false);
});

test('first frozen rejection reason separates strong favorable and adverse closes, deduplicates and excludes pending',()=>{
 const setup=freezeV110FutureEntrySetup(frozen(),now);
 const weak=frozen();weak.timeframes[0].relativeVolume=1;
 const rejected=freezeV110FutureEntrySetup(weak,now);
 const row=(id,entrySetup,signedBps)=>({id,symbol:'BTCUSDT',direction:entrySetup.direction,
  frozenAt:now,entrySetup,horizons:{5:{status:'OBSERVED',signedBps},
  15:{status:'PENDING'}}});
 const a=row('a',rejected,100),b=row('b',rejected,-50),c=row('c',setup,50);
 const s=summarizeV110FutureEntryStudy([a,a,b,c],[],later);
 const d=s.rejectionDiagnostics;
 assert.equal(d.INSUFFICIENT_1M_VOLUME.total,2);
 assert.equal(d.INSUFFICIENT_1M_VOLUME.horizons[5].strongDirectionalClose,1);
 assert.equal(d.INSUFFICIENT_1M_VOLUME.horizons[5].veryStrongDirectionalClose,1);
 assert.equal(d.INSUFFICIENT_1M_VOLUME.horizons[5].adverseAtLeast50Bps,1);
 assert.equal(d.INSUFFICIENT_1M_VOLUME.horizons[5].strongDirectionalPct,null);
 assert.equal(d.INSUFFICIENT_1M_VOLUME.horizons[15].observed,0);
 assert.equal(d.PASS.horizons[5].strongDirectionalClose,1);
 assert.equal(s.candidateCount,1);
 assert.equal(s.live108Changes,0);
});
