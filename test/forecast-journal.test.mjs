import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
import {
 parsePublishedForecast,normalizeForecastMinutes,evaluatePublishedForecast,
 mergeForecastArchive,summarizeForecastArchive,FORECAST_HORIZONS,berlinDayKey,
 recentForecastResearch,recoverArchivedForecasts
} from '../lib/forecast-journal.mjs';
import {encryptJournal,decryptJournalArchive,summarizeJournal} from '../lib/journal-core.mjs';
import {forecastTopic} from '../lib/forecast-ntfy.mjs';

const MIN=60000;
const now=Date.UTC(2026,10,10,18,45,40);
const env={NTFY_TOPIC:'p'.repeat(32),PUSH_CRON_KEY:'k'.repeat(40)};
const topic=forecastTopic(env);
const origin=now-45*MIN-40000;
const sentAt=Math.floor(origin/1000)*1000;
const notice={
 event:'message',topic,time:sentAt/1000,
 sequence_id:'a'.repeat(32),
 title:'🔮 🔵 ОБЫЧНЫЙ ПРОГНОЗ · BTCUSDT SHORT',
 message:'📉 СЦЕНАРИЙ SHORT · WEEX Futures\n1М / 5М / 10М: совпадение направления\nЦена 1М: 100.00 USDT · свеча 18:00\nRSI14: 41 / 40 / 40'
};
const emitted=parsePublishedForecast(notice,topic,now);
const start=Math.ceil((sentAt+1)/MIN)*MIN;
function futureRaw(){
 return Array.from({length:40},(_,i)=>{
  const close=i<8?100.01:i<9?99.99:i<10?99.8:i<14?99.78:99.7;
  return [start+i*MIN,100,Math.max(close,100)+.02,Math.min(close,100)-.02,close,500];
 });
}
test('Berlin today includes local midnight, not UTC midnight, and respects DST',()=>{
 assert.equal(berlinDayKey(Date.parse('2026-11-10T22:59:00Z')),'2026-11-10');
 assert.equal(berlinDayKey(Date.parse('2026-11-10T23:30:00Z')),'2026-11-11');
 assert.equal(berlinDayKey(Date.parse('2026-11-11T22:30:00Z')),'2026-11-11');
 assert.equal(berlinDayKey(Date.parse('2026-11-11T23:00:00Z')),'2026-11-12');
 assert.equal(berlinDayKey(Date.parse('2026-06-30T21:59:00Z')),'2026-06-30');
 assert.equal(berlinDayKey(Date.parse('2026-06-30T22:01:00Z')),'2026-07-01');
 const at=Date.parse('2026-11-11T14:00:00Z');
 const complete=evaluatePublishedForecast(emitted,normalizeForecastMinutes(futureRaw(),now),now);
 const mk=(id,sentAt,direction,level,v2Timing)=>({
  ...complete,id,sentAt:Date.parse(sentAt),direction,strength:level,v2Timing
 });
 const two=[
  mk('1'.repeat(32),'2026-11-10T23:30:00Z','LONG','STANDARD','LATE'),
  mk('2'.repeat(32),'2026-11-11T12:00:00Z','SHORT','STRONG','CLEAR'),
  mk('3'.repeat(32),'2026-11-10T22:59:00Z','SHORT','STANDARD',null),
  mk('4'.repeat(32),'2026-11-11T23:30:00Z','LONG','STRONG','LATE')
 ];
 const sum=summarizeForecastArchive(two,at).today;
 assert.equal(sum.dateBerlin,'2026-11-11');
 assert.equal(sum.timeZone,'Europe/Berlin');
 assert.equal(sum.total,2);
 assert.equal(sum.byDirection.LONG.total,1);
 assert.equal(sum.byDirection.SHORT.total,1);
 assert.equal(sum.byStrength.STRONG.total,1);
 assert.equal(sum.v2Timing.LATE,1);
 assert.equal(sum.v2Timing.CLEAR,1);
 assert.equal(sum.at5m.observed,2);
});

