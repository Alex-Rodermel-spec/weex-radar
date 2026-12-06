// Automatic lifecycle notices for signed, actually published PRE_BREAK timers.
// Uses the existing shared WEEX 1m snapshot. No new market reads or trade gates.
import {createHash} from 'node:crypto';
import {minuteStructureStudy} from './minute-structure-study.mjs';
import {parseConfirmedNotification} from './signal-quality.mjs';
import {isConfirmedRadarTitle,sideLabel,berlin} from './mega-radar-format.mjs';
import {meaningfulOutcome} from './quiet-phone-policy.mjs';
import {radarMasterProposal,liveMasterObservation,liveMasterReport} from './master-live-timer.mjs';
import {publishMasterPhone} from './master-phone.mjs';
import {verifyTimerToken,timerReceiptState,observeScenarioMarket,followerReceipt} from './scenario-timer.mjs';
const MIN=60000,MAX=250000;
const seq=(id,phase)=>createHash('sha256').update('scenario-autofollow-v1|'+id+'|'+phase).digest('hex').slice(0,32);
export function scenarioFromReceipt(row,env,now,version=1,graceMs=5*MIN){
 if(row?.event!=='message'||typeof row.sequence_id!=='string')return null;
 const links=[row.click,...(Array.isArray(row.actions)?row.actions.map(a=>a?.url):[])];
 for(const link of links){
  if(typeof link!=='string')continue;
  try{
   const u=new URL(link);
   if(u.origin!=='https://weex-radar.vercel.app'||u.pathname!=='/scenario-timer.html'||u.search)continue;
   const d=verifyTimerToken(u.hash.slice(1),now,env);
   if(d?.v===version&&d.id===row.sequence_id&&now<=d.deadline+graceMs)return {d,link};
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
export async function runScenarioAutofollow({env=process.env,now=Date.now(),barsBySymbol,fetchImpl=fetch,publish,masterContext}={}){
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
 if(masterContext){
  try{
   masterContext.radarProposals=rows.map(row=>radarMasterProposal(row,now)).filter(Boolean);
   masterContext.radarHistoryComplete=true;
   masterContext.primaryRows=rows;
  }catch{masterContext.radarHistoryComplete=false;}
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
  // A separately verified same-side Radar receipt already provides the final
  // phone decision. Do not send a contradictory timeout afterward.
  if(env.VERCEL_ENV==='production'&&rows.some(row=>{
   const r=isConfirmedRadarTitle(row.title)?parseConfirmedNotification(row):null;
   return r&&r.symbol===d.symbol&&r.direction===d.side&&r.sentAt>receipt.receiptAt&&r.sentAt<=d.deadline+90000&&r.sentAt<=now&&Number.isSafeInteger(r.candleCloseAt)&&r.candleCloseAt>receipt.receiptAt&&r.candleCloseAt<=d.deadline;
  })){report.linked++;continue;}
  const bars=barsBySymbol.get(d.symbol);
  const input=Array.isArray(bars)?bars.slice(-125).map(b=>[b.time,b.open,b.high,b.low,b.close,b.volume]):[];
  const market=observeScenarioMarket(d,receipt.receiptAt,input,now);
  const decision=scenarioFollowupDecision(d,receipt,market,now);
  if(!decision)continue;
  if(decision.phase==='progress'||env.VERCEL_ENV==='production'){
   report.quietSuppressed=(report.quietSuppressed??0)+1;continue;
  }
  const sequenceId=seq(d.id,decision.phase);
  if(ids.has(sequenceId)){report.duplicates++;continue}
  if(report.sent>=4)break;
  try{
   const unified=env.VERCEL_ENV==='production';
   await publish(topic,{title:unified?'🧠 MEGA BRAIN · НЕ ВХОДИТЬ · '+d.symbol+' '+sideLabel(d.side):decision.title,message:unified?['Источник: RADAR',Number.isFinite(market.lastPrice)?'Цена 1М: '+market.lastPrice+' USDT':'Цена прогноза: '+d.reference+' USDT','Время: '+berlin(now),decision.detail].join('\n'):decision.detail,priority:decision.phase==='terminal'?3:4,click:link,sequenceId,...(unified?{actions:[{action:'view',label:'Открыть таймер',url:link,clear:false}]}:{})});
   ids.add(sequenceId);report.sent++;
   console.info('WEEX_RADAR_SCENARIO_AUTOFOLLOW '+JSON.stringify({symbol:d.symbol,side:d.side,code:decision.code,phase:decision.phase}));
  }catch{report.failed++}
 }
 return report;
}

// Independent FORECAST and FOLLOWER: outcome only, NEVER trade confirmation.
// Same closed 1m data and receipt matching as the interactive signed timer.
export function observationOutcome(d,receipt,bars,now){
 const start=Math.ceil((receipt.sentAt+1)/MIN)*MIN;
 if(now<start+15*MIN+1000)return null;
 const map=new Map(),bad=new Set();
 for(const b of Array.isArray(bars)?bars:[]){
  if(!Number.isSafeInteger(b?.time)||b.time%MIN||b.closeTime!==b.time+MIN||
   b.closeTime>now-1000||![b.open,b.high,b.low,b.close].every(n=>Number.isFinite(n)&&n>0)||
   b.high<Math.max(b.open,b.low,b.close)||b.low>Math.min(b.open,b.close))continue;
  if(map.has(b.time))bad.add(b.time);
  else map.set(b.time,b);
 }
 const result={};let contiguous=true;
 for(let i=1;i<=15;i++){
  const t=start+(i-1)*MIN,b=map.get(t);
  if(!b||bad.has(t))contiguous=false;
  if([5,10,15].includes(i))result[i]=contiguous?
   Math.round((d.side==='LONG'?1:-1)*(b.close/d.reference-1)*10000)/100:null;
 }
 if(result[15]===null&&now<start+18*MIN)return null;
 return result;
}
// Only our signed outcome link and expected derived sequence can bypass the
// existing publication cooldown. Arbitrary unknown rows still fail closed.
export function isObservationOutcomeReceipt(row,env,now,version){
 if(typeof row?.click!=='string')return false;
 try{
  const u=new URL(row.click);
  if(u.origin!=='https://weex-radar.vercel.app'||u.pathname!=='/scenario-timer.html'||u.search)return false;
  const d=verifyTimerToken(u.hash.slice(1),now,env);
  return Boolean(d?.v===version&&row.sequence_id===seq(d.id,'observation15')&&
   row.title==='📊 ИТОГ 15М · '+d.symbol+' '+d.side&&Number.isSafeInteger(row.time)&&row.time*1000>=d.deadline);
 }catch{return false}
}
export async function runObservationAutofollow({env=process.env,now=Date.now(),barsBySymbol,fetchImpl=fetch,publish,masterContext}={}){
 const {forecastTopic}=await import('./ntfy-forecast-topic.mjs');
 const {followerTopic}=await import('./v110-follower-notify.mjs');
 const {parsePublishedForecast}=await import('./forecast-journal.mjs');
 const report={checked:0,sent:0,failed:0,duplicates:0,ordersSent:0};
 const masterObservations=[],masterHistory={RADAR:masterContext?.radarHistoryComplete===true,FORECAST:false,FOLLOWER:false};
 if(!(barsBySymbol instanceof Map)||typeof publish!=='function')return report;
 await Promise.all([[2,forecastTopic(env)],[3,followerTopic(env)]].map(async([version,topic])=>{
  if(!topic)return;
  try{
   const r=await fetchImpl('https://ntfy.sh/'+encodeURIComponent(topic)+'/json?poll=1&since='+(masterContext?'35m':'25m'),{cache:'no-store',signal:AbortSignal.timeout(3500)});
   if(!r.ok)throw Error('OBSERVATION_HISTORY_UNAVAILABLE');
   const raw=await r.text();if(raw.length>MAX)throw Error('OBSERVATION_HISTORY_LIMIT');
   const rows=[];
   for(const line of raw.split(/\r?\n/)){
    try{const x=JSON.parse(line);if(x.event==='message'&&x.topic===topic)rows.push(x)}catch{}
   }
   if(masterContext){
    const source=version===3?'FOLLOWER':'FORECAST';
    try{
     const unique=new Map();
     for(const row of rows){
      const x=scenarioFromReceipt(row,env,now,version,16*MIN+90000);
      if(!x)continue;
      const d=x.d,receipt=version===3?followerReceipt(row,topic,d,now):parsePublishedForecast(row,topic,now,env);
      if(!receipt||receipt.id!==d.id||receipt.symbol!==d.symbol||receipt.direction!==d.side||
       receipt.reference!==d.reference||receipt.sentAt<d.sent-1000||receipt.sentAt>d.sent+15000||receipt.sentAt>now)continue;
      const leaderLine=version===3?row.message.match(/^👥 (\d{1,2}) криптовалют двигались (вверх|вниз) на последней закрытой свече 5М\.$/mu):null;
      const leaderCount=leaderLine&&leaderLine[2]===(d.side==='LONG'?'вверх':'вниз')?Number(leaderLine[1]):null;
      if(!unique.has(d.id))unique.set(d.id,{source,receipt,link:x.link,leaderCount,bars:barsBySymbol.get(d.symbol),now});
     }
     for(const input of unique.values()){
      const last=(Array.isArray(input.bars)?input.bars:[]).filter(b=>Number.isSafeInteger(b.closeTime)&&b.closeTime<=now-1000&&now-b.closeTime<=90000&&Number.isFinite(b.close)&&b.close>0).sort((a,b)=>a.closeTime-b.closeTime).at(-1);
      masterObservations.push({source,receipt:input.receipt,link:input.link,observedPrice:last?.close,...liveMasterObservation(input),...(source==='FORECAST'?{minuteStructure:minuteStructureStudy(input)}:{})});
     }
     masterHistory[source]=true;
    }catch{masterHistory[source]=false;}
   }
   const ids=new Set(rows.map(x=>x.sequence_id));
   const candidates=new Map();
   for(const row of rows){
    const x=scenarioFromReceipt(row,env,now,version);
    if(x)candidates.set(x.d.id,{...x,row});
   }
   const outgoing=[];
   for(const {d,link,row} of [...candidates.values()].sort((a,b)=>a.d.deadline-b.d.deadline)){
    const sequenceId=seq(d.id,'observation15');
    if(ids.has(sequenceId)){report.duplicates++;continue}
    const receipt=version===3?followerReceipt(row,topic,d,now):parsePublishedForecast(row,topic,now,env);
    if(!receipt||receipt.id!==d.id||receipt.symbol!==d.symbol||receipt.direction!==d.side||
     receipt.reference!==d.reference||receipt.sentAt<d.sent-1000||receipt.sentAt>d.sent+15000||receipt.sentAt>now)continue;
    report.checked++;
    const outcome=observationOutcome(d,receipt,barsBySymbol.get(d.symbol),now);
    if(!outcome)continue;
    if(!meaningfulOutcome(outcome)){
     report.quietSuppressed=(report.quietSuppressed??0)+1;
     console.info('WEEX_RADAR_OBSERVATION_QUIET_OUTCOME '+JSON.stringify({version,receiptId:d.id,symbol:d.symbol,side:d.side,outcome}));
     continue;
    }
    const format=v=>v===null?'нет данных':(v>0?'+':'')+v.toFixed(2)+'%';
    outgoing.push({symbol:d.symbol,side:d.side,sequenceId,link,outcome,message:
     [5,10,15].map(h=>h+'М: '+format(outcome[h])).join(' · ')+'\nИтог относительно направления прогноза. Не вход.'});
    if(outgoing.length>=2)break;
   }
   await Promise.all(outgoing.map(async n=>{
    try{
     await publish(topic,{title:'📊 ИТОГ 15М · '+n.symbol+' '+n.side,message:n.message,priority:3,click:n.link,sequenceId:n.sequenceId});
     report.sent++;
     console.info('WEEX_RADAR_OBSERVATION_AUTOFOLLOW '+JSON.stringify({version,symbol:n.symbol,side:n.side,outcome:n.outcome}));
    }catch{report.failed++}
   }));
  }catch{report.failed++}
 }));
 if(masterContext){
  try{
   report.master=liveMasterReport({radarProposals:masterContext.radarProposals??[],observations:masterObservations,history:masterHistory,now});
   report.masterPhone=await publishMasterPhone({env,now,publish,observations:masterObservations,master:report.master,primaryRows:masterContext.primaryRows});
   // Only actual production invocation; no extra requests in injected unit-test env.
   if(env===process.env){try{const {recordUnifiedStudy}=await import('./unified-structure-study.mjs');report.unifiedStructure=await recordUnifiedStudy({master:report.master,observations:masterObservations,env});console.info('WEEX_MASTER_RESEARCH_INPUT '+JSON.stringify(report.unifiedStructure));}catch{report.unifiedStructure={state:'UNAVAILABLE',notTrade:true,ordersSent:0};}}
  }
  catch{report.master={mode:'MEGA_BRAIN_LIVE_TIMER_SHADOW',status:'UNAVAILABLE',readyForPromotion:false,phoneNotices:0,ordersSent:0};}
 }
 return report;
}
