// BingX shadow collector: private immutable decisions, bounded snapshots, no orders.
// Production WEEX is never used. Market push is disabled until a separately acknowledged phone test.
import {createHash} from 'node:crypto';
import {captureEntryPlan,entryCardFromDecision,entryCardState,entryPreview} from '../bingx-entry-card.mjs';
import {get,put} from '@vercel/blob';
import {phoneAuthorized,PHONE_RUN} from './bingx-e2e-preview.mjs';
const M=60000,F=5*M,base='bingx/research/cycle/v1/';
const opts={access:'private',allowOverwrite:false,addRandomSuffix:false,contentType:'application/json'};
const idFor=(symbol,at,slot=null)=>createHash('sha256').update('BingX|5m|'+symbol+'|'+at+'|'+(slot===null?'confirmed':slot)).digest('hex').slice(0,24);
const safeError=e=>String(e?.message??e).replace(/https?:\/\/\S+/g,'[redacted]').slice(0,90);
async function readJson(path,read,fresh=false){const x=await read(path,{access:'private',...(fresh?{useCache:false}:{})});if(!x?.stream)return null;return JSON.parse(await new Response(x.stream).text());}
const readSafe=(p,read,fresh=false)=>readJson(p,read,fresh).catch(()=>null);
const pause=ms=>new Promise(r=>setTimeout(r,ms));
export async function immutable(path,value,write,read,{wait=pause}={}){
 let writeError=null;
 try{await write(path,JSON.stringify(value),opts);}catch(e){writeError=e;}
 let mismatch=false,readError=false;
 for(const delay of [0,250,750,1500]){
  if(delay)await wait(delay);
  try{
   const proof=await readJson(path,read,true);
   if(proof&&writeError)return {value:proof,reused:true};
   if(proof&&JSON.stringify(proof)===JSON.stringify(value))return {value:proof,reused:false};
   if(proof)mismatch=true;
  }catch{readError=true}
 }
 if(writeError)throw Error('WRITE_OR_CONFLICT_UNVERIFIED');
 throw Error(mismatch?'READBACK_MISMATCH':readError?'READBACK_ERROR':'READBACK_NOT_VISIBLE');
}
export function cycleDecision(row,symbol){
 const five=row.evidence?.five,at=five?.closeTime,now=row.observedAt;
 if(!Number.isSafeInteger(at)||at%F||!Number.isFinite(now)||at>now||now-at>=F+2000)throw Error('CLOSED_CONTEXT');
 const direction=row.confirmation?.direction??null;
 const confirmed=row.confirmation?.gate==='PHONE_LONG_SHORT'&&['LONG','SHORT'].includes(direction);
 const slot=Math.floor(now/M)*M;
 const d={id:idFor(symbol,at,confirmed?null:slot),slot,expiresAt:confirmed?at+180000:null,exchange:'BingX',symbol,candleCloseTime:at,observedAt:now,direction:confirmed?direction:row.observationDirection??null,status:confirmed?'CONFIRMED':'OBSERVATION',gate:row.confirmation?.gate??'UNAVAILABLE',price:five.close,nextCheckAt:at+F,scope:'RADAR_5M_PHONE_POLICY',fullMegaValidated:false,ordersSent:0};
 const entryPlan=captureEntryPlan(d,row.radar?.entrySnapshot);if(entryPlan){d.entryPlan=entryPlan;d.entryCostEstimate=entryCardFromDecision(d,{now})?.costs??null;}else if(confirmed)d.entryPlanReason=row.radar?.entrySnapshot?'ORIGINAL_ENTRY_SNAPSHOT_INVALID':'ORIGINAL_ENTRY_SNAPSHOT_MISSING';return d;
}
export async function cycleJournal({row,symbol,write=put,read=get,scheduledAt=null}){
 const value=cycleDecision(row,symbol);
 if(scheduledAt!==null){
  if(value.candleCloseTime!==scheduledAt)throw Error('WRONG_SCHEDULED_CANDLE');
  const f=row.evidence?.five;
  if(row.evidence?.closedOnly!==true||row.evidence?.sameExchangeTimeframeCloseMatched!==true||![f.open,f.high,f.low,f.close,f.volume].every(Number.isFinite))throw Error('CANDLE_EVIDENCE_MISSING');
  value.source='SERVER_CRON';value.scheduledAt=scheduledAt;
  value.candle={time:f.time,closeTime:f.closeTime,open:f.open,high:f.high,low:f.low,close:f.close,volume:f.volume,takerBuyVolume:null};
 }
 // Scheduled slot identity is independent of minute of retry; confirmed ID is unchanged.
 // The first durably stored per-symbol result is authoritative, never replaced by a later recalculation.
 let candidate=value,slotReused=false;
 if(scheduledAt!==null){
  if(value.status==='OBSERVATION')value.id=idFor(symbol,value.candleCloseTime,scheduledAt);
  value.slot=scheduledAt;
  value.diagnostic={gate:value.gate,radarStage:row.radar?.stage??null,advisorStatus:row.confirmation?.advisor??null,advisorReason:row.confirmation?.advisorReason??null};
  value.collectorVersion='301-reliability-v1';
  const canonical=await immutable(base+'scheduled/'+scheduledAt+'/decisions/'+symbol+'.json',value,write,read);
  candidate=canonical.value;slotReused=canonical.reused;
  if(candidate.symbol!==symbol||candidate.exchange!=='BingX'||candidate.scheduledAt!==scheduledAt||candidate.candleCloseTime!==scheduledAt||candidate.source!=='SERVER_CRON'||!candidate.candle||candidate.id!==idFor(symbol,scheduledAt,candidate.status==='CONFIRMED'?null:scheduledAt)||!['OBSERVATION','CONFIRMED'].includes(candidate.status))throw Error('SLOT_DECISION_ID_MISMATCH');
 }
 const path=base+candidate.id+'/decision.json',saved=await immutable(path,candidate,write,read);
 if(saved.value.id!==candidate.id||saved.value.exchange!=='BingX'||saved.value.symbol!==symbol||saved.value.candleCloseTime!==candidate.candleCloseTime||saved.value.direction!==candidate.direction||saved.value.status!==candidate.status)throw Error('JOURNAL_ID_MISMATCH');
 if(scheduledAt!==null&&(saved.value.source!=='SERVER_CRON'||saved.value.scheduledAt!==scheduledAt||!saved.value.candle))throw Error('SCHEDULED_EVIDENCE_MISSING');
 return {...saved,reused:saved.reused||slotReused};
}
async function marketEnabled(env,read){
 if(env.BINGX_SHADOW_MARKET_ENABLED!=='1'||!/^wr-[a-f0-9]{32}$/.test(env.BINGX_NTFY_TEST_TOPIC??'')||env.BINGX_NTFY_TEST_TOPIC===env.NTFY_TOPIC)return false;
 const phone=await readSafe('bingx/research/e2e/'+PHONE_RUN+'/receipt.json',read);
 // ACK must match the verified test receipt ID, configured after the owner confirms receipt.
 return phone?.relayAccepted===true&&phone.configuredPhoneTopicUsed===true&&typeof phone.ntfyId==='string'&&env.BINGX_PHONE_ACK_ID===phone.ntfyId;
}
export function confirmedPhoneText(d,check,now){
 const card=entryCardFromDecision(d,{now});
 const b=check?.book;
 if(!card||card.missing.length||!Number.isFinite(card.costs?.stopLossPct)||check?.symbol!==d.symbol||check?.confirmation?.gate!=='PHONE_LONG_SHORT'||check.confirmation.direction!==d.direction||check.evidence?.five?.closeTime!==d.candleCloseTime||check.quoteFresh!==true||!Number.isFinite(b?.bid)||!Number.isFinite(b?.ask)||b.bid<=0||b.ask<b.bid)return null;
 const quote={symbol:d.symbol,price:d.direction==='LONG'?b.ask:b.bid,at:b.exchangeTime};
 if(entryCardState(card,{now,quote,verified:true})!=='CONFIRMED_REVIEW')return null;
 const body=entryPreview(card,'Цена в зоне').split('\n').slice(1);
 return ['BingX · подтверждённый сигнал 5m · не ордер',...body].join('\n');
}
async function marketPush(d,{env,clock,write,read,fetchImpl,check=null,fullCardOnly=false}){
 const p=base+d.id+'/';
 const existing=await readSafe(p+'market-receipt.json',read);
 if(existing)return {...existing,reused:true};
 const now=clock();
 if(d.status!=='CONFIRMED'||!['LONG','SHORT'].includes(d.direction)||d.expiresAt<=now+15000||now-d.candleCloseTime>90000||now-d.observedAt>20000)return {delivery:'STALE_BEFORE_SEND',marketAlert:false};
 const fullText=fullCardOnly?confirmedPhoneText(d,check,now):null;
 if(fullCardOnly&&!fullText)return {delivery:'ENTRY_CARD_OR_ZONE_UNVERIFIED',marketAlert:false};
 try{await write(p+'market-claim.json',JSON.stringify({id:d.id,at:now}),opts);}
 catch{return {delivery:'CLAIM_EXISTS_OR_UNAVAILABLE',marketAlert:false,retryAllowed:false};}
 if(fullCardOnly&&!confirmedPhoneText(d,check,clock()))return {delivery:'QUOTE_STALE_AFTER_CLAIM',marketAlert:false,retryAllowed:false};
 const topic=env.BINGX_NTFY_TEST_TOPIC,title='BINGX RADAR 5m · '+d.symbol+' '+d.direction;
 const message=fullText??['Рыночное подтверждение 5m — экспериментальный канал, не ордер.','Монета: '+d.symbol,'Направление: '+d.direction,'Свеча: '+new Date(d.candleCloseTime).toISOString(),'ID: '+d.id,'MEGA/FOLLOWER/NEWS полностью не проверены.'].join('\n');
 let result={id:d.id,symbol:d.symbol,direction:d.direction,candleCloseTime:d.candleCloseTime,marketAlert:true,phoneVerified:false,delivery:'OUTCOME_UNKNOWN',retryAllowed:false};
 try{
  const x=await fetchImpl('https://ntfy.sh/',{method:'POST',redirect:'error',signal:AbortSignal.timeout(5500),headers:{'Content-Type':'application/json'},body:JSON.stringify({topic,title,message,priority:3,sequence_id:d.id+'00000000'})});
  result.httpStatus=x.status;
  if(!x.ok)result.delivery='RELAY_REJECTED';
  else{const b=await x.json().catch(()=>null);if(b?.event==='message'&&b.topic===topic&&b.message===message&&/^[A-Za-z0-9_-]{1,100}$/.test(b.id??'')){result.delivery='RELAY_ACCEPTED';result.ntfyId=b.id;result.ntfyTime=b.time;}else result.delivery='RELAY_RESPONSE_UNVERIFIED';}
 }catch{}
 try{const saved=await immutable(p+'market-receipt.json',result,write,read);return {...saved.value,receiptVerified:true};}
 catch{return {...result,receiptVerified:false};}
}
const manifest=(slot,shard)=>base+'scheduled/'+slot+'/'+shard+'.json';
export async function cycle({authorization,calculate,env=process.env,clock=Date.now,write=put,read=get,fetchImpl=fetch,shard=null,scheduledAt=null,verifyBeforePush=null,fullCardOnly=false}){
 const out={exchange:'BingX',preview:true,ordersSent:0};
 if(env.VERCEL_ENV!=='preview'||env.VERCEL_GIT_COMMIT_REF!=='research/bingx-market-adapter-20261208'||!phoneAuthorized(authorization,env.BINGX_PHONE_TEST_TOKEN))return {...out,state:'BLOCKED_AUTH_OR_ENV'};
 const scheduled=scheduledAt!==null;
 if(scheduled&&(!Number.isInteger(shard)||shard<0||shard>=6||!Number.isSafeInteger(scheduledAt)||scheduledAt%F||Math.floor(clock()/F)*F!==scheduledAt))return {...out,state:'INVALID_SCHEDULE_SLOT'};
 if(scheduled){const old=await readSafe(manifest(scheduledAt,shard),read,true);if(old)return {...old,reused:true,manifestVerified:true};}
 const startedAt=clock(),rows=await calculate(),results=[],enabled=scheduled&&await marketEnabled(env,read);
 for(const row of rows){
  if(row.status!=='OK'){results.push({symbol:row.symbol,status:'UNAVAILABLE',error:row.error,errorDetail:row.errorDetail??null,phase:row.phase??'ACQUIRE',scheduledAt,collectorVersion:'301-reliability-v1'});continue;}
  try{
   const {value:d,reused}=await cycleJournal({row,symbol:row.symbol,write,read,scheduledAt});
   let push={delivery:'NOT_ENABLED'};
   if(enabled&&d.status==='CONFIRMED'&&reused){const prior=await readSafe(base+d.id+'/market-receipt.json',read,true);push=prior??{delivery:'REUSED_NO_RESEND',marketAlert:false};}
   if(enabled&&d.status==='CONFIRMED'&&!reused){
    const check=typeof verifyBeforePush==='function'?await verifyBeforePush(row.symbol).catch(()=>null):null;
    if(check?.confirmation?.gate==='PHONE_LONG_SHORT'&&check.confirmation.direction===d.direction&&check.evidence?.five?.closeTime===d.candleCloseTime&&check.quoteFresh===true)push=await marketPush(d,{env,clock,write,read,fetchImpl,check,fullCardOnly});
    else push={delivery:'FRESH_RECHECK_REJECTED',marketAlert:false};
   }
   results.push({...d,journalVerified:true,reused,...push});
  }catch(e){results.push({symbol:row.symbol,status:'JOURNAL_FAILED',phase:'JOURNAL',scheduledAt,collectorVersion:'301-reliability-v1',error:safeError(e)});}
 }
 const result={...out,state:'JOURNALED_SHADOW',source:scheduled?'SERVER_CRON':'MANUAL_SHADOW',collectorVersion:'301-reliability-v1',scheduledAt,shard,startedAt,finishedAt:clock(),results,deliveryEnabled:enabled,reason:enabled?'RADAR_5M_ONLY':'PHONE_ACK_OR_SHADOW_DELIVERY_DISABLED'};
 if(scheduled){try{const saved=await immutable(manifest(scheduledAt,shard),result,write,read);return {...saved.value,manifestVerified:true,reused:saved.reused};}catch(e){return {...result,state:'MANIFEST_FAILED',manifestVerified:false,error:safeError(e)};}}
 return result;
}
export async function cycleLatest(now=Date.now(),{read=get}={}){
 const slot=Math.floor(now/F)*F,slots=[slot,slot-F],runs=[];
 for(const t of slots){const batches=await Promise.all(Array.from({length:6},(_,i)=>readSafe(manifest(t,i),read)));const a=batches.filter(x=>x?.scheduledAt===t&&x.source==='SERVER_CRON');if(a.length)runs.push({slot:t,shards:a.length,rows:a.flatMap(x=>x.results??[]),finishedAt:Math.max(...a.map(x=>x.finishedAt)),deliveryEnabled:a.some(x=>x.deliveryEnabled)});}
 const current=runs[0]??null;
 const test=await readSafe('bingx/research/e2e/'+PHONE_RUN+'/receipt.json',read);
 const phone=test?{runId:test.runId,state:test.state,ntfyId:test.ntfyId??null,ntfyTime:test.ntfyTime??null,relayAccepted:test.relayAccepted,phoneVerified:false}:null;
 return {exchange:'BingX',source:'SERVER_CRON',observedAt:now,slot,nextCheckAt:slot+F,latest:current,previous:runs[1]?{slot:runs[1].slot,shards:runs[1].shards,journaled:runs[1].rows.filter(x=>x.journalVerified).length}:null,phone,ordersSent:0};
}
export async function cycleStatus(symbol,at,{read=get,now=Date.now()}={}){
 const confirmed=await readSafe(base+idFor(symbol,at)+'/decision.json',read);
 if(confirmed?.status==='CONFIRMED'&&confirmed.expiresAt>now)return {...confirmed,journalVerified:true};
 const d=await readSafe(base+idFor(symbol,at,Math.floor(now/M)*M)+'/decision.json',read);
 return d?{...d,journalVerified:true}:null;
}