test('parse only genuine sent private forecast notices (not trading alerts)',()=>{
 assert.equal(emitted.symbol,'BTCUSDT');
 assert.equal(emitted.direction,'SHORT');
 assert.equal(emitted.strength,'STANDARD');
 assert.equal(emitted.reference,100);
 assert.equal(parsePublishedForecast({...notice,topic:'wrong'},topic,now),null);
 assert.equal(parsePublishedForecast({...notice,title:'🟢 LONG BTCUSDT'},topic,now),null);
 assert.equal(parsePublishedForecast({...notice,message:'Trade @ 100'},topic,now),null);
 assert.equal(parsePublishedForecast({...notice,sequence_id:'wrong'},topic,now),null);
 const backfill=parsePublishedForecast({...notice,time:Math.floor((now-6*60*MIN)/1000)},topic,now);
 assert.ok(backfill,'genuine overnight notices remain recoverable');
 assert.equal(parsePublishedForecast({...notice,time:Math.floor((now-13*60*MIN)/1000)},topic,now),null);
});
test('message-time V2 timing is parsed without inventing labels for old notices',()=>{
 const late=parsePublishedForecast({...notice,message:notice.message+
  '\n🧪 V2: возможное опоздание — не догоняй цену'},topic,now);
 const clear=parsePublishedForecast({...notice,message:notice.message+
  '\n🧪 V2: явных признаков опоздания не найдено (не гарантия)'},topic,now);
 const unknown=parsePublishedForecast({...notice,message:notice.message+
  '\n🧪 V2: недостаточно данных для оценки опоздания'},topic,now);
 assert.equal(emitted.v2Timing,null);
 assert.equal(late.v2Timing,'LATE');
 assert.equal(clear.v2Timing,'CLEAR');
 assert.equal(unknown.v2Timing,'UNKNOWN');
 const forged=parsePublishedForecast({...notice,message:notice.message+
  '\n🧪 V2: 100% точный'},topic,now);
 assert.equal(forged.v2Timing,null);
 const caution=parsePublishedForecast({...notice,title:
  '🔮 🟡 ПОВЫШЕННЫЙ РИСК · BTCUSDT SHORT',
  message:notice.message+'\n🧪 V2: возможное опоздание — не догоняй цену'},topic,now);
 assert.equal(caution.v2Timing,null);
});
test('V2 cohorts survive archive merge/encryption, keep legacy separate and exclude missing bars',()=>{
 const raw=normalizeForecastMinutes(futureRaw(),now);
 const messages=[
  {...emitted,id:'1'.repeat(32),v2Timing:'LATE'},
  {...emitted,id:'2'.repeat(32),v2Timing:'CLEAR'},
  {...emitted,id:'3'.repeat(32),v2Timing:'UNKNOWN'},
  {...emitted,id:'4'.repeat(32),v2Timing:null},
  {...emitted,id:'5'.repeat(32),v2Timing:'LATE',strength:'STRONG'}
 ];
 const rows=messages.map((m,i)=>evaluatePublishedForecast(m,i===2?[]:raw,now));
 const first=mergeForecastArchive([],rows,now);
 const restored=decryptJournalArchive(encryptJournal([],env,[],first.rows),env).forecastRows;
 const groups=summarizeForecastArchive(restored,now).windows[30].byV2Timing;
 assert.equal(groups.LATE.total,2);
 assert.equal(groups.CLEAR.total,1);
 assert.equal(groups.UNKNOWN.total,1);
 assert.equal(groups.NOT_RECORDED.total,1);
 assert.equal(groups.UNKNOWN.at5m.noData,1);
 assert.equal(groups.UNKNOWN.at5m.observed,0);
 assert.equal(groups.LATE.byStrength.STRONG.total,1);
 assert.equal(groups.LATE.byStrength.STANDARD.total,1);
 assert.equal(groups.CLEAR.at15m.observed,1);
 const replay=mergeForecastArchive(first.rows,
  [evaluatePublishedForecast({...messages[0],v2Timing:null},raw,now)],now);
 assert.equal(replay.rows.find(x=>x.id===messages[0].id).v2Timing,'LATE');
 const upgrade=mergeForecastArchive(
  [evaluatePublishedForecast({...messages[3],v2Timing:null},raw,now)],
  [evaluatePublishedForecast({...messages[3],v2Timing:'CLEAR'},raw,now)],now);
 assert.equal(upgrade.rows[0].v2Timing,'CLEAR');
 assert.equal(upgrade.updated,1);
});

test('later move begins on 10th closed 1m candle, not assumed immediately',()=>{
 const bars=normalizeForecastMinutes(futureRaw(),now);
 const outcome=evaluatePublishedForecast(emitted,bars,now);
 assert.equal(outcome.windows[1].status,'OBSERVED');
 assert.ok(outcome.windows[1].moveBps<0);
 assert.equal(outcome.windows[5].moveBps<0,true);
 assert.equal(outcome.windows[10].status,'OBSERVED');
 assert.ok(outcome.windows[10].moveBps>0);
 assert.equal(outcome.firstFavorable10bpsMinute,10);
 assert.equal(outcome.windows[15].status,'OBSERVED');
 assert.equal(outcome.windows[30].status,'OBSERVED');
 const report=summarizeForecastArchive([outcome],now).windows[30];
 assert.equal(report.at10m.favorablePct,100);
 assert.equal(report.at5m.favorablePct,0);
 assert.equal(report.firstFavorable10bps.from10to15,1);
 assert.equal(report.byStrength.STANDARD.at10m.favorablePct,100);
 assert.equal(report.byDirection.SHORT.total,1);
 assert.equal(report.byDirection.SHORT.at10m.favorablePct,100);
 assert.equal(report.byDirection.LONG.at10m.observed,0);
});
test('directional hypothesis never conflates LONG and SHORT or counts missing candles as losses',()=>{
 const bars=normalizeForecastMinutes(futureRaw(),now);
 const short=evaluatePublishedForecast(emitted,bars,now);
 const long=evaluatePublishedForecast({...emitted,id:'c'.repeat(32),direction:'LONG'},bars,now);
 const missing=evaluatePublishedForecast({...emitted,id:'d'.repeat(32),direction:'LONG'},[],now);
 const out=summarizeForecastArchive([short,long,missing],now).windows[30];
 assert.equal(out.byDirection.SHORT.total,1);
 assert.equal(out.byDirection.LONG.total,2);
 assert.equal(out.byDirection.SHORT.at10m.favorablePct,100);
 assert.equal(out.byDirection.LONG.at10m.favorablePct,0);
 assert.equal(out.byDirection.LONG.at10m.observed,1);
 assert.equal(out.byDirection.LONG.at10m.noData,1);
 assert.equal(out.byDirection.SHORT.at10m.observed+out.byDirection.LONG.at10m.observed,out.at10m.observed);
 assert.equal(out.byDirection.LONG.before15m.observed,0);
});

