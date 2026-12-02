// Read-only per-notice timer capability. No orders, no market fetch, no new cron.
// A capability is restricted to one published PRE_BREAK and expires after 60 min.
// The topic is never returned, logged, embedded in a link, or accepted from a client.
import {createHmac,timingSafeEqual} from 'node:crypto';
import {parseEarlyNotification} from './early-study.mjs';
import {parseConfirmedNotification} from './signal-quality.mjs';
const FIVE=300000,TTL=3600000,MAX=250000;
const finite=x=>typeof x==='number'&&Number.isFinite(x)&&x>0;
const key=env=>typeof env.NTFY_TOPIC==='string'&&/^[A-Za-z0-9_-]{16,64}$/.test(env.NTFY_TOPIC)?env.NTFY_TOPIC:null;
const mac=(payload,secret)=>createHmac('sha256',secret).update('weex-scenario-timer-v1:'+payload).digest('hex');
function valid(d){
 return d?.v===1&&/^[a-f0-9]{32}$/.test(d.id||'')&&/^[A-Z0-9]{2,24}$/.test(d.symbol||'')&&
 ['LONG','SHORT'].includes(d.side)&&Number.isSafeInteger(d.sent)&&d.sent>0&&
 d.deadline===Math.floor((d.sent+900000)/FIVE)*FIVE&&
 [d.reference,d.trigger,d.invalidation].every(finite)&&
 (d.side==='LONG'?d.trigger>d.invalidation:d.trigger<d.invalidation);
}
export function timerLink(signal,id,now,env=process.env){
 const secret=key(env),f=signal?.forecast;
 if(!secret||signal?.exchange!=='WEEX'||signal.watchType!=='PRE_BREAK'||
 f?.mode!=='PRE_BREAK_SCENARIO'||f.direction!==signal.direction)return null;
 const d={v:1,id,symbol:signal.symbol,side:signal.direction,sent:now,
  deadline:Math.floor((now+900000)/FIVE)*FIVE,
  reference:signal.livePrice??signal.closePrice,trigger:f.triggerPrice,invalidation:f.invalidationPrice};
 if(!valid(d))return null;
 const payload=Buffer.from(JSON.stringify(d)).toString('base64url');
 return 'https://weex-radar.vercel.app/scenario-timer.html#'+payload+'.'+mac(payload,secret);
}
export function verifyTimerToken(token,now=Date.now(),env=process.env){
 const secret=key(env);
 if(!secret||typeof token!=='string'||token.length>1200||!/^[-_A-Za-z0-9]+\.[a-f0-9]{64}$/.test(token))return null;
 const [payload,sig]=token.split('.');
 if(!timingSafeEqual(Buffer.from(sig,'hex'),Buffer.from(mac(payload,secret),'hex')))return null;
 try{const d=JSON.parse(Buffer.from(payload,'base64url').toString('utf8'));
  return valid(d)&&now>=d.sent-5000&&now<=d.sent+TTL?d:null;
 }catch{return null;}
}
// Explicit linkage is emitted only on the already-approved strong signal path.
// A same-symbol ordinary signal is NOT proof that this scenario was confirmed.
export function linkedForecastMarker(signal){
 const t=signal?.twoStage;
 return signal?.level==='STRONG'&&t?.stage==='CONFIRMED_AFTER_EARLY'&&
 t.observedEarlyAlert===true&&Number.isSafeInteger(t.earlySentAt)&&t.earlySentAt>0?
 '\nСвязь с прогнозом: '+t.earlySentAt:'';
}
export function timerReceiptState(d,rows,now){
 const found=rows.filter(r=>r?.sequence_id===d.id).map(parseEarlyNotification)
  .filter(r=>r?.watchType==='PRE_BREAK'&&r.symbol===d.symbol&&r.direction===d.side&&
    r.sentAt>=d.sent-1000&&r.sentAt<=d.sent+15000&&r.sentAt<=now)
  .sort((a,b)=>a.sentAt-b.sentAt)[0];
 if(!found)return {state:'RECEIPT_UNKNOWN',receiptAt:null,linkedAt:null};
 const linked=rows.filter(r=>typeof r.title==='string'&&r.title.startsWith('🟢 ВХОДИ · ')&&
  typeof r.message==='string'&&r.message.split('\n').includes('Связь с прогнозом: '+found.sentAt))
  .map(parseConfirmedNotification).filter(r=>r&&r.level==='STRONG'&&r.symbol===d.symbol&&r.direction===d.side&&
  r.sentAt>found.sentAt&&r.sentAt<=now&&r.sentAt<=d.deadline+90000&&
  Number.isSafeInteger(r.candleCloseAt)&&r.candleCloseAt>found.sentAt&&r.candleCloseAt<=d.deadline&&
  (d.side==='LONG'?r.entry>d.trigger:r.entry<d.trigger)).sort((a,b)=>a.sentAt-b.sentAt)[0];
 return {state:linked?'LINKED_NOTICE':now>=d.deadline+90000?'WINDOW_ENDED':
  now>=d.deadline?'FINAL_CHECK_PENDING':'OBSERVING',receiptAt:found.sentAt,linkedAt:linked?.sentAt??null};
}
export async function handleScenarioTimer(req,res,{env=process.env,now=Date.now(),fetchImpl=fetch}={}){
 res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');
 const token=typeof req.headers?.authorization==='string'&&req.headers.authorization.startsWith('Bearer ')?req.headers.authorization.slice(7):null;
 const d=verifyTimerToken(token,now,env);
 if(!d)return res.status(401).json({error:'INVALID_OR_EXPIRED_TIMER'});
 const base={serverNow:now,symbol:d.symbol,direction:d.side,sentAt:d.sent,deadline:d.deadline,
  reference:d.reference,trigger:d.trigger,invalidation:d.invalidation,ordersSent:0};
 try{
  const topic=key(env);
  const r=await fetchImpl('https://ntfy.sh/'+encodeURIComponent(topic)+'/json?poll=1&since=65m',
   {signal:AbortSignal.timeout(3500),cache:'no-store'});
  if(!r.ok)throw Error('history unavailable');
  const raw=await r.text();
  if(raw.length>MAX)throw Error('history size');
  const rows=[];for(const line of raw.split(/\r?\n/)){
   if(!line.trim())continue;
   try{const x=JSON.parse(line);if(x.topic===topic&&x.event==='message')rows.push(x)}catch{}
  }
  return res.status(200).json({...base,...timerReceiptState(d,rows,now)});
 }catch{return res.status(200).json({...base,state:'HISTORY_UNKNOWN',receiptAt:null,linkedAt:null});}
}
