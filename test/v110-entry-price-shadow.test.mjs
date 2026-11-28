import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {freezeV110EntryPrice,scoreV110EntryPrice,
 normalizeV110EntryPrice,summarizeV110EntryPriceStudy,
 V110_ENTRY_PRICE_POLICY as policy} from '../lib/v110-entry-price-shadow.mjs';
import {collectV110EarlyControl,mergeV110EarlyControl} from '../lib/v110-early-control-journal.mjs';
import {normalizeFollowerMinutes} from '../lib/v110-follower-journal.mjs';
import {encryptJournal,decryptJournalArchive} from '../lib/journal-core.mjs';
const M=60000,F=5*M,now=Date.UTC(2026,10,28,18,7,30),future=now+17*M;
const build=(dir='SHORT_BIAS')=>({
 available:true,exchange:'WEEX',symbol:'BTCUSDT',
 timeframes:[
  {intervalMinutes:1,direction:dir,closedAt:Math.floor((now-1000)/M)*M,
   price:100,atr14:.12,relativeVolume:1.5,
   lastCandleBodyBps:dir==='SHORT_BIAS'?-8:8,rsi14:dir==='SHORT_BIAS'?43:58},
  {intervalMinutes:5,direction:dir,
   closedAt:Math.floor((now-1000)/F)*F,
   price:100,ema20:dir==='SHORT_BIAS'?100.1:99.9,
   relativeVolume:1.1},
  {intervalMinutes:10,direction:dir,
   closedAt:Math.floor((now-1000)/(10*M))*10*M,price:100}
 ]
});
const setup=(dir='SHORT_BIAS')=>({frozenAt:now,direction:dir,status:'POSSIBLE_IN_5_OR_15'});
const plans=dir=>freezeV110EntryPrice(build(dir),setup(dir),now);
const start=Math.ceil((now+1)/M)*M;
function bars(entryAt=1,exitAt=2,outcome='TARGET'){
 const plan=plans(),a=[];
 for(let i=0;i<15;i++){
  let o=100.0,h=100.03,l=99.96,c=100;
  if(i===entryAt){o=100.06;h=plan.entry+.01;l=100.04;c=100.08;}
  if(i===exitAt){
   o=99.5;h=100.09;l=outcome==='TARGET'?plan.take-.04:99.4;
   c=99.4;
   if(outcome==='STOP'){o=100.1;h=plan.stop+.04;l=99.99;c=100.18;}
  }
  a.push({time:start+i*M,closeTime:start+(i+1)*M,open:o,high:h,low:l,close:c});
 }
 return a;
}
test('LONG and SHORT freeze concrete entry, stop, target BEFORE future; no fake exchange fill',()=>{
 for(const dir of ['LONG_BIAS','SHORT_BIAS']){
  const p=plans(dir);
  assert.ok(p);
  assert.equal(p.direction,dir);
  assert.equal(p.frozenAt,now);
  assert.equal(p.basis,'CLOSED_5M_EMA20_RETEST');
  assert.equal(p.entry,dir==='SHORT_BIAS'?100.1:99.9);
  assert.ok(dir==='SHORT_BIAS'?p.take<p.entry&&p.entry<p.stop:
   p.stop<p.entry&&p.entry<p.take);
  assert.ok(p.targetBps>=60);
  assert.equal(p.assumedRoundTripCostBps,22);
  assert.deepEqual(normalizeV110EntryPrice(p,setup(dir),now),p);
 }
 const missing=build();delete missing.timeframes[0].atr14;
 assert.equal(freezeV110EntryPrice(missing,setup(),now),null);
 assert.equal(freezeV110EntryPrice(build(),setup(),now-150000),null);
 assert.equal(policy.noTradingChanges,true);
});
test('first real future 1m high/low touch then later target; not just correct close direction',()=>{
 const p=plans(),futureBars=bars();
 assert.equal(scoreV110EntryPrice(p,futureBars,now+3*M,5).status,'PENDING');
 assert.deepEqual(scoreV110EntryPrice(p,futureBars,future,5),
  {status:'TARGET',touchedAt:start+2*M});
 assert.deepEqual(scoreV110EntryPrice(p,futureBars,future,15),
  {status:'TARGET',touchedAt:start+2*M});
 const nt=bars(100,101);
 assert.deepEqual(scoreV110EntryPrice(p,nt,future,5),
  {status:'NOT_TOUCHED',touchedAt:null});
 const loss=bars(1,2,'STOP');
 assert.equal(scoreV110EntryPrice(p,loss,future,5).status,'STOP');
 assert.equal(scoreV110EntryPrice(p,loss,future,15).status,'STOP');
});
test('never count an unknown first entry/exit sequence or both exit outcomes as win',()=>{
 const p=plans(),b=bars();
 b[1]={...b[1],high:p.entry+.2,low:p.take-.01,open:100.02,close:99.9};
 assert.equal(scoreV110EntryPrice(p,b,future,5).status,'AMBIGUOUS');
 const c=bars();
 c[2]={...c[2],open:100.2,high:p.stop+.03,low:p.take-.04,close:100};
 assert.equal(scoreV110EntryPrice(p,c,future,5).status,'AMBIGUOUS');
 const gap=bars().filter(x=>x.time!==start+3*M);
 assert.equal(scoreV110EntryPrice(p,gap,future,5).status,'PENDING');
 const futureInjected=bars();
 futureInjected[2].closeTime=start+4*M;
 assert.equal(scoreV110EntryPrice(p,futureInjected,future,5).status,'PENDING');
 assert.equal(scoreV110EntryPrice(p,[...bars(),bars()[3]],future,5).status,'PENDING');
 assert.equal(scoreV110EntryPrice(p,bars(),now,5).status,'PENDING');
});
test('existing OIDC freeze, encrypted journal and strictly future score preserve old rows',async()=>{
 const reader=async symbol=>({...build(),symbol});
 const scan=await collectV110EarlyControl(now,{reader});
 assert.equal(scan.fresh.length,4);
 assert.ok(scan.fresh.every(r=>r.entryPricePlan?.entry===100.1));
 const stored=mergeV110EarlyControl([],scan.fresh,null,now);
 assert.ok(stored.rows.every(r=>r.entryPriceOutcomes[5].status==='PENDING'));
 const sample=bars(),result=mergeV110EarlyControl(stored.rows,[],
  new Map(scan.fresh.map(x=>[x.symbol,sample])),future);
 assert.ok(result.rows.every(r=>r.entryPriceOutcomes[5].status==='TARGET'));
 assert.ok(result.rows.every(r=>r.entryPriceOutcomes[15].status==='TARGET'));
 const again=mergeV110EarlyControl(result.rows,[],new Map(scan.fresh.map(x=>[x.symbol,bars(1,2,'STOP')])),future);
 assert.ok(again.rows.every(r=>r.entryPriceOutcomes[5].status==='TARGET'),
  'future replay cannot revise frozen outcomes');
 const env={NTFY_TOPIC:'t'.repeat(32),PUSH_CRON_KEY:'s'.repeat(40)};
 const encrypted=encryptJournal([],env,[],[],[],[],result.rows);
 assert.ok(!JSON.stringify(encrypted).includes('entryPricePlan'));
 const restored=decryptJournalArchive(encrypted,env);
 assert.deepEqual(restored.earlyControlRows,JSON.parse(JSON.stringify(result.rows)));
 // JSON intentionally normalizes -0 to 0; the encrypted archive is JSON.
 const before190=result.rows.map(({entryPricePlan,entryPriceOutcomes,...row})=>row);
 const legacy=mergeV110EarlyControl(before190,[],null,future);
 assert.ok(legacy.rows.every(r=>!Object.hasOwn(r,'entryPricePlan')));
 const report=summarizeV110EntryPriceStudy(result.rows,future);
 assert.equal(report.archivedPlans,4);
 assert.equal(report.groups.possible.horizons[5].target,4);
 assert.equal(report.groups.possible.horizons[5].targetPctOfResolved,null);
 assert.equal(report.profitsProven,false);
 assert.equal(report.phoneAlerts,0);
 const missing=mergeV110EarlyControl(stored.rows,[],null,now+126*M);
 assert.equal(missing.rows[0].entryPriceOutcomes[15].status,'NO_DATA');
});
test('preserved historical WEEX 1m OHLC allows scoring without new market requests',()=>{
 const raw=bars().map(x=>[x.time,x.open,x.high,x.low,x.close,20]);
 const parsed=normalizeFollowerMinutes(raw,future);
 assert.equal(parsed.length,15);
 assert.ok(parsed.every(b=>b.high>0&&b.low>0));
 assert.equal(scoreV110EntryPrice(plans(),parsed,future,15).status,'TARGET');
 const module=readFileSync(new URL('../lib/v110-entry-price-shadow.mjs',import.meta.url),'utf8');
 const dispatcher=readFileSync(new URL('../api/push-dispatch.mjs',import.meta.url),'utf8');
 const journal=readFileSync(new URL('../lib/journal-route.mjs',import.meta.url),'utf8');
 assert.match(journal,/entryPrice5m15m:summarizeV110EntryPriceStudy\(earlyControlRows,now\)/);
 for(const forbidden of ['fetch(', 'process.env','ntfy.sh','placeOrder',
  'trade-confirm','@vercel/blob','/capi/v3/order']){
  assert.equal(module.includes(forbidden),false,forbidden);
 }
 assert.doesNotMatch(dispatcher,/entryPricePlan|V110_ENTRY_PRICE/);
});