test('future/unclosed or gapped candles never become wins',()=>{
 const raw=futureRaw();
 raw.splice(7,1);
 const data=normalizeForecastMinutes(raw,now);
 const missing=evaluatePublishedForecast(emitted,data,now);
 assert.equal(missing.windows[5].status,'OBSERVED');
 assert.equal(missing.windows[10].status,'NO_DATA');
 assert.equal(missing.firstFavorable10bpsMinute,null);
 const premature=evaluatePublishedForecast(emitted,normalizeForecastMinutes(futureRaw(),start+7*MIN),start+7*MIN);
 assert.equal(premature.windows[10].status,'PENDING');
 assert.equal(premature.windows[30].status,'PENDING');
});
test('merge preserves first measurement, adds 15/30m and encrypts whole archive',()=>{
 const first=evaluatePublishedForecast(emitted,normalizeForecastMinutes(futureRaw(),start+12*MIN+1000),start+12*MIN+1000);
 const complete=evaluatePublishedForecast(emitted,normalizeForecastMinutes(futureRaw(),now),now);
 const newArchive=mergeForecastArchive([], [first],now);
 assert.equal(newArchive.added,1);
 assert.equal(newArchive.rows[0].windows[30].status,'PENDING');
 const updated=mergeForecastArchive(newArchive.rows,[complete],now);
 assert.equal(updated.rows[0].windows[30].status,'OBSERVED');
 assert.equal(updated.rows[0].windows[10].moveBps,first.windows[10].moveBps);
 assert.equal(updated.updated,1);
 const emptyOld=mergeForecastArchive(updated.rows, [first],now);
 assert.equal(emptyOld.changed,false);
 const sealed=encryptJournal([],env,[],updated.rows);
 assert.ok(!JSON.stringify(sealed).includes('BTCUSDT'));
 const opened=decryptJournalArchive(sealed,env);
 assert.equal(opened.forecastRows[0].symbol,'BTCUSDT');
 assert.equal(summarizeJournal([],now,[],opened.forecastRows).forecastStudy.archivedForecasts,1);
 assert.deepEqual(decryptJournalArchive(encryptJournal([],env),env).forecastRows,[]);
});

