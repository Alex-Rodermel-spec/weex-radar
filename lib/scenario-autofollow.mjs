// Automatic lifecycle notices for signed, actually published PRE_BREAK timers.
// Uses the existing shared WEEX 1m snapshot. No new market reads or trade gates.
import {createHash} from 'node:crypto';
import {verifyTimerToken,timerReceiptState,observeScenarioMarket} from './scenario-timer.mjs';
const MIN=60000,MAX=250000;
const seq=(id,phase)=>createHash('sha256').update('scenario-autofollow-v1|'+id+'|'+phase).digest('hex').slice(0,32);
export function scenarioFromReceipt(row,env,now){
 if(row?.event!=='message'||typeof row.sequence_id!=='string')return null;
 const links=[row.click,...(Array.isArray(row.actions)?row.actions.map(a=>a?.url):[])];
 for(const link of links){
  if(typeof link!=='string')continue;
  try{
   const u=new URL(link);
   if(u.origin!=='https://weex-radar.vercel.app'||u.pathname!=='/scenario-timer.html'||u.search)continue;
   const d=verifyTimerToken(u.hash.slice(1),now,env);
   if(d?.v===1&&d.id===row.sequence_id&&now<=d.deadline+5*MIN)return {d,link};
  }catch{}
 }
 return null;
}
export function scenarioFollowupDecision(d,receipt,market,now){
 if(receipt.receiptAt===null||receipt.linkedAt!==null)return null;
 if(market.status==='INVALIDATED')return {phase:'terminal',code:'INVALIDATED',
  title:'❌ НЕ ВХОДИТЬ · '+d.symbol+' '+d.side,detail:'Цена достигла границы отмены. Сценарий закрыт.'};
 // Wait through the same final confirmation grace as the signed timer.
 if(now>=d.deadline+90000){
  const complete=market.observedAt===d.deadline&&['WATCHING','PULLBACK_OBSERVED','RECOVERY_OBSERVED'].includes(market.status);
  if(!complete&&now<d.deadline+3*MIN)return null;
  return {phase:'terminal',code:complete?'EXPIRED':'NO_DATA',
   title:'⚪ НЕ ВХОДИТЬ · '+d.symbol+' '+d.side,
   detail:complete?'Время сценария истекло. Отдельное подтверждение входа не найдено.':'Время сценария истекло. Недостаточно проверенных данных для итога.'};
 }
 if(now>=d.deadline||!Number.isFinite(market.lastPrice)||!Number.isSafeInteger(market.observedAt)||now-market.observedAt>90000)return null;
 if(d.side==='LONG'?market.lastPrice>d.trigger:market.lastPrice<d.trigger)
  return {phase:'progress',code:'LEVEL_CROSSED',
   title:'🟡 УРОВЕНЬ ПРОЙДЕН · '+d.symbol+' '+d.side,
   detail:'Закрытая 1М свеча прошла уровень. Вход не подтверждён: требуется отдельный сигнал 5М.'};
 return null;
}
export async function runScenarioAutofollow({env=process.env,now=Date.now(),barsBySymbol,fetchImpl=fetch,publish}={}){
 const topic=env.NTFY_TOPIC;
 const report={enabled:false,checked:0,sent:0,duplicates:0,failed:0,linked:0,missing:0,ordersSent:0};
 if(!/^[A-Za-z0-9_-]{16,64}$/.test(topic||'')||typeof publish!=='function'||!(barsBySymbol instanceof Map))return report;
 report.enabled=true;
 const r=await fetchImpl('https://ntfy.sh/'+encodeURIComponent(topic)+'/json?poll=1&since=25m',{cache:'no-store',signal:AbortSignal.timeout(3500)});
 if(!r.ok)throw Error('SCENARIO_HISTORY_UNAVAILABLE');
 const raw=await r.text();
 if(raw.length>MAX)throw Error('SCENARIO_HISTORY_LIMIT');
 const rows=[];
 for(const line of raw.split(/\r?\n/)){
  try{const x=JSON.parse(line);if(x.event==='message'&&x.topic===topic)rows.push(x)}catch{}
 }
 const ids=new Set(rows.map(x=>x.sequence_id)),scenarios=new Map();
 for(const row of rows){
  const x=scenarioFromReceipt(row,env,now);
  if(x)scenarios.set(x.d.id,x);
 }
 // Oldest deadline first; at most 4 actual sends per minute.
 for(const {d,link} of [...scenarios.values()].sort((a,b)=>a.d.deadline-b.d.deadline)){
  if(ids.has(seq(d.id,'terminal'))){report.duplicates++;continue}
  report.checked++;
  const receipt=timerReceiptState(d,rows,now);
  if(receipt.receiptAt===null){report.missing++;continue}
  if(receipt.linkedAt!==null){report.linked++;continue}
  const bars=barsBySymbol.get(d.symbol);
  const input=Array.isArray(bars)?bars.slice(-125).map(b=>[b.time,b.open,b.high,b.low,b.close,b.volume]):[];
  const market=observeScenarioMarket(d,receipt.receiptAt,input,now);
  const decision=scenarioFollowupDecision(d,receipt,market,now);
  if(!decision)continue;
  const sequenceId=seq(d.id,decision.phase);
  if(ids.has(sequenceId)){report.duplicates++;continue}
  if(report.sent>=4)break;
  try{
   await publish(topic,{title:decision.title,message:decision.detail+'\nНе автоматическая сделка. Состояние исходного прогноза.',priority:decision.phase==='terminal'?3:4,click:link,sequenceId});
   ids.add(sequenceId);report.sent++;
   console.info('WEEX_RADAR_SCENARIO_AUTOFOLLOW '+JSON.stringify({symbol:d.symbol,side:d.side,code:decision.code,phase:decision.phase}));
  }catch{report.failed++}
 }
 return report;
}
