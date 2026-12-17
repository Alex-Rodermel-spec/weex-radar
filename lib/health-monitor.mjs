import {scannerEvidence} from './evidence-360.mjs';
// WEEX RADAR read-only health monitor: no Blob, paid storage, trading keys or orders.
// Heartbeats use a SERVER-ONLY ntfy topic derived from two existing server secrets.
// Sends at most one quiet marker per 15-minute bucket on cron ticks.
// The independent GitHub backup checks for a stale cron heartbeat and warns via
// the already configured user ntfy topic, rate-limited to once per 90 minutes.
import {createHmac} from 'node:crypto';
import {
 releaseRevision,statusOnboarding,publishCronStatus,publishStaleStatus
} from './status-notices.mjs';

export const HEARTBEAT_MS=15*60_000;
export const STALE_MS=35*60_000;
export const ALERT_COOLDOWN_MS=90*60_000;
const MAX_HISTORY=120_000;
const BASE='https://ntfy.sh';
const ALERT_TITLE='🚨 WEEX RADAR · CRON НЕ ОТВЕЧАЕТ';
const safeTopic=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{16,64}$/.test(x);

export function monitorTopic(env=process.env){
 const main=env.NTFY_TOPIC,key=env.PUSH_CRON_KEY;
 if(!safeTopic(main)||typeof key!=='string'||key.length<16)return null;
 return 'wr-health-'+createHmac('sha256',key)
  .update('weex-radar-health-monitor-v1|'+main).digest('hex').slice(0,32);
}
export function snapshotMarkets(symbols){
 if(!Array.isArray(symbols))return {total:0,weex:0,bybit:0,unavailable:0};
 // Public contract names only. A failed market must stay unavailable, never
 // become a fabricated price or a successful health check.
 const unavailableSymbols=[...new Set(symbols.filter(s=>s?.status!=='ok'&&
  typeof s?.symbol==='string'&&/^[A-Z0-9]{2,24}$/.test(s.symbol))
  .map(s=>s.symbol))].slice(0,8);
 return {total:symbols.length,
  weex:symbols.filter(s=>s?.status==='ok'&&s.exchange==='WEEX').length,
  bybit:symbols.filter(s=>s?.status==='ok'&&s.exchange==='Bybit').length,
  unavailable:symbols.filter(s=>s?.status!=='ok').length,
  ...(unavailableSymbols.length?{unavailableSymbols}:{})};
}
export function assessHeartbeat(row,now=Date.now()){
 if(!row||!Number.isFinite(row.at)||row.at>now+5000||row.at<=now-12*3600_000)
  return {state:'UNKNOWN',lastSeenAt:null,details:null};
 const state=now-row.at>STALE_MS?'STALE':row.healthy===true?'OK':'DEGRADED';
 return {state,lastSeenAt:row.at,details:{
  five:row.five,early:row.early,
  ntfyFailed:row.ntfyFailed===true,
  http:row.http
 }};
}
// A healthy *or degraded* recent cron heartbeat proves the primary scheduler
// is already running. GitHub is a BACKUP, not another primary worker.
// Unknown/unreachable monitoring fails open for resilience; a stale heartbeat
// permits GitHub takeover after the configured timeout.
export function githubBackupStandby(heartbeat,now=Date.now()){
 if(heartbeat?.configured!==true||heartbeat?.reachable!==true)return false;
 const state=assessHeartbeat(heartbeat.last,now).state;
 return state==='OK'||state==='DEGRADED';
}

export function shouldHeartbeat(now=Date.now()){
 return now%HEARTBEAT_MS<150_000;
}

async function pullTopic(topic,since='latest',fetchImpl=fetch){
 const url=BASE+'/'+encodeURIComponent(topic)+'/json?poll=1&since='+encodeURIComponent(since);
 const response=await fetchImpl(url,{cache:'no-store',signal:AbortSignal.timeout(4500),
  headers:{Accept:'application/x-ndjson','User-Agent':'WEEX-RADAR/1.0'}});
 if(!response.ok)throw Error('ntfy poll HTTP '+response.status);
 const body=await response.text();
 if(body.length>MAX_HISTORY)throw Error('ntfy monitor history too large');
 const messages=[];
 for(const line of body.split(/\r?\n/)){
  if(!line.trim())continue;
  try{
   const m=JSON.parse(line);
   if(m.event==='message'&&m.topic===topic)messages.push(m);
  }catch{}
 }
 return messages;
}