test('compare 5m manual chart forecast quality: already moved BEFORE alert vs subsequent aligned 5m closes',()=>{
 const boundary=Math.floor(sentAt/MIN)*MIN;
 // 16 complete 1m bars preceding the timestamp: decline already in progress.
 const prior=Array.from({length:16},(_,n)=>{
  const distance=15-n;
  const close=distance>5?101-(15-distance)*.08:100.2-(5-distance)*.04;
  return [boundary-(distance+1)*MIN,close,close+.02,close-.02,close,100];
 });
 const bars=normalizeForecastMinutes([...prior,...futureRaw()],now);
 const result=evaluatePublishedForecast(emitted,bars,now);
 // SHORT was already down 20bps/99bps in the preceding 5m/15m.
 assert.ok(result.preMove5mBps>=19&&result.preMove5mBps<=21);
 assert.ok(result.preMove15mBps>=98&&result.preMove15mBps<=100);
 assert.equal(result.aligned5m[1].status,'OBSERVED');
 assert.ok(result.aligned5m[1].moveBps<0);
 assert.ok(result.aligned5m[2].moveBps>0);
 assert.ok(result.aligned5m[3].moveBps>0);
 const report=summarizeForecastArchive([result],now).windows[30].byStrength.STANDARD;
 assert.equal(report.before15m.already10bpsPct,100);
 assert.equal(report.alignedFirst5m.favorablePct,0);
 assert.equal(report.alignedSecond5m.favorablePct,100);
 assert.equal(report.alignedThird5m.favorablePct,100);
 const sealed=encryptJournal([],env,[],[result]);
 const decoded=decryptJournalArchive(sealed,env).forecastRows[0];
 assert.equal(decoded.preMove15mBps,result.preMove15mBps);
 assert.equal(decoded.aligned5m[2].moveBps,result.aligned5m[2].moveBps);
});
test('overnight notices survive a failed writer but never become invented wins',()=>{
 const older=parsePublishedForecast({...notice,sequence_id:'b'.repeat(32),
  time:Math.floor((now-6*60*MIN)/1000)},topic,now);
 assert.ok(older);
 const audited=evaluatePublishedForecast(older,normalizeForecastMinutes(futureRaw(),now),now);
 for(const h of FORECAST_HORIZONS)assert.equal(audited.windows[h].status,'NO_DATA');
 const merged=mergeForecastArchive([], [audited],now);
 assert.equal(merged.added,1);
 const summary=summarizeForecastArchive(merged.rows,now).windows[30];
 assert.equal(summary.total,1);
 assert.equal(summary.at5m.noData,1);
 assert.equal(summary.at5m.observed,0);
});
test('missing pre-alert 1m data yields unknown prior momentum, not an invented early forecast',()=>{
 const result=evaluatePublishedForecast(emitted,normalizeForecastMinutes(futureRaw(),now),now);
 assert.equal(result.preMove5mBps,null);
 assert.equal(result.preMove15mBps,null);
 const outdated=mergeForecastArchive([], [result],now);
 assert.equal(outdated.rows[0].preMove15mBps,null);
 assert.equal(outdated.rows[0].aligned5m[2].status,'OBSERVED');
 const fromTooEarly=evaluatePublishedForecast(emitted,normalizeForecastMinutes(futureRaw(),start+2*MIN),start+2*MIN);
 assert.equal(fromTooEarly.aligned5m[1].status,'PENDING');
});

test('collector reads separate private topic plus WEEX public klines only',async()=>{
 const seen=[];
 const fake=async url=>{
  seen.push(String(url));
  if(String(url).includes('ntfy.sh/'))return {ok:true,text:async()=>JSON.stringify(notice)};
  return {ok:true,text:async()=>JSON.stringify(futureRaw())};
 };
 const v=await recentForecastResearch(now,{fetchImpl:fake,env});
 assert.equal(v.seen,1);
 assert.equal(v.rows.length,1);
 assert.equal(v.rows[0].firstFavorable10bpsMinute,10);
 assert.equal(seen.length,2);
 assert.ok(seen.some(x=>x.includes('interval=1m&limit=125')));
 assert.ok(seen.some(x=>x.includes('since=12h')));
 assert.ok(seen.every(x=>!x.includes('/order')));
});
test('forecast audit is isolated from trading, cron and phone push',()=>{
 const route=readFileSync(new URL('../lib/journal-route.mjs',import.meta.url),'utf8');
 const script=readFileSync(new URL('../history.html',import.meta.url),'utf8').match(/<script>([\s\S]*?)<\/script>/);
 const source=readFileSync(new URL('../lib/forecast-journal.mjs',import.meta.url),'utf8');
 assert.deepEqual(FORECAST_HORIZONS,[1,5,10,15,20,30]);
 assert.match(route,/recentForecastResearch/);
 assert.match(route,/encryptJournal\(merged.rows,process.env,earlyMerged.rows,\s*forecastMerged.rows,confirmedMerged.rows,leadLagMerged.rows,\s*earlyControlMerged.rows,\s*v5IndependentMerged.rows,\s*frozenStrongTrial,\s*autoCalibration.state,\s*pressureMerged.rows,\s*pressurePhone.setup\)/);
 assert.ok(script);
 assert.doesNotThrow(()=>new Script(script[1]));
 for(const pattern of [/placeOrder/,/trade-confirm/,/trade-prepare/,/capi\/v3\/order/,/NTFY_TOPIC\s*=/]){
  assert.doesNotMatch(source,pattern);
 }
});


