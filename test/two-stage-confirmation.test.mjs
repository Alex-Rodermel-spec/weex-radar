import test from 'node:test';
import assert from 'node:assert/strict';
import {internalPrebreakTopic} from '../lib/internal-prebreak-topic.mjs';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {binaryPhoneNotice} from '../lib/binary-phone-alert.mjs';
import {TWO_STAGE_POLICY,expectedPrebreakIds,
 classifyTwoStageConfirmation,linkConfirmedForecasts}
 from '../lib/two-stage-confirmation.mjs';

const MIN=60_000;
const CLOSE=Date.UTC(2026,10,12,15,40,0);
const NOW=CLOSE+20_000;
const TOPIC='WR_Private_'+('a'.repeat(24));
function signal(patch={}){
 return {symbol:'XRPUSDT',exchange:'WEEX',status:'ok',
  level:'STRONG',direction:'SHORT',price:1.01,livePrice:1.01,candleCloseTime:CLOSE,
  expiresAt:CLOSE+180_000,indicators:{volumeRatio:1.6},
  closedFiveMinuteMoveBps:18,entryQuality:{ok:true},
  advisor:{status:'REVIEW'},costReview:{status:'PASS_ESTIMATE'},
  retest:{SHORT:{status:'UNKNOWN'}},...patch};
}
function earlyNotice(s=signal(),when=CLOSE-3*MIN){
 const bucket=Math.floor(when/(10*MIN));
 return {event:'message',topic:TOPIC,time:Math.floor(when/1000),
  sequence_id:createHash('sha256').update('early|'+
   ['WEEX',s.symbol,s.direction,'PRE_BREAK',bucket].join('|')).digest('hex').slice(0,32),
  title:'🔮 ПРОГНОЗ · '+s.symbol+' '+s.direction+' · 🔵 ОБЫЧНЫЙ · 🟡 ЖДАТЬ',
  message:'👀 НАБЛЮДАЙ. НЕ ВХОДИТЬ.\n🔑 Подтверждение: ниже 1.02'};
}
test('prior ordinary forecast and safe closed 5m confirm in same direction',()=>{
 const s=signal(),row=earlyNotice(s),res=classifyTwoStageConfirmation(s,[row],NOW);
 assert.ok(expectedPrebreakIds(s).includes(row.sequence_id));
 assert.equal(res.level,'STRONG');
 assert.equal(res.twoStage.stage,'CONFIRMED_AFTER_EARLY');
 assert.equal(res.twoStage.earlySentAt,row.time*1000);
 assert.equal(res.twoStage.group,'ALT_CRYPTO');
 assert.equal(res.twoStage.noAutoTrade,true);
 assert.equal(TWO_STAGE_POLICY.ordersSent,0);
});
test('5m strong cannot invent an earlier ordinary notification',()=>{
 const s=signal();
 for(const history of [
  [],[earlyNotice({...s,symbol:'BTCUSDT'})],
  [earlyNotice({...s,direction:'LONG'})],
  [earlyNotice(s,CLOSE+MIN)],
  [earlyNotice(s,CLOSE-16*MIN)],
  [{...earlyNotice(s),title:'A fake forecast'}],
  [{...earlyNotice(s),message:'No breakout threshold'}],
  [{...earlyNotice(s),time:null}],
  [{...earlyNotice(s),sequence_id:'a'.repeat(32)}]
 ]){
  const result=classifyTwoStageConfirmation(s,history,NOW);
  assert.equal(result.level,'NORMAL');
  assert.equal(result.twoStage.stage,'ORDINARY_5M');
 }
});
test('strong needs fresh closed 5m, modelled costs, volume and no chase',()=>{
 const row=earlyNotice();
 const variants=[
  {candleCloseTime:CLOSE+MIN},
  {candleCloseTime:CLOSE-5*MIN},
  {exchange:'Bybit'},
  {status:'unavailable'},
  {entryQuality:{ok:false}},
  {advisor:{status:'WAIT'}},
  {costReview:{status:'LOW_NET_RR'}},
  {indicators:{volumeRatio:1.1}},
  {closedFiveMinuteMoveBps:46},
  {closedFiveMinuteMoveBps:-1},
  {retest:{SHORT:{status:'FAILED'}}}
 ];
 for(const changes of variants){
  const got=classifyTwoStageConfirmation(signal(changes),[row],NOW);
  assert.equal(got.level,'NORMAL',JSON.stringify(changes));
 }
 assert.equal(classifyTwoStageConfirmation(signal(),[row],CLOSE+91_000).level,'NORMAL');
});
test('six separate groups have bounded evidence requirements',()=>{
 const names=['BTCUSDT','XRPUSDT','1000PEPEUSDT','XAUUSDT','EURUSDT','CSCOUSDT'];
 const groups=['MAJOR_CRYPTO','ALT_CRYPTO','MEME_CRYPTO','METALS','FX_DERIVED','EQUITY_DERIVED'];
 assert.equal(Object.keys(TWO_STAGE_POLICY.marketRules).length,6);
 for(let i=0;i<names.length;i++){
  const s=signal({symbol:names[i],indicators:{volumeRatio:5},
   closedFiveMinuteMoveBps:1});
  const result=classifyTwoStageConfirmation(s,[earlyNotice(s)],NOW);
  assert.equal(result.level,'STRONG');
  assert.equal(result.twoStage.group,groups[i]);
  const cap=TWO_STAGE_POLICY.marketRules[groups[i]].maxFiveMinuteMoveBps;
  assert.equal(classifyTwoStageConfirmation(
   {...s,closedFiveMinuteMoveBps:cap+0.1},[earlyNotice(s)],NOW).level,'NORMAL');
 }
});
test('ordinary historical signals are never promoted into strong',()=>{
 const s=signal({level:'NORMAL'});
 assert.equal(classifyTwoStageConfirmation(s,[earlyNotice(s)],NOW),s);
});
test('history link is checked only when strong candidate exists',async()=>{
 const s=signal(),row=earlyNotice(s);
 let calls=0;
 const fetchImpl=async(url,init)=>{
  calls++;assert.match(url,/since=20m$/);
  assert.equal(init.method,'GET');
  return {ok:true,text:async()=>JSON.stringify(row)+'\n'};
 };
 const a=await linkConfirmedForecasts([s,signal({level:'NORMAL'})],
  {now:NOW,env:{NTFY_TOPIC:TOPIC},fetchImpl});
 assert.equal(calls,2);
 assert.equal(a.linked,1);assert.equal(a.downgraded,0);
 assert.equal(a.historyAvailable,true);
 assert.equal(a.signals[0].level,'STRONG');
 assert.equal(a.signals[1].level,'NORMAL');
 await linkConfirmedForecasts([signal({level:'NORMAL'})],
  {now:NOW,env:{NTFY_TOPIC:TOPIC},fetchImpl});
 assert.equal(calls,2);
});
test('ntfy network or configuration failure safely downgrades strong',async()=>{
 const s=signal();
 const noTopic=await linkConfirmedForecasts([s],{now:NOW,env:{}});
 assert.equal(noTopic.signals[0].level,'NORMAL');
 assert.equal(noTopic.historyAvailable,false);
 const failed=await linkConfirmedForecasts([s],{
  now:NOW,env:{NTFY_TOPIC:TOPIC},
  fetchImpl:async()=>{throw Error('test temporary outage')}
 });
 assert.equal(failed.signals[0].level,'NORMAL');
 assert.equal(failed.historyAvailable,false);
 assert.equal(failed.ordersSent,0);
});
test('production hook sends ordinary pre-break and conservatively links strong',()=>{
 const early=readFileSync(new URL('../lib/early-push.mjs',import.meta.url),'utf8');
 const dispatch=readFileSync(new URL('../api/push-dispatch.mjs',import.meta.url),'utf8');
 const alerts=readFileSync(new URL('../lib/alert-presentation.mjs',import.meta.url),'utf8');
 assert.match(early,/await ntfySend\('early',coordinated.slice\(0,2\)\)/);
 assert.match(dispatch,/await linkConfirmedForecasts\(review.accepted/);
 assert.match(dispatch,/ntfySend\('confirmed',signals\)/);
 assert.match(alerts,/🔵 ОБЫЧНЫЙ/);
 assert.match(alerts,/CONFIRMED_AFTER_EARLY/);
 assert.doesNotMatch(early+dispatch+alerts,/\/capi\/v3\/order/);
});

test('styled early PRE_BREAK title links to later STRONG only with matching direction',()=>{
 const s=signal(),old=earlyNotice(s);
 const styled={...old,title:'🔮 ПРОГНОЗ · XRPUSDT 🟥 ⬇️ SHORT · 🔵 ОБЫЧНЫЙ · 🟡 ЖДАТЬ'};
 const wrongColor={...styled,title:'🔮 ПРОГНОЗ · XRPUSDT 🟩 ⬆️ SHORT · 🔵 ОБЫЧНЫЙ · 🟡 ЖДАТЬ'};
 const wrongSide={...styled,title:'🔮 ПРОГНОЗ · XRPUSDT 🟩 ⬆️ LONG · 🔵 ОБЫЧНЫЙ · 🟡 ЖДАТЬ'};
 for(const notice of [old,styled]){
  const result=classifyTwoStageConfirmation(s,[notice],NOW);
  assert.equal(result.level,'STRONG');
  assert.equal(result.twoStage.stage,'CONFIRMED_AFTER_EARLY');
 }
 for(const notice of [wrongColor,wrongSide]){
  const result=classifyTwoStageConfirmation(s,[notice],NOW);
  assert.equal(result.level,'NORMAL');
  assert.equal(result.twoStage.stage,'ORDINARY_5M');
 }
});

test('actual binary EARLY PRE_BREAK message can be linked to later safe 5m signal',()=>{
 const s=signal();
 const earlier=CLOSE-3*MIN;
 const early={...s,level:'EARLY_WATCH',watchType:'PRE_BREAK',
  livePrice:1.03,forecast:{mode:'PRE_BREAK_SCENARIO',direction:'SHORT',
   triggerPrice:1.02,invalidationPrice:1.04}};
 const notice=binaryPhoneNotice(early,{early:true,now:earlier});
 assert.equal(notice.decision,'DO_NOT_ENTER');
 assert.match(notice.title,/🔮 ПРОГНОЗ/);
 assert.match(notice.message,/Подтверждение: ниже/);
 const row={...earlyNotice(s,earlier),title:notice.title,message:notice.message};
 const linked=classifyTwoStageConfirmation(s,[row],NOW);
 assert.equal(linked.level,'STRONG');
 assert.equal(linked.twoStage.stage,'CONFIRMED_AFTER_EARLY');
 const wrong=binaryPhoneNotice({...early,forecast:{...early.forecast,direction:'LONG'}},{early:true,now:earlier});
 assert.equal(classifyTwoStageConfirmation(s,[{...row,title:wrong.title,message:wrong.message}],NOW).level,'NORMAL');
});

test('the printed breakout level must actually be crossed on both 5m close and live quote',()=>{
 const row=earlyNotice();
 for(const s of [signal({price:1.021}),signal({livePrice:1.021}),
  signal({price:1.02}),signal({price:null})]){
  assert.equal(classifyTwoStageConfirmation(s,[row],NOW).level,'NORMAL');
 }
 assert.equal(classifyTwoStageConfirmation(signal(),[row],NOW).level,'STRONG');
 const long=signal({direction:'LONG',price:1.03,livePrice:1.03});
 const longRow={...earlyNotice(long),message:'Подтверждение: выше 1,02'};
 assert.equal(classifyTwoStageConfirmation(long,[longRow],NOW).level,'STRONG');
 assert.equal(classifyTwoStageConfirmation({...long,livePrice:1.01},[longRow],NOW).level,'NORMAL');
});
test('early message states actual next and final 5m check rather than minute freshness expiry',()=>{
 const t=Date.UTC(2026,10,29,19,3,11);
 const s={...signal(),direction:'LONG',level:'EARLY_WATCH',watchType:'PRE_BREAK',
  forecast:{mode:'PRE_BREAK_SCENARIO',direction:'LONG',triggerPrice:0.950639,invalidationPrice:0.948}};
 const n=binaryPhoneNotice(s,{early:true,now:t,deadline:'20:04'});
 assert.match(n.message,/Следующая проверка 5М: 20:05/);
 assert.match(n.message,/Последняя проверка 5М: 20:15/);
 assert.match(n.message,/Подтверждение: выше 0\.950639/);
 assert.ok(!n.message.includes('20:04'));
 assert.ok(!n.title.includes('ЖДАТЬ'));
 assert.equal(n.decision,'DO_NOT_ENTER');
});

test('internal early receipt supports confirmation without phone delivery',async()=>{
 const s=signal(),internal=internalPrebreakTopic({NTFY_TOPIC:TOPIC});
 const r=await linkConfirmedForecasts([s],{now:NOW,env:{NTFY_TOPIC:TOPIC},fetchImpl:async url=>({ok:true,text:async()=>url.includes(internal)?JSON.stringify({...earlyNotice(s),topic:internal}):''})});
 assert.equal(r.linked,1);assert.equal(r.signals[0].level,'STRONG');
});