function readHeartbeatMessage(m){
 if(typeof m?.message!=='string'||m.message.length>2000)return null;
 try{
  const data=JSON.parse(m.message);
  if(data.v!==1||data.source!=='cron'||!Number.isFinite(data.at)||
   !Number.isSafeInteger(data.bucket)||!data.five||
   !Number.isFinite(data.five.total))return null;
  return data;
 }catch{return null}
}

export async function latestHeartbeat(fetchImpl=fetch,env=process.env){
 const topic=monitorTopic(env);
 if(!topic)return {configured:false,reachable:null,last:null};
 try{
  const messages=await pullTopic(topic,'latest',fetchImpl);
  const last=messages.map(readHeartbeatMessage).filter(Boolean).at(-1)||null;
  return {configured:true,reachable:true,last};
 }catch{return {configured:true,reachable:false,last:null}}
}

// Classify message TITLES only. Keep early forecasts distinct from confirmed
// breakouts, accept both legacy and four-state formats, reject health/test text.
export function classifyMarketNtfyTitle(title){
 if(typeof title!=='string'||title.length>160)return null;
 if(/^(?:🔔 ОБЫЧНЫЙ|🟣 СИЛЬНЫЙ) [A-Z0-9]{2,24} (?:LONG|SHORT)$/u.test(title)||
    /^(?:🟢 ПРОВЕРИТЬ|🟡 ЖДАТЬ|🔴 ПРОПУСТИТЬ) · [A-Z0-9]{2,24} (?:LONG|SHORT) · (?:🔔 ОБЫЧНЫЙ|🟣 СИЛЬНЫЙ)$/u.test(title))
  return 'confirmed';
 if(/^⚡ EARLY WATCH [A-Z0-9]{2,24} (?:LONG|SHORT)$/u.test(title)||
    /^🟡 ЖДАТЬ · [A-Z0-9]{2,24} (?:LONG|SHORT) · ⚡ EARLY WATCH$/u.test(title)||
    /^🔮 ПРОГНОЗ · [A-Z0-9]{2,24} (?:LONG|SHORT) · 🟡 ЖДАТЬ$/u.test(title))
  return 'early';
 // Current main-topic formats include explicit directional badges.
 if(/^(?:🟢 ПРОВЕРИТЬ|🟠 ПРОВЕРИТЬ РИСК|🟡 ЖДАТЬ|🔴 ПРОПУСТИТЬ|🟢 ВХОДИ|🔴 НЕ ВХОДИ) · [A-Z0-9]{2,24} (?:(?:🟩 ⬆️ )?LONG|(?:🟥 ⬇️ )?SHORT) · (?:🔔 ОБЫЧНЫЙ|🟣 СИЛЬНЫЙ)$/u.test(title))return 'confirmed';
 if(/^🔮 ПРОГНОЗ · [A-Z0-9]{2,24} (?:🟩 ⬆️ LONG|🟥 ⬇️ SHORT) · 🔵 ОБЫЧНЫЙ(?: · 🟡 ЖДАТЬ)?$/u.test(title))return 'early';
 return null;
}
// Only signal counts in ntfy's last-two-hour cache; never imply a delivery to
// Android or a profitable trade. Stable sequence IDs avoid double counting.
export function summarizeMarketNtfyHistory(rows,now=Date.now()){
 const out={lastSignalAt:null,lastEarlySignalAt:null,lastConfirmedSignalAt:null,
  recentTwoHours:{total:0,early:0,confirmed:0}};
 if(!Array.isArray(rows)||!Number.isFinite(now))return out;
 const seen=new Set(),since=now-2*60*60_000;
 for(const row of rows){
  if(row?.event!=='message')continue;
  const kind=classifyMarketNtfyTitle(row.title);
  const epoch=Number(row.time);
  if(!kind||!Number.isSafeInteger(epoch))continue;
  const at=epoch*1000;
  if(at<since||at>now+5000)continue;
  const sequence=typeof row.sequence_id==='string'&&/^[a-f0-9]{32}$/.test(row.sequence_id)?
   row.sequence_id:null;
  if(sequence&&seen.has(sequence))continue;
  if(sequence)seen.add(sequence);
  out.recentTwoHours[kind]++;
  out.recentTwoHours.total++;
  out.lastSignalAt=Math.max(out.lastSignalAt||0,at);
  const field=kind==='early'?'lastEarlySignalAt':'lastConfirmedSignalAt';
  out[field]=Math.max(out[field]||0,at);
 }
 return out;
}
export async function ntfyGatewayHealth(fetchImpl=fetch,env=process.env,now=Date.now()){
 const topic=env.NTFY_TOPIC;
 if(!safeTopic(topic))return {configured:false,reachable:null,
  ...summarizeMarketNtfyHistory([],now)};
 try{
  const rows=await pullTopic(topic,'2h',fetchImpl);
  return {configured:true,reachable:true,
   ...summarizeMarketNtfyHistory(rows,now)};
 }catch{
  return {configured:true,reachable:false,
   ...summarizeMarketNtfyHistory([],now)};
 }
}