test('historical repair obtains only closed WEEX candles for archived NO_DATA forecasts',async()=>{
 const oldSentAt=now-6*60*MIN-40000;
 const old={...emitted,id:'b'.repeat(32),sentAt:oldSentAt};
 const stale=evaluatePublishedForecast(old,[],now);
 assert.equal(stale.windows[5].status,'NO_DATA');
 const bound=Math.floor(oldSentAt/MIN)*MIN;
 const first=Math.ceil((oldSentAt+1)/MIN)*MIN;
 const historic=[
  ...Array.from({length:16},(_,i)=>{
   const close=i<15?100.3:100.02;
   return [bound-(16-i)*MIN,100.2,100.4,99.9,close,500];
  }),
  ...Array.from({length:34},(_,i)=>
   [first+i*MIN,100,100.1,99.7,99.8,500])
 ];
 assert.equal(normalizeForecastMinutes(historic,now).length,0,
  'normal collector still rejects stale candles');
 const urls=[];
 const fake=async url=>{
  urls.push(String(url));
  return {ok:true,text:async()=>JSON.stringify(historic)};
 };
 const recovery=await recoverArchivedForecasts([stale],now,{fetchImpl:fake});
 assert.equal(recovery.attempted,1);
 assert.equal(recovery.failed,0);
 assert.equal(recovery.rows.length,1);
 assert.equal(recovery.rows[0].windows[5].status,'OBSERVED');
 assert.equal(recovery.rows[0].windows[15].status,'OBSERVED');
 assert.equal(recovery.rows[0].windows[30].status,'OBSERVED');
 assert.ok(recovery.rows[0].windows[15].moveBps>0);
 assert.equal(recovery.rows[0].preMove15mBps!==null,true);
 assert.match(urls[0],/\/market\/historyKlines\?/);
 assert.match(urls[0],/priceType=LAST/);
 assert.ok(urls[0].includes('startTime='+(bound-62*MIN)));
 assert.ok(urls[0].includes('endTime='));
 const merged=mergeForecastArchive([stale],recovery.rows,now);
 assert.equal(merged.updated,1);
 assert.equal(merged.rows[0].windows[15].status,'OBSERVED');
 assert.equal(merged.rows[0].direction,'SHORT');
 assert.equal(merged.rows[0].reference,100);
 assert.equal(summarizeForecastArchive(merged.rows,now).windows[30].at5m.observed,1);
});
test('historical repair has a six-request budget and safely ignores wrong-time or missing candles',async()=>{
 const old=now-8*60*MIN;
 const archive=Array.from({length:18},(_,i)=>evaluatePublishedForecast(
  {...emitted,id:i.toString(16).padStart(32,'0'),sentAt:old-i*MIN},[],now));
 let requests=0;
 const mock=async()=>{
  requests++;
  // Exchange returned current candles even though historic time was requested:
  // those must not be counted as matching old forecasts.
  return {ok:true,text:async()=>JSON.stringify(futureRaw())};
 };
 const first=await recoverArchivedForecasts(archive,now,{fetchImpl:mock});
 assert.equal(first.attempted,6);
 assert.equal(requests,6);
 assert.equal(first.failed,0);
 assert.equal(first.rows.length,0);
 const failed=await recoverArchivedForecasts([archive[0]],now,{
  fetchImpl:async()=>{throw Error('network outage')}
 });
 assert.equal(failed.attempted,1);
 assert.equal(failed.failed,1);
 assert.equal(failed.rows.length,0);
 const unchanged=mergeForecastArchive(archive,[],now);
 assert.equal(unchanged.rows.length,archive.length);
 assert.equal(unchanged.rows.every(r=>r.windows[5].status==='NO_DATA'),true);
});

test('20m and first favorable 15–19m movement are measured only after publication',()=>{
 const candles=Array.from({length:40},(_,i)=>{
  const close=i<16?100.02:99.8; // first -20 bps at the 17th closed minute
  return [start+i*MIN,100.02,Math.max(100.02,close)+.01,
   Math.min(100.02,close)-.01,close,500];
 });
 const rows=normalizeForecastMinutes(candles,now);
 const result=evaluatePublishedForecast(emitted,rows,now);
 assert.equal(result.windows[15].status,'OBSERVED');
 assert.ok(result.windows[15].moveBps<0);
 assert.equal(result.windows[20].status,'OBSERVED');
 assert.ok(result.windows[20].moveBps>0);
 assert.equal(result.firstFavorable10bpsMinute,17);
 const report=summarizeForecastArchive([result],now).windows[30];
 assert.equal(report.firstFavorable10bps.from15to19,1);
 assert.equal(report.firstFavorable10bps.from20to30,0);
 assert.equal(report.at20m.favorablePct,100);
 const noFuture=evaluatePublishedForecast(emitted,
  normalizeForecastMinutes(candles,start+18*MIN),start+18*MIN);
 assert.equal(noFuture.windows[20].status,'PENDING');
});

test('legacy encrypted forecast archive lacking 20m survives upgrade and can be repaired',()=>{
 const full=evaluatePublishedForecast(emitted,normalizeForecastMinutes(futureRaw(),now),now);
 const legacy={...full,windows:{...full.windows}};
 delete legacy.windows[20];
 const stored=encryptJournal([],env,[],[legacy]);
 const restored=decryptJournalArchive(stored,env).forecastRows;
 assert.equal(restored.length,1);
 const normalized=mergeForecastArchive(restored,[],now);
 assert.equal(normalized.rows.length,1);
 assert.equal(normalized.rows[0].windows[20].status,'NO_DATA');
 assert.equal(normalized.rows[0].windows[15].moveBps,full.windows[15].moveBps);
 assert.equal(normalized.rows[0].windows[30].moveBps,full.windows[30].moveBps);
 const repaired=mergeForecastArchive(normalized.rows,[full],now);
 assert.equal(repaired.rows[0].windows[20].status,'OBSERVED');
 assert.equal(repaired.rows[0].windows[20].moveBps,full.windows[20].moveBps);
 assert.equal(summarizeForecastArchive(repaired.rows,now).windows[30].at20m.observed,1);
});

