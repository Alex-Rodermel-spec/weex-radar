// Read-only per-notice timer capability. No orders, no new cron.
// A single public WEEX minute-candle read is allowed on an authenticated timer view.
// A capability is restricted to one published PRE_BREAK and expires after 60 min.
// The topic is never returned, logged, embedded in a link, or accepted from a client.
import {createHmac,timingSafeEqual} from 'node:crypto';
import {isConfirmedRadarTitle} from './mega-radar-format.mjs';
import {parseEarlyNotification} from './early-study.mjs';
import {parseConfirmedNotification} from './signal-quality.mjs';
import {forecastTopic} from './ntfy-forecast-topic.mjs';
import {forecastNotificationAllowed} from './forecast-notification-universe.mjs';
import {profileSymbols,marketForecastProfile} from './market-forecast-profiles.mjs';
const FIVE=300000,MIN=60000,TTL=3600000,MAX=250000;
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
// Separate signed capability for a real independent forecast, NOT a PRE_BREAK.
const forecastStart=sent=>Math.ceil((sent+1)/MIN)*MIN;
function validForecastTimer(d){
 return d?.v===2&&/^[a-f0-9]{32}$/.test(d.id||'')&&
 forecastNotificationAllowed(d.symbol)&&['LONG','SHORT'].includes(d.side)&&
 Number.isSafeInteger(d.sent)&&d.sent>0&&finite(d.reference)&&
 d.deadline===forecastStart(d.sent)+15*MIN;
}
export function forecastTimerLink(d,notice,id,now,env=process.env){
 const secret=key(env);
 if(!secret||d?.exchange!=='WEEX'||!['LONG_BIAS','SHORT_BIAS'].includes(d.combinedDirection)||
  d.notTrade!==true||d.signalPermission!==false||d.ordersSent!==0)return null;
 const ref=notice?.message?.match(/^Цена 1М:\s*(\d+(?:\.\d+)?)\s+USDT\b/mu);
 const payload={v:2,id,symbol:d.symbol,side:d.combinedDirection==='LONG_BIAS'?'LONG':'SHORT',
  sent:now,deadline:forecastStart(now)+15*MIN,reference:ref?Number(ref[1]):null};
 if(!validForecastTimer(payload))return null;
 const encoded=Buffer.from(JSON.stringify(payload)).toString('base64url');
 return 'https://weex-radar.vercel.app/scenario-timer.html#'+encoded+'.'+mac(encoded,secret);
}
// FOLLOWER capability is restricted to a separate published research notice.
const followerSymbols=new Set(profileSymbols().filter(s=>marketForecastProfile(s)?.group.endsWith('CRYPTO')));
function validFollowerTimer(d){
 return d?.v===3&&/^[a-f0-9]{32}$/.test(d.id||'')&&
 followerSymbols.has(d.symbol)&&['LONG','SHORT'].includes(d.side)&&
 Number.isSafeInteger(d.sent)&&d.sent>0&&finite(d.reference)&&
 d.deadline===forecastStart(d.sent)+15*MIN;
}
export function followerTimerLink(candidate,notice,id,now,env=process.env){
 const secret=key(env);
 if(!secret||candidate?.kind!=='POSSIBLE_LAGGING_CRYPTO_NOT_VERIFIED'||
  candidate.publicationStatus!=='RESEARCH_NOT_SENT'||candidate.ordersSent!==0||
  notice?.sequenceId!==id||
  !notice?.message?.split('\n').includes('Цена 1М: '+candidate.referencePrice+' USDT'))return null;
 const d={v:3,id,symbol:candidate.symbol,side:candidate.direction,sent:now,
  deadline:forecastStart(now)+15*MIN,reference:candidate.referencePrice};
 if(!validFollowerTimer(d))return null;
 const encoded=Buffer.from(JSON.stringify(d)).toString('base64url');
 return 'https://weex-radar.vercel.app/scenario-timer.html#'+encoded+'.'+mac(encoded,secret);
}
export function followerReceipt(row,topic,d,now){
 const title='👣 №110 · ВОЗМОЖНАЯ ДОГОНЯЮЩАЯ · '+d.symbol+(d.side==='LONG'?' 🟩 LONG?':' 🟥 SHORT?');
 const sentAt=row?.time*1000;
 if(row?.event!=='message'||row.topic!==topic||row.sequence_id!==d.id||row.title!==title||
  !Number.isSafeInteger(row.time)||sentAt<d.sent-1000||sentAt>d.sent+15000||sentAt>now||
  typeof row.message!=='string'||!row.message.split('\n').includes('Цена 1М: '+d.reference+' USDT')||
  !row.message.split('\n').includes('🧪 ГИПОТЕЗА · НЕ СИГНАЛ ВХОДА.'))return null;
 return {id:d.id,symbol:d.symbol,direction:d.side,reference:d.reference,sentAt};
}
// The source receipt remains immutable. Sign only an observation scheduling
// preference on the owner's new phone link, not an entry authorization.
export function withObservationCheck(link,delay,env=process.env,now=Date.now()){
 if(![5,10,15].includes(delay))return link;
 try{
  const u=new URL(link);
  if(u.origin!=='https://weex-radar.vercel.app'||u.pathname!=='/scenario-timer.html'||u.search)return link;
  const d=verifyTimerToken(u.hash.slice(1),now,env),secret=key(env);
  if(!secret||![2,3].includes(d?.v))return link;
  const payload=Buffer.from(JSON.stringify({...d,preferredCheck:delay})).toString('base64url');
  return u.origin+u.pathname+'#'+payload+'.'+mac(payload,secret);
 }catch{return link;}
}
export function verifyTimerToken(token,now=Date.now(),env=process.env){
 const secret=key(env);
 if(!secret||typeof token!=='string'||token.length>1200||!/^[-_A-Za-z0-9]+\.[a-f0-9]{64}$/.test(token))return null;
 const [payload,sig]=token.split('.');
 if(!timingSafeEqual(Buffer.from(sig,'hex'),Buffer.from(mac(payload,secret),'hex')))return null;
 try{const d=JSON.parse(Buffer.from(payload,'base64url').toString('utf8'));
  if(d.preferredCheck!==undefined&&(![2,3].includes(d.v)||![5,10,15].includes(d.preferredCheck)))return null;
  return (valid(d)||validForecastTimer(d)||validFollowerTimer(d))&&now>=d.sent-5000&&now<=d.sent+TTL?d:null;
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
 const linked=rows.filter(r=>isConfirmedRadarTitle(r.title)&&
  typeof r.message==='string'&&r.message.split('\n').includes('Связь с прогнозом: '+found.sentAt))
  .map(parseConfirmedNotification).filter(r=>r&&r.level==='STRONG'&&r.symbol===d.symbol&&r.direction===d.side&&
  r.sentAt>found.sentAt&&r.sentAt<=now&&r.sentAt<=d.deadline+90000&&
  Number.isSafeInteger(r.candleCloseAt)&&r.candleCloseAt>found.sentAt&&r.candleCloseAt<=d.deadline&&
  (d.side==='LONG'?r.entry>d.trigger:r.entry<d.trigger)).sort((a,b)=>a.sentAt-b.sentAt)[0];
 return {state:linked?'LINKED_NOTICE':now>=d.deadline+90000?'WINDOW_ENDED':
  now>=d.deadline?'FINAL_CHECK_PENDING':'OBSERVING',receiptAt:found.sentAt,linkedAt:linked?.sentAt??null};
}
// Observe only complete minutes strictly after the actual published receipt.
// An invalidation touch wins over any recovery in the same candle.
// No future bars, no invented entry, no changes to #108 or ntfy delivery.
export function observeScenarioMarket(d,receipt,raw,now){
 const unknown={status:'MARKET_UNKNOWN',lastPrice:null,observedAt:null,invalidatedAt:null,recoveryAt:null};
 if(!Number.isSafeInteger(receipt)||!Array.isArray(raw)||raw.length>125)return unknown;
 const start=Math.ceil((Math.max(d.sent,receipt)+1)/MIN)*MIN;
 const end=Math.min(d.deadline,Math.floor((now-1000)/MIN)*MIN);
 if(end<=start)return {...unknown,status:'WAITING_FIRST_CLOSED_MINUTE'};
 const bars=new Map();
 for(const r of raw){
  if(!Array.isArray(r)||r.length<6)continue;
  const [time,open,high,low,close,volume]=r.slice(0,6).map(Number);
  if(!Number.isSafeInteger(time)||time%MIN||time<start||time>=end||
   ![open,high,low,close].every(finite)||!Number.isFinite(volume)||volume<0||
   high<Math.max(open,close,low)||low>Math.min(open,close))continue;
  if(bars.has(time))return unknown;
  bars.set(time,{time,high,low,close});
 }
 const side=d.side==='LONG'?1:-1;
 let trough=0,streak=0,prev=0,recoveryAt=null,lastPrice=null,observedAt=null;
 for(let time=start;time<end;time+=MIN){
  const b=bars.get(time);
  if(!b)return unknown;
  const at=time+MIN;
  lastPrice=b.close;observedAt=at;
  if(side===1?b.low<=d.invalidation:b.high>=d.invalidation)
   return {status:'INVALIDATED',lastPrice,observedAt,invalidatedAt:at,recoveryAt:null};
  // Existing shadow policy: >=10bps adverse close, >=5bps recovery,
  // two improving closes, earliest fifth complete minute. Not entry permission.
  const m=Math.round(side*(b.close/d.reference-1)*1000000)/100;
  if(m<trough){trough=m;streak=0;}else streak=m>prev?streak+1:0;
  if(!recoveryAt&&at-start>=5*MIN&&trough<=-10&&m-trough>=5&&streak>=2&&m<=10)recoveryAt=at;
  prev=m;
 }
 return {status:recoveryAt?'RECOVERY_OBSERVED':trough<=-10?'PULLBACK_OBSERVED':'WATCHING',
  lastPrice,observedAt,invalidatedAt:null,recoveryAt};
}
async function readScenarioMarket(d,receipt,now,fetchImpl){
 try{
  const r=await fetchImpl('https://api-contract.weex.com/capi/v3/market/klines?symbol='+encodeURIComponent(d.symbol)+'&interval=1m&limit=65',
   {signal:AbortSignal.timeout(2500),cache:'no-store'});
  if(!r.ok)throw Error('market unavailable');
  const raw=await r.text();
  if(raw.length>MAX)throw Error('market size');
  const parsed=JSON.parse(raw);
  return observeScenarioMarket(d,receipt,Array.isArray(parsed)?parsed:parsed?.data,now);
 }catch{return {status:'MARKET_UNKNOWN',lastPrice:null,observedAt:null,invalidatedAt:null,recoveryAt:null}}
}
// FORECAST/FOLLOWER capabilities only read their own notification channel.
// Neither can read the trading topic or link an entry notice.
async function handleForecastTimer(d,res,{env,now,fetchImpl}){
 const isFollower=d.v===3;
 const base={kind:isFollower?'FOLLOWER':'FORECAST',serverNow:now,symbol:d.symbol,direction:d.side,
  sentAt:d.sent,deadline:d.deadline,reference:d.reference,ordersSent:0,
  entryConfirmed:false,receiptAt:null,linkedAt:null,preferredCheck:d.preferredCheck??5};
 try{
  const topicFor=isFollower?(await import('./v110-follower-notify.mjs')).followerTopic:forecastTopic;
  const topic=topicFor(env);
  if(!topic)throw Error('history unavailable');
  const {parsePublishedForecast,normalizeForecastMinutes,evaluatePublishedForecast}=
   await import('./forecast-journal.mjs');
  const matches=[];
  async function readTopic(t){
   const r=await fetchImpl('https://ntfy.sh/'+encodeURIComponent(t)+'/json?poll=1&since=65m',
    {signal:AbortSignal.timeout(3500),cache:'no-store'});
   if(!r.ok)throw Error('history unavailable');
   const raw=await r.text();
   if(raw.length>MAX)throw Error('history size');
   for(const line of raw.split(/\r?\n/)){
    try{
     const row=JSON.parse(line);
     const f=isFollower?followerReceipt(row,t,d,now):parsePublishedForecast(row,t,now,env);
     if(f&&f.id===d.id&&f.symbol===d.symbol&&f.direction===d.side&&
      f.reference===d.reference&&f.sentAt>=d.sent-1000&&f.sentAt<=d.sent+15000&&f.sentAt<=now)matches.push(f);
    }catch{}
   }
  }
  await readTopic(topic);
  const old=topicFor(env,{legacy:true});
  if(!matches.length&&old!==topic&&now<Date.UTC(2026,11,5,12))await readTopic(old);
  if(matches.length!==1)return res.status(200).json({...base,state:'RECEIPT_UNKNOWN'});
  const receipt=matches[0],start=forecastStart(receipt.sentAt),deadline=start+15*MIN;
  const checkpoints=Object.fromEntries([3,5,10,15].map(h=>[h,{
   at:start+h*MIN,status:'PENDING',moveBps:null}]));
  let market={status:'MARKET_UNKNOWN',lastPrice:null,observedAt:null};
  try{
   const m=await fetchImpl('https://api-contract.weex.com/capi/v3/market/klines?symbol='+encodeURIComponent(d.symbol)+'&interval=1m&limit=65',
    {signal:AbortSignal.timeout(2500),cache:'no-store'});
   if(!m.ok)throw Error('market unavailable');
   const body=await m.text();
   if(body.length>MAX)throw Error('market size');
   const parsed=JSON.parse(body),rawBars=Array.isArray(parsed)?parsed:parsed?.data;
   if(!Array.isArray(rawBars)||rawBars.length>125)throw Error('market format');
   const seen=new Set();
   for(const b of rawBars){
    const t=Number(b?.[0]);
    if(seen.has(t))throw Error('duplicate bars');
    seen.add(t);
   }
   const bars=normalizeForecastMinutes(rawBars,now);
   const report=evaluatePublishedForecast(receipt,bars,now);
   for(const h of [5,10,15])Object.assign(checkpoints[h],report.windows[h]);
   if(now>=start+3*MIN+1000){const a=[0,1,2].map(i=>bars.find(b=>b.time===start+i*MIN&&b.closeTime===start+(i+1)*MIN));checkpoints[3].status=a.every(b=>b&&finite(b.close))?'OBSERVED':'NO_DATA';if(checkpoints[3].status==='OBSERVED')checkpoints[3].moveBps=Math.round((receipt.direction==='LONG'?1:-1)*(a[2].close/receipt.reference-1)*1000000)/100;}
   const last=bars.filter(b=>b.time>=start&&b.closeTime<=deadline).at(-1);
   if(last)market={status:'WATCHING',lastPrice:last.close,observedAt:last.closeTime};
   else if(now<start+MIN+1000)market={status:'WAITING_FIRST_CLOSED_MINUTE',lastPrice:null,observedAt:null};
  }catch{
   for(const c of Object.values(checkpoints))if(now>=c.at+1000)c.status='NO_DATA';
  }
  const done=now>=deadline+1000,complete=Object.values(checkpoints).every(c=>c.status==='OBSERVED');
  return res.status(200).json({...base,receiptAt:receipt.sentAt,deadline,checkpoints,market,
   state:done?(complete?'FORECAST_COMPLETE':'FORECAST_INCOMPLETE'):'OBSERVING'});
 }catch{return res.status(200).json({...base,state:'HISTORY_UNKNOWN'});}
}

export async function handleScenarioTimer(req,res,{env=process.env,now=Date.now(),fetchImpl=fetch}={}){
 res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');
 const token=typeof req.headers?.authorization==='string'&&req.headers.authorization.startsWith('Bearer ')?req.headers.authorization.slice(7):null;
 const d=verifyTimerToken(token,now,env);
 if(!d)return res.status(401).json({error:'INVALID_OR_EXPIRED_TIMER'});
 if(d.v===2||d.v===3)return handleForecastTimer(d,res,{env,now,fetchImpl});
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
  const receipt=timerReceiptState(d,rows,now);
  // Preserve historical linked notice independently. Never claim a trade entry.
  const market=receipt.receiptAt===null?null:await readScenarioMarket(d,receipt.receiptAt,now,fetchImpl);
  const state=market?.status==='INVALIDATED'&&!receipt.linkedAt?'MARKET_INVALIDATED':receipt.state;
  return res.status(200).json({...base,...receipt,state,market});
 }catch{return res.status(200).json({...base,state:'HISTORY_UNKNOWN',receiptAt:null,linkedAt:null});}
}