// Read-only independent FORECAST ntfy topic audit, not the trade topic.
// Only server-accepted published forecasts count; Android delivery is UNKNOWN.
export function summarizeForecastNtfyHistory(rows,now=Date.now()){
 const out={lastForecastAt:null,recentTwoHours:{
  total:0,STRONG:0,STANDARD:0,CAUTION:0}};
 if(!Array.isArray(rows)||!Number.isFinite(now))return out;
 const since=now-2*60*60_000,seen=new Set();
 const labels={'🟣 СИЛЬНЫЙ ПРОГНОЗ':'STRONG',
  '🔵 ОБЫЧНЫЙ ПРОГНОЗ':'STANDARD','🟡 ПОВЫШЕННЫЙ РИСК':'CAUTION'};
 // Keep the 2-hour phone-topic audit backward compatible with older notices.
 const re=/^🔮 (🟣 СИЛЬНЫЙ ПРОГНОЗ|🔵 ОБЫЧНЫЙ ПРОГНОЗ|🟡 ПОВЫШЕННЫЙ РИСК) · ([A-Z0-9]{2,24}) (?:(?:🟢 |🟩 ⬆️ )?LONG|(?:🔴 |🟥 ⬇️ )?SHORT)$/u;
 for(const row of rows){
  if(row?.event!=='message'||typeof row.title!=='string')continue;
  const match=row.title.match(re),epoch=Number(row.time);
  const binary=/^🔮 ПРОГНОЗ · [A-Z0-9]{2,24} (?:🟩 ⬆️ LONG|🟥 ⬇️ SHORT)$/u.test(row.title);
  const strength=match?labels[match[1]]:binary&&typeof row.message==='string'?
   row.message.match(/^🧪 Сила: (STRONG|STANDARD|CAUTION)$/mu)?.[1]:null;
  if(!strength||!Number.isSafeInteger(epoch))continue;
  const at=epoch*1000;
  if(at<since||at>now+5000)continue;
  const id=typeof row.sequence_id==='string'&&/^[a-f0-9]{32}$/.test(row.sequence_id)?
   row.sequence_id:null;
  if(id&&seen.has(id))continue;
  if(id)seen.add(id);
  out.lastForecastAt=Math.max(out.lastForecastAt||0,at);
  out.recentTwoHours.total++;
  out.recentTwoHours[strength]++;
 }
 return out;
}
// Derived forecast topic is passed from health route; never returned or logged.
// Gateway availability != a subscribed Android device or correct display settings.
export async function forecastGatewayHealth(topic,fetchImpl=fetch,now=Date.now()){
 if(!safeTopic(topic))return {configured:false,reachable:null,
  ...summarizeForecastNtfyHistory([],now),deliveryToPhoneVerified:false};
 try{
  const rows=await pullTopic(topic,'2h',fetchImpl);
  return {configured:true,reachable:true,
   ...summarizeForecastNtfyHistory(rows,now),deliveryToPhoneVerified:false};
 }catch{
  return {configured:true,reachable:false,
   ...summarizeForecastNtfyHistory([],now),deliveryToPhoneVerified:false};
 }
}

async function publishHeartbeat(topic,body,fetchImpl=fetch){
 const response=await fetchImpl(BASE,{method:'POST',signal:AbortSignal.timeout(4500),
  headers:{'Content-Type':'application/json','X-Firebase':'no','User-Agent':'WEEX-RADAR/1.0'},
  body:JSON.stringify({topic,priority:1,title:'WEEX RADAR · служебная отметка',
   message:JSON.stringify(body)})});
 if(!response.ok)throw Error('health heartbeat HTTP '+response.status);
}