test('new WEEX markets are archived as forecasts but are not trading radar markets',()=>{
 const newNotice={...notice,title:'🔮 🔵 ОБЫЧНЫЙ ПРОГНОЗ · XAUUSDT SHORT',
  sequence_id:'f'.repeat(32)};
 const result=parsePublishedForecast(newNotice,topic,now);
 assert.equal(result?.symbol,'XAUUSDT');
 assert.equal(result.direction,'SHORT');
 const audit=evaluatePublishedForecast(result,normalizeForecastMinutes(futureRaw(),now),now);
 assert.equal(mergeForecastArchive([],[audit],now).rows[0].symbol,'XAUUSDT');
 const excluded=parsePublishedForecast(
  {...newNotice,title:'🔮 🔵 ОБЫЧНЫЙ ПРОГНОЗ · FORDUSDT SHORT'},topic,now);
 assert.equal(excluded,null);
 const script=readFileSync(new URL('../history.html',import.meta.url),'utf8');
 assert.match(script,/id="forecast20"/);
 assert.match(script,/id="forecast15to19"/);
 assert.match(script,/\[1,5,10,15,20,30\]/);
});

test('rolling 24h counts only exact prior day and gives ordinary LONG/SHORT first 0.1% times',()=>{
 const base=evaluatePublishedForecast(emitted,normalizeForecastMinutes(futureRaw(),now),now);
 assert.equal(base.windows[30].status,'OBSERVED');
 const mk=(id,ageMin,strength,direction,first,adverse,pre5)=>({
  ...base,id:id.repeat(32),sentAt:now-ageMin*MIN,strength,direction,
  firstFavorable10bpsMinute:first,firstAdverse10bpsMinute:adverse,
  preMove5mBps:pre5
 });
 const input=[
  mk('1',65,'STANDARD','SHORT',3,null,15),
  mk('2',175,'STANDARD','LONG',17,4,-2),
  mk('3',1200,'STRONG','LONG',null,6,0),
  mk('4',1500,'STANDARD','SHORT',2,null,25)
 ];
 const study=summarizeForecastArchive(input,now);
 const rolling=study.windows[1];
 assert.ok(rolling);
 assert.equal(rolling.total,3);
 assert.equal(study.windows[30].total,4);
 const standard=rolling.byStrength.STANDARD;
 assert.equal(standard.total,2);
 assert.equal(standard.byDirection.LONG.total,1);
 assert.equal(standard.byDirection.SHORT.total,1);
 assert.equal(standard.before5m.already10bps,1);
 assert.equal(standard.firstMove30m.complete30m,2);
 assert.equal(standard.firstMove30m.reached10bps,2);
 assert.equal(standard.firstMove30m.in1to5,1);
 assert.equal(standard.firstMove30m.in16to20,1);
 assert.equal(standard.firstMove30m.medianMinutesIfReached,10);
 assert.equal(standard.firstMove30m.favorableBeforeAdverse,1);
 assert.equal(standard.firstMove30m.adverseBeforeFavorable,1);
 assert.equal(rolling.byStrength.STRONG.firstMove30m.noFavorable10bps,1);
});

test('six asset groups and post-rollout 30m measurements are independent, including empty groups',()=>{
 const base=evaluatePublishedForecast(emitted,normalizeForecastMinutes(futureRaw(),now),now);
 const assessmentNow=Date.UTC(2026,10,12,16,0);
 const sample=(id,symbol,level,at)=>({
  ...base,id:id.repeat(32),symbol,strength:level,sentAt:at,
  firstFavorable10bpsMinute:4,firstAdverse10bpsMinute:9,
  preMove5mBps:4
 });
 const early=sample('1','BTCUSDT','STRONG',Date.UTC(2026,10,12,14,20));
 const recent=sample('2','1000PEPEUSDT','STANDARD',Date.UTC(2026,10,12,15,10));
 const metal=sample('3','XAUUSDT','STANDARD',Date.UTC(2026,10,12,15,15));
 const equity=sample('4','CSCOUSDT','STRONG',Date.UTC(2026,10,12,15,20));
 const a=summarizeForecastArchive([early,recent,metal,equity],assessmentNow).windows[1];
 assert.equal(a.total,4);
 assert.equal(Object.keys(a.byMarketGroup).length,6);
 assert.equal(Object.values(a.byMarketGroup).reduce((sum,x)=>sum+x.total,0),4);
 assert.deepEqual(a.byMarketGroup.MEME_CRYPTO.symbols,['1000PEPEUSDT']);
 assert.equal(a.byMarketGroup.MEME_CRYPTO.byStrength.STANDARD.total,1);
 assert.equal(a.byMarketGroup.METALS.at30m.observed,1);
 assert.equal(a.byMarketGroup.EQUITY_DERIVED.byStrength.STRONG.at30m.observed,1);
 assert.equal(a.byMarketGroup.FX_DERIVED.total,0);
 assert.equal(a.byMarketGroup.FX_DERIVED.at30m.favorablePct,null);
 assert.equal(a.postSafeguardCohort.count,3);
 assert.equal(a.postSafeguardCohort.at30m.observed,3);
 assert.equal(a.postSafeguardCohort.byMarketGroup.MAJOR_CRYPTO.total,0);
 assert.match(a.postSafeguardCohort.labeling,/NOT persisted build version/);
});

