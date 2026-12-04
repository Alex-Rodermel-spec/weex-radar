// Single owner phone channel for independent observations. Original source
// receipts remain intact for journal/timer verification. Never creates an entry.
import {createHash} from 'node:crypto';
import {notificationFamily} from './quiet-phone-policy.mjs';
import {parseConfirmedNotification} from './signal-quality.mjs';
import {parseEarlyNotification} from './early-study.mjs';
import {verifyTimerToken} from './scenario-timer.mjs';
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
function priorNotice(row,env,now){
 const d=signed(row?.click,env,now);
 if(!d||!Number.isSafeInteger(row?.time)||row.time*1000>now)return null;
 for(const phase of ['watch','candidate','closed']){
  if(row.sequence_id!==idFor(d.id,phase))continue;
  return {id:d.id,phase,symbol:d.symbol,direction:d.side,at:row.time*1000};
 }
 return null;
}
function makeNotice(input,phase){
 const r=input.receipt,source=input.source;
 const label=phase==='watch'?'НАБЛЮДЕНИЕ':phase==='candidate'?'ПРОВЕРКА':'НЕ ВХОДИТЬ';
 const detail=phase==='watch'?
  'Проверка через 5 / 10 / 15 минут. Вход не подтверждён.':
  phase==='candidate'?'Условие '+source+' выполнено на '+input.proposal.delay+'-й минуте. Это наблюдение, не подтверждение входа.':
  'Сценарий отменён или истёк. Подтверждения входа нет.';
 return {title:'🧠 MEGA BRAIN · '+label+' · '+r.symbol+' '+r.direction,
  message:'Источник: '+source+'\n'+detail,
  click:input.link,priority:3,sequenceId:idFor(r.id,phase)};
}
export function planMasterPhone({observations=[],master,primaryRows,env,now}={}){
 const empty={notices:[],reason:'HISTORY_UNAVAILABLE'};
 if(!Array.isArray(primaryRows)||!master?.completeHistory||!Number.isSafeInteger(now))return empty;
 const existing=primaryRows.map(row=>priorNotice(row,env,now)).filter(Boolean);
 const ids=new Set(primaryRows.map(r=>r.sequence_id));
 const existingMarket=primaryRows.flatMap(row=>{
  const r=parseConfirmedNotification(row)??parseEarlyNotification(row);
  return r&&isSide(r.direction)&&Number.isSafeInteger(r.sentAt)&&r.sentAt<=now&&now-r.sentAt<WINDOW?
   [{symbol:r.symbol,direction:r.direction,at:r.sentAt}]:[];
 });
 const valid=[];
 for(const x of observations){
  const r=x.receipt,d=signed(x.link,env,now);
  if(!r||!d||!isId(r.id)||r.id!==d.id||r.symbol!==d.symbol||r.direction!==d.side||r.reference!==d.reference||
   x.source!==sourceFor(d.v)||!Number.isSafeInteger(r.sentAt)||r.sentAt>now||
   r.sentAt<d.sent-1000||r.sentAt>d.sent+15000)continue;
  valid.push(x);
 }
 const notices=[],families=new Set();
 const fresh=master.freshCandidates??[];
 const rank=x=>x.state==='CANDIDATE'?0:x.state==='EXPIRED'?1:2;
 valid.sort((a,b)=>rank(a)-rank(b)||a.receipt.sentAt-b.receipt.sentAt||
  a.source.localeCompare(b.source)||a.receipt.id.localeCompare(b.receipt.id));
 for(const x of valid){
  const r=x.receipt,family=notificationFamily(r.symbol),same=existing.filter(p=>p.id===r.id);
  if(families.has(family)||same.some(p=>p.phase!=='watch'))continue;
  const watch=same.some(p=>p.phase==='watch');
  const market=existingMarket.filter(p=>notificationFamily(p.symbol)===family);
  if(market.length)continue; // existing RADAR message already covers this market
  if(existing.some(p=>p.id!==r.id&&notificationFamily(p.symbol)===family&&now-p.at<WINDOW))continue;
  let phase=null;
  if(x.state==='CANDIDATE'&&x.fresh&&fresh.some(p=>p.symbol===r.symbol&&p.direction===r.direction&&
    p.source===x.source&&p.at===x.proposal?.at))phase='candidate';
  else if(watch&&(x.state==='EXPIRED'||now>=Math.ceil((r.sentAt+1)/MIN)*MIN+18*MIN))phase='closed';
  else if(x.state==='WATCH'&&!watch&&now-r.sentAt<=FRESH){
   // A concurrent opposite observation is not a new phone scenario.
   if(valid.some(y=>y!==x&&notificationFamily(y.receipt.symbol)===family&&
    y.receipt.direction!==r.direction&&['WATCH','CANDIDATE'].includes(y.state)))continue;
   phase='watch';
  }
  if(!phase||ids.has(idFor(r.id,phase)))continue;
  notices.push(makeNotice(x,phase));families.add(family);
  if(notices.length>=2)break;
 }
 return {notices,reason:'READY'};
}
export async function publishMasterPhone({env=process.env,now=Date.now(),publish,...input}={}){
 const report={enabled:false,sent:0,failed:0,ordersSent:0};
 if(env.VERCEL_ENV!=='production'||!/^[A-Za-z0-9_-]{16,64}$/.test(env.NTFY_TOPIC??'')||typeof publish!=='function')return report;
 report.enabled=true;
 const {notices,reason}=planMasterPhone({...input,env,now});
 report.reason=reason;report.eligible=notices.length;
 for(const notice of notices){
  try{await publish(env.NTFY_TOPIC,notice);report.sent++;}
  catch{report.failed++;}
 }
 return report;
}