export async function monitorDispatch({source,http,markets,early,ntfy,scanBody,now=Date.now(),
 fetchImpl=fetch,env=process.env}){
 if(!['cron','github'].includes(source))return {action:'ignored'};
 const topic=monitorTopic(env);
 const main=env.NTFY_TOPIC;
 if(!topic||!safeTopic(main))return {action:'unconfigured'};
 if(source==='cron'){
  if(!shouldHeartbeat(now))return {action:'not-due'};
  const recent=await latestHeartbeat(fetchImpl,env);
  // If the provider cannot be checked, avoid doubling its request load.
  if(!recent.reachable)return {action:'ntfy-unreachable'};
  const bucket=Math.floor(now/HEARTBEAT_MS);
  if(recent.last&&recent.last.bucket===bucket)return {action:'already-sent'};
  const snapshot=markets||{total:0,weex:0,bybit:0,unavailable:0};
  const earlySnapshot={checked:Number(early?.checked)||0,failedMarkets:Number(early?.failedMarkets)||0};
  const ntfyFailed=Number(ntfy?.failed)>0||Number(early?.ntfy?.failed)>0;
  // Owner-only STATUS notices are separate from the trade topic.
  // The one-time private subscription invitation is opt-in, not a trade.
  let statusSetupSent=recent.last?.statusSetupSent===true;
  if(env.VERCEL_ENV==='production'&&!statusSetupSent){
   try{statusSetupSent=await statusOnboarding(statusSetupSent,env,fetchImpl)}
   catch(e){console.warn('WEEX_RADAR_STATUS_INVITE_UNAVAILABLE '+
    String(e.message||e).slice(0,55))}
  }
  const data={v:1,source:'cron',at:now,bucket,http,
   revision:releaseRevision(env),statusSetupSent,
   five:snapshot,early:earlySnapshot,ntfyFailed,
   ...(scanBody?{scanner:scannerEvidence(http,scanBody,markets,now)}:{}),
   // Since expansion #92 both scans cover 30. Missing markets fail closed.
   healthy:http===200&&snapshot.total===30&&snapshot.weex===snapshot.total&&
    snapshot.unavailable===0&&snapshot.bybit===0&&
    earlySnapshot.checked===snapshot.total&&earlySnapshot.failedMarkets===0&&!ntfyFailed};
  await publishHeartbeat(topic,data,fetchImpl);
  if(env.VERCEL_ENV==='production'){
   try{
    const status=await publishCronStatus({previous:recent.last,current:data,
     now,env,fetchImpl});
    if(status.action==='sent')console.info('WEEX_RADAR_STATUS_SENT '+
     JSON.stringify({kind:status.kind,healthy:data.healthy}));
   }catch(e){console.warn('WEEX_RADAR_STATUS_SEND_UNAVAILABLE '+
    String(e.message||e).slice(0,55))}
  }
  console.info('WEEX_RADAR_HEALTH_HEARTBEAT '+JSON.stringify({
   healthy:data.healthy,five:data.five,early:data.early,ntfyFailed:data.ntfyFailed
  }));
  return {action:'recorded',healthy:data.healthy};
 }
 // Independent GitHub schedule is an imperfect backup; it can run late/stop.
 const recent=await latestHeartbeat(fetchImpl,env);
 if(!recent.reachable||!recent.last)return {action:'not-enough-evidence'};
 const age=now-recent.last.at;
 if(age<=STALE_MS||age>12*3600_000)return {action:'cron-recent'};
 // Never post operational errors to the LONG/SHORT topic.
 // An opted-in owner receives a separate STATUS notice; if the ntfy relay
 // is unavailable, only the existing diagnostics log can report a failure.
 let statusAction='diagnostics-only';
 if(env.VERCEL_ENV==='production'){
  try{
   const status=await publishStaleStatus({heartbeat:recent.last,now,env,fetchImpl});
   statusAction=status.action;
  }catch(e){console.warn('WEEX_RADAR_STATUS_STALE_UNAVAILABLE '+
   String(e.message||e).slice(0,55))}
 }
 console.warn('WEEX_RADAR_HEALTH_CRON_STALE '+JSON.stringify({
  ageMinutes:Math.round(age/60000),notification:statusAction
 }));
 return {action:'recorded-in-diagnostics-only',stale:true};
}