test('encrypted archive can capture 30m/60m directional move already finished BEFORE ntfy alert',()=>{
 const boundary=Math.floor(sentAt/MIN)*MIN;
 // Close-to-close decline in prior hour. All candles precede publishing,
 // with no forward data in either the 30m or 60m momentum.
 const prior=Array.from({length:61},(_,i)=>{
  const age=60-i,close=100+age*.025;
  return [boundary-(age+1)*MIN,close,close+.04,close-.04,close,40];
 });
 const all=normalizeForecastMinutes([...prior,...futureRaw()],now);
 const scored=evaluatePublishedForecast(emitted,all,now);
 assert.ok(scored.preMove30mBps>70&&scored.preMove30mBps<80);
 assert.ok(scored.preMove60mBps>140&&scored.preMove60mBps<155);
 const encrypted=encryptJournal([],env,[],[scored]);
 assert.ok(!JSON.stringify(encrypted).includes('preMove60mBps'));
 const restored=decryptJournalArchive(encrypted,env).forecastRows[0];
 assert.equal(restored.preMove30mBps,scored.preMove30mBps);
 assert.equal(restored.preMove60mBps,scored.preMove60mBps);
 const summary=summarizeForecastArchive([restored],now).windows[30];
 assert.equal(summary.before60m.observed,1);
 assert.equal(summary.before60m.already100bps,1);
 assert.equal(summary.before30m.already30bps,1);
 assert.equal(summary.before60m.already200bps,0);
 assert.equal(summary.byDirection.SHORT.before60m.already100bps,1);
});
test('old archive missing 30/60m pre-alert fields stays UNKNOWN until historical candles repair it',()=>{
 const base=evaluatePublishedForecast(emitted,normalizeForecastMinutes(futureRaw(),now),now);
 const legacy={...base};
 delete legacy.preMove30mBps;
 delete legacy.preMove60mBps;
 const prior=Array.from({length:61},(_,i)=>{
  const age=60-i,close=100+age*.025,boundary=Math.floor(sentAt/MIN)*MIN;
  return [boundary-(age+1)*MIN,close,close+.04,close-.04,close,40];
 });
 const recovered=evaluatePublishedForecast(emitted,
  normalizeForecastMinutes([...prior,...futureRaw()],now),now);
 const before=mergeForecastArchive([],[legacy],now);
 assert.equal(before.rows[0].preMove30mBps,null);
 assert.equal(before.rows[0].preMove60mBps,null);
 const after=mergeForecastArchive(before.rows,[recovered],now);
 assert.equal(after.updated,1);
 assert.equal(after.rows[0].preMove30mBps,recovered.preMove30mBps);
 assert.equal(after.rows[0].preMove60mBps,recovered.preMove60mBps);
 assert.equal(mergeForecastArchive(after.rows,[legacy],now).changed,false);
 const missingRecent=normalizeForecastMinutes([...prior.slice(1),...futureRaw()],now);
 assert.equal(evaluatePublishedForecast(emitted,missingRecent,now).preMove60mBps,null,
  'missing minute cannot silently be called a clean early warning');
});

test('strong close path captures a 7m target before 10m retracement and preceding adverse move',()=>{
 const raw=Array.from({length:30},(_,i)=>{
  const close=i===2?100.6:i===6?99.4:i===8?98.9:100;
  return [start+i*MIN,100,Math.max(100,close),Math.min(100,close),close,500];
 });
 const bars=normalizeForecastMinutes(raw,now);
 const outcome=evaluatePublishedForecast(emitted,bars,now);
 assert.equal(outcome.windows[10].moveBps,0);
 assert.deepEqual(outcome.strongClosePath,{n:30,f50:7,f100:9,a50:3});
 const partial=evaluatePublishedForecast(emitted,bars,start+5*MIN+1000);
 assert.deepEqual(partial.strongClosePath,{n:5,f50:null,f100:null,a50:3});
 const merged=mergeForecastArchive([partial],[outcome],now);
 assert.deepEqual(merged.rows[0].strongClosePath,outcome.strongClosePath);
 const rotated=mergeForecastArchive(merged.rows,[partial],now);
 assert.equal(rotated.changed,false);
 const opened=decryptJournalArchive(encryptJournal([],env,[],merged.rows),env);
 assert.deepEqual(opened.forecastRows[0].strongClosePath,outcome.strongClosePath);
 const missing=evaluatePublishedForecast(emitted,bars.filter(b=>b.time!==start+4*MIN),now);
 assert.deepEqual(missing.strongClosePath,{n:4,f50:null,f100:null,a50:3});
});


