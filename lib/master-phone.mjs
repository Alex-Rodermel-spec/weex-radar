// Single owner phone channel for independent observations. Original source
// receipts remain intact for journal/timer verification. Never creates an entry.
import {createHash} from 'node:crypto';
import {notificationFamily} from './quiet-phone-policy.mjs';
import {isConfirmedRadarTitle} from './mega-radar-format.mjs';
import {parseConfirmedNotification} from './signal-quality.mjs';
import {parseEarlyNotification} from './early-study.mjs';
import {observationDelay,loadObservationCalibration} from './mega-observation-policy.mjs';
import {verifyTimerToken,withObservationCheck} from './scenario-timer.mjs';
const MIN=60000,FRESH=90000,WINDOW=15*MIN;
const idFor=(id,phase)=>createHash('sha256').update('mega-phone-v1|'+id+'|'+phase).digest('hex').slice(0,32);
const isSide=s=>s==='LONG'||s==='SHORT';
const isId=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
const sourceFor=v=>v===2?'FORECAST':v===3?'FOLLOWER':null;
function signed(link,env,now){
 try{
  const u=new URL(link);
  if(u.origin!=='https://weex-radar.vercel.app'||u.pathname!=='/scenario-timer.html'||u.search)return null;
  const d=verifyTimerToken(u.hash.slice(1),now,env);
  return sourceFor(d?.v)?d:null;
 }catch{return null;}
}
export function priorNotice(row,env,now){
 const d=signed(row?.click,env,now);
 if(!d||!Number.isSafeInteger(row?.time)||row.time*1000>now)return null;
 for(const phase of ['watch','candidate','closed']){
  if(row.sequence_id!==idFor(d.id,phase))continue;
  return {id:d.id,phase,symbol:d.symbol,direction:d.side,at:row.time*1000,deadline:d.deadline,reference:d.reference,source:sourceFor(d.v),link:row.click};
 }
 return null;
}
const berlin=t=>new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(t);
const sideLabel=s=>s==='LONG'?'🟢 LONG':'🔴 SHORT';
function makeNotice(input,phase,now,env,calibration){
 const r=input.receipt,source=input.source;
 const first=Math.ceil((r.sentAt+1)/MIN)*MIN,delay=observationDelay(calibration,source,r.direction,now),check=first+delay*MIN;
 const link=phase==='watch'&&delay!==5?withObservationCheck(input.link,delay,env,now):input.link;
 const label=phase==='watch'?'ОЖИДАНИЕ':'НЕ ВХОДИТЬ';
 const detail=phase==='watch'?
  'Следующая проверка: '+berlin(check)+' (через '+Math.max(1,Math.ceil((check-now)/MIN))+' мин)\nВход не подтверждён':
  'Время: '+berlin(now)+'\nПодтверждения входа нет';
 const price=Number.isFinite(input.observedPrice)&&input.observedPrice>0?
  'Цена 1М: '+input.observedPrice+' USDT':'Цена прогноза: '+r.reference+' USDT';
 return {title:'🧠 MEGA BRAIN · '+label+' · '+r.symbol+' '+sideLabel(r.direction),
  message:'Источник: '+source+'\n'+price+'\n'+detail,
  click:link,actions:[{action:'view',label:'Открыть таймер',url:link,clear:false}],
  priority:3,sequenceId:idFor(r.id,phase)};
}
export function planMasterPhone({observations=[],master,primaryRows,env,now,calibration=null}={}){
 const empty={notices:[],reason:'HISTORY_UNAVAILABLE'};
 if(!Array.isArray(primaryRows)||!master?.completeHistory||!Number.isSafeInteger(now))return empty;
 const existing=primaryRows.map(row=>priorNotice(row,env,now)).filter(Boolean);
 const ids=new Set(primaryRows.map(r=>r.sequence_id));
 const existingMarket=primaryRows.flatMap(row=>{
  const r=parseConfirmedNotification(row)??parseEarlyNotification(row);
  return r&&isSide(r.direction)&&Number.isSafeInteger(r.sentAt)&&r.sentAt<=now&&now-r.sentAt<25*MIN?
   [{symbol:r.symbol,direction:r.direction,at:r.sentAt,confirmed:isConfirmedRadarTitle(row.title)}]:[];
 });
 const valid=[];
 for(const x of observations){
  const r=x.receipt,d=signed(x.link,env,now);
  if(!r||!d||!isId(r.id)||r.id!==d.id||r.symbol!==d.symbol||r.direction!==d.side||r.reference!==d.reference||
   x.source!==sourceFor(d.v)||!Number.isSafeInteger(r.sentAt)||r.sentAt>now||
   r.sentAt<d.sent-1000||r.sentAt>d.sent+15000)continue;
  valid.push(x);
 }
 // An old authenticated phone watch must close even if its source was moved
 // to the internal topic or its current data is missing.
 for(const p of existing.filter(x=>x.phase==='watch')){
  if(now<p.deadline+3*MIN||valid.some(x=>x.receipt.id===p.id))continue;
  const d=signed(p.link,env,now);
  if(d)valid.push({source:p.source,receipt:{id:p.id,symbol:p.symbol,direction:p.direction,reference:p.reference,sentAt:d.sent},link:p.link,state:'MISSING'});
 }
 const notices=[],families=new Set();
 // Intermediate research checkpoints stay internal. A previous real RADAR
 // entry in the same direction is already the terminal phone notice.
 valid.sort((a,b)=>a.receipt.sentAt-b.receipt.sentAt||
  a.source.localeCompare(b.source)||a.receipt.id.localeCompare(b.receipt.id));
 for(const x of valid){
  const r=x.receipt,family=notificationFamily(r.symbol),same=existing.filter(p=>p.id===r.id);
  if(families.has(family)||same.some(p=>p.phase==='closed'))continue;
  const watch=same.some(p=>p.phase==='watch'||p.phase==='candidate');
  const market=existingMarket.filter(p=>notificationFamily(p.symbol)===family);
  if(market.some(p=>p.confirmed&&p.symbol===r.symbol&&p.direction===r.direction&&p.at>=r.sentAt&&p.at<=Math.ceil((r.sentAt+1)/MIN)*MIN+16.5*MIN))continue;
  let phase=null;
  if(watch&&(x.state==='EXPIRED'||now>=Math.ceil((r.sentAt+1)/MIN)*MIN+18*MIN))phase='closed';
  else if(x.state==='WATCH'&&!watch&&now-r.sentAt<=FRESH){
   if(market.some(p=>now-p.at<WINDOW))continue;
   if(existing.some(p=>p.id!==r.id&&notificationFamily(p.symbol)===family&&now-p.at<WINDOW))continue;
   if(valid.some(y=>y!==x&&notificationFamily(y.receipt.symbol)===family&&
    y.receipt.direction!==r.direction&&['WATCH','CANDIDATE'].includes(y.state)))continue;
   phase='watch';
  }
  if(!phase||ids.has(idFor(r.id,phase)))continue;
  notices.push(makeNotice(x,phase,now,env,calibration));families.add(family);
  if(notices.length>=2)break;
 }
 return {notices,reason:'READY'};
}
export async function publishMasterPhone({env=process.env,now=Date.now(),publish,calibrationLoader=env===process.env?loadObservationCalibration:async()=>null,...input}={}){
 const report={enabled:false,sent:0,failed:0,ordersSent:0};
 if(env.VERCEL_ENV!=='production'||!/^[A-Za-z0-9_-]{16,64}$/.test(env.NTFY_TOPIC??'')||typeof publish!=='function')return report;
 report.enabled=true;
 let planned=planMasterPhone({...input,env,now});
 // Read persisted learning only when a real new watch is about to be sent.
 // No additional market calls; bounded cache/read and default on failure.
 if(planned.notices.some(n=>n.title.includes(' · ОЖИДАНИЕ · '))){
  let calibration=null;try{calibration=await calibrationLoader({now})}catch{}
  if(calibration)planned=planMasterPhone({...input,env,now,calibration});
 }
 const {notices,reason}=planned;
 report.reason=reason;report.eligible=notices.length;
 for(const notice of notices){
  try{await publish(env.NTFY_TOPIC,notice);report.sent++;}
  catch{report.failed++;}
 }
 return report;
}