test('historical recovery restores a missing timing grid even when legacy horizons are complete',async()=>{
 const sentAt=now-6*60*MIN-40000,first=Math.ceil((sentAt+1)/MIN)*MIN,bound=Math.floor(sentAt/MIN)*MIN;
 const raw=[
  ...Array.from({length:62},(_,i)=>[bound-(62-i)*MIN,100,100.1,99.9,100,500]),
  ...Array.from({length:30},(_,i)=>[first+i*MIN,100,100.1,99.8,99.9,500])
 ];
 const candles=normalizeForecastMinutes(raw,now,90*86400000);
 const complete=evaluatePublishedForecast({...emitted,id:'f'.repeat(32),sentAt},candles,now);
 assert.ok(complete.entryTimingGrid);
 const old={...complete};delete old.entryTimingGrid;
 let calls=0;
 const r=await recoverArchivedForecasts([old],now,{budget:2,fetchImpl:async()=>{calls++;return {ok:true,text:async()=>JSON.stringify(raw)}}});
 assert.equal(calls,1);assert.equal(r.attempted,1);
 assert.deepEqual(r.rows[0].entryTimingGrid,complete.entryTimingGrid);
 const merged=mergeForecastArchive([old],r.rows,now);
 assert.deepEqual(merged.rows[0].entryTimingGrid,complete.entryTimingGrid);
 assert.equal(merged.rows[0].sentAt,sentAt);
 await assert.rejects(recoverArchivedForecasts([old],now,{budget:7}),/INVALID_ARCHIVE/);
});


test('one historical request restores multiple complete same-market grids without relabeling receipts',async()=>{
 const sentAt=now-6*60*MIN-40000,first=Math.ceil((sentAt+1)/MIN)*MIN;
 const raw=Array.from({length:94},(_,i)=>[first+(i-62)*MIN,100,100.1,99.8,99.9,500]);
 const candles=normalizeForecastMinutes(raw,now,90*86400000);
 const complete=(id,symbol,direction='SHORT')=>evaluatePublishedForecast(
  {...emitted,id,symbol,direction,sentAt},candles,now);
 const a=complete('1'.repeat(32),'BTCUSDT'),b=complete('2'.repeat(32),'BTCUSDT','LONG');
 const missing=x=>{const r={...x};delete r.entryTimingGrid;return r};
 let calls=0;
 const mock=async url=>{
  calls++;const u=new URL(url);
  const start=Number(u.searchParams.get('startTime')),end=Number(u.searchParams.get('endTime'));
  return {ok:true,text:async()=>JSON.stringify(raw.filter(c=>c[0]>=start&&c[0]<=end))};
 };
 const r=await recoverArchivedForecasts([missing(a),missing(b)],now,{budget:1,fetchImpl:mock});
 assert.equal(calls,1);assert.equal(r.attempted,1);assert.equal(r.reused,1);
 assert.equal(r.rows.length,2);
 const merged=mergeForecastArchive([missing(a),missing(b)],r.rows,now);
 for(const original of [a,b]){
  const restored=merged.rows.find(x=>x.id===original.id);
  assert.deepEqual(restored.entryTimingGrid,original.entryTimingGrid);
  assert.deepEqual(restored.windows,original.windows);
  assert.equal(restored.direction,original.direction);
  assert.equal(restored.sentAt,original.sentAt);
 }
 const other=complete('3'.repeat(32),'ETHUSDT');
 const different=await recoverArchivedForecasts([missing(a),missing(other)],now,{budget:1,fetchImpl:mock});
 assert.equal(different.reused,0);assert.equal(different.rows.length,1);
 const incomplete=await recoverArchivedForecasts([missing(a),missing(b)],now,{
  budget:1,fetchImpl:async()=>({ok:true,text:async()=>JSON.stringify(raw.filter(c=>c[0]!==first+7*MIN))})
 });
 assert.equal(incomplete.reused,0);
 assert.ok(incomplete.rows.every(x=>!x.entryTimingGrid));
 const sorted=[missing(a),missing(b)];
 const peerIndex=1-(Math.floor(now/(20*MIN))%2);
 sorted[peerIndex]={...sorted[peerIndex],windows:{...sorted[peerIndex].windows,15:{status:'OBSERVED',moveBps:999}}};
 const inconsistent=await recoverArchivedForecasts(sorted,now,{budget:1,fetchImpl:mock});
 assert.equal(inconsistent.reused,0);
 assert.equal(inconsistent.rows.length,1);
});
