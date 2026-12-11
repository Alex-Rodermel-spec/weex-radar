// #301 read-only PC archive and isolated actual-confirmation paper retest.
// Main scanner, gates, timer, ntfy, and trading paths are never called.
import {get,put} from '@vercel/blob';
import {entryCardFromDecision,entryPreview} from '../bingx-entry-card.mjs';
import {createHash} from 'node:crypto';
import {MEMORY_SYMBOLS,memoryGroup} from '../memory-universe.mjs';
import {retestEntry} from './bingx-breakout-research.mjs';
import {ORIGINAL_PILOT_END as END,restartWindow} from './bingx-radar-window.mjs';
const M=60000,F=5*M,HOLD=15*M,START=1796757300000,BASE='bingx/research/cycle/v1/',Q='bingx/research/retest-actual/v1/';
export const symbols=MEMORY_SYMBOLS.filter(s=>memoryGroup(s)==='CRYPTO'||s==='XAUTUSDT');
const idFor=(s,t)=>createHash('sha256').update('BingX|5m|'+s+'|'+t+'|confirmed').digest('hex').slice(0,24);
const safe=e=>String(e?.message??e).replace(/https?:\/\/\S+/g,'[redacted]').slice(0,100);
const opts={access:'private',allowOverwrite:false,addRandomSuffix:false,contentType:'application/json'};
const validSlot=(t,w=null)=>Number.isSafeInteger(t)&&t%F===0&&(t>=START&&t<END||!!w&&t>=w.from&&t<w.until);
const valid=(r,s,t)=>r?.symbol===s&&r.exchange==='BingX'&&r.candleCloseTime===t&&r.scheduledAt===t&&r.source==='SERVER_CRON'&&typeof r.id==='string'&&['OBSERVATION','CONFIRMED'].includes(r.status);
const confirmed=(r,s,t)=>valid(r,s,t)&&r.status==='CONFIRMED'&&r.id===idFor(s,t)&&r.gate==='PHONE_LONG_SHORT'&&['LONG','SHORT'].includes(r.direction);
async function read(path,reader=get){try{const x=await reader(path,{access:'private'});return x?.stream?{state:'OK',v:JSON.parse(await new Response(x.stream).text())}:{state:'MISSING'};}catch{return {state:'READ_ERROR_OR_MISSING'};}}
export async function archiveSlot(t,reader=get,w=null){
 if(!validSlot(t,w))throw Error('INVALID_SLOT');
 const groups=await Promise.all(Array.from({length:6},(_,i)=>read(BASE+'scheduled/'+t+'/'+i+'.json',reader)));
 const rows=[],signals=[];
 for(let i=0;i<6;i++){
  const g=groups[i],m=g.v,ok=g.state==='OK'&&m?.scheduledAt===t&&m.source==='SERVER_CRON'&&m.shard===i&&Array.isArray(m.results);
  for(const s of symbols.slice(i*3,i*3+3)){
   const found=ok?m.results.filter(r=>r.symbol===s):[],r=found.length===1?found[0]:null;
   const good=valid(r,s,t)&&r.journalVerified===true;
   // For missing/unverified rows, independently check deterministic confirmation ID.
   if(good&&r.status==='OBSERVATION'){rows.push({...r,expectedClose:t,outcomeRecorded:true});continue;}
   const a=await read(BASE+idFor(s,t)+'/decision.json',reader),d=a.v;
   if(confirmed(d,s,t)){
    const p=await read(BASE+d.id+'/market-receipt.json',reader),v=p.v;
    const match=v?.id===d.id&&v.symbol===s&&v.direction===d.direction&&v.candleCloseTime===t;
    const signal={...d,expectedClose:t,journalVerified:true,manifestVerified:good,receiptMatch:match,receiptState:p.state,delivery:match?v.delivery:(r?.delivery??'RECEIPT_NOT_VERIFIED'),ntfyId:match?v.ntfyId??null:null,phoneVerified:false,ownerPhoneConfirmed:d.id==='ecbe7ff5281e72803b2940bd'&&match&&v.ntfyId==='euJdbnX842sF'};
    rows.push({...signal,outcomeRecorded:true});signals.push(signal);continue;
   }
   rows.push({symbol:s,expectedClose:t,candleCloseTime:null,status:'UNAVAILABLE',outcomeRecorded:!!(r&&['UNAVAILABLE','JOURNAL_FAILED'].includes(r.status)&&r.error),collectorVersion:r?.collectorVersion??m?.collectorVersion??null,phase:r?.phase??null,errorDetail:r?.errorDetail??null,error:r?.error??(good?'CONFIRMATION_READ_UNVERIFIED':ok?'DECISION_MISSING_OR_INVALID':g.state==='OK'?'INVALID_MANIFEST':g.state),journalVerified:false,confirmationRead:a.state});
  }
 }
 return {slot:t,rows,signals,verified:rows.filter(r=>r.journalVerified).length,manifestCount:groups.filter((x,i)=>x.state==='OK'&&x.v?.scheduledAt===t&&x.v.shard===i&&x.v.source==='SERVER_CRON').length};
}
export function displayRow(r,{lastVerifiedClose=null,now,slot,archived=false,pending=false}){
 const good=r.journalVerified===true,active=good&&r.status==='CONFIRMED'&&!archived&&r.expiresAt>now&&now-slot< F;
 let decision,reason;
 if(!good){decision=pending&&!r.error?.startsWith('BINGX_')?'WAIT_CYCLE':'NO_DATA';reason=r.error??'DECISION_MISSING';}
 else if(r.status==='CONFIRMED'){decision=active?'CONFIRMED':'EXPIRED_CONFIRMATION';reason=r.gate;}
 else{decision='NO_SIGNAL';reason=r.gate??'GATE_NOT_RECORDED';}
 const entryCard=good?entryCardFromDecision(r,{now,archived}):null;
 return {...(entryCard?{entryCard,ntfyPreview:entryPreview(entryCard)}:{}),symbol:r.symbol,outcomeRecorded:r.outcomeRecorded===true||good,collectorVersion:r.collectorVersion??null,phase:r.phase??null,errorDetail:r.errorDetail??null,diagnostic:good?r.diagnostic??null:null,expectedClose:slot,lastVerifiedClose:good?r.candleCloseTime:lastVerifiedClose,decision,reason,direction:good&&r.status==='CONFIRMED'?r.direction:null,observationDirection:good&&r.status==='OBSERVATION'?r.direction:null,price:good?r.price:null,id:good?r.id:null,journalVerified:good,delivery:r.delivery??null,ntfyId:r.ntfyId??null,receiptMatch:r.receiptMatch??null,ownerPhoneConfirmed:r.ownerPhoneConfirmed===true};
}
export async function pcStatus({slot=null,now=Date.now(),reader=get,env=process.env}={}){
 const w=restartWindow(env),started=!!w&&now>=w.from,end=started?w.until:END;
 const current=Math.min(end-F,Math.floor(now/F)*F),t=slot===null?current:slot;
 if(!validSlot(t,started?w:null)||t>current)throw Error('INVALID_SLOT');
 const a=await archiveSlot(t,reader,w),prior=new Map();
 let need=new Set(a.rows.filter(r=>!r.journalVerified).map(r=>r.symbol));
 for(let j=1;j<=6&&need.size&&t-j*F>=START;j++){
  if(!validSlot(t-j*F,w))break;
  const old=await archiveSlot(t-j*F,reader,w);
  for(const r of old.rows)if(r.journalVerified&&need.has(r.symbol)){prior.set(r.symbol,r.candleCloseTime);need.delete(r.symbol);}
 }
 const archived=slot!==null||now>=end||t!==current,pending=!archived&&now-t<90000;
 return {scope:'BINGX_301_PC_STATUS',observedAt:now,slot:t,pilotEndExclusive:Number.isFinite(end)?end:null,continuous:started&&end===Infinity,archived,pending,verified:a.verified,recorded:a.rows.filter(r=>r.outcomeRecorded===true).length,expected:17,manifestCount:a.manifestCount,rows:a.rows.map(r=>displayRow(r,{lastVerifiedClose:prior.get(r.symbol)??null,now,slot:t,archived,pending})),reasonScope:'Original stored phone gate; new collector includes exact advisor reason and radar stage where recorded. Archived errors remain errors.',lastVerifiedSearchSlots:6,ordersSent:0};
}
const priceMatch=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=Math.max(1e-10,Math.abs(b)*1e-7);
export function paperPair(seed,one,five,end){
 const t=seed.candleCloseTime,d=seed.direction==='LONG'?1:-1,mm=new Map(one.map(b=>[b.t,b])),bm=new Map(five.map(b=>[b.t,b]));
 const prev=Array.from({length:12},(_,i)=>bm.get(t-(13-i)*F)),last=bm.get(t-F);
 if(!prev.every(Boolean)||!last||!seed.candle||!['open','high','low','close'].every((k,i)=>priceMatch(last[['o','h','l','c'][i]],seed.candle[k])))throw Error('ORIGINAL_BREAKOUT_CONTEXT_MISSING_OR_CHANGED');
 const level=d===1?Math.max(...prev.map(b=>b.h)):Math.min(...prev.map(b=>b.l));
 if(d*(last.c-level)<=0)throw Error('ARCHIVED_CONFIRMATION_NOT_MATCHED_TO_12_BAR_BREAKOUT');
 if(!priceMatch(mm.get(t-M)?.c,last.c))throw Error('TIMEFRAME_MISMATCH');
 if(!Number.isFinite(seed.observedAt)||seed.observedAt<t||seed.observedAt>=t+3*M)throw Error('ORIGINAL_OBSERVATION_TIME_INVALID');
 const measure=entry=>{
  if(entry+HOLD>end)return {state:'PENDING_OUTCOME',entry};
  const p=Array.from({length:15},(_,j)=>mm.get(entry+j*M));
  if(!p.every(Boolean))return {state:'MISSING_OUTCOME',entry};
  const e=p[0].o,prior=mm.get(entry-15*M),gross=10000*d*(p.at(-1).c/e-1);
  return {state:'COMPLETE',entry,entryPrice:e,exit:entry+HOLD,exitPrice:p.at(-1).c,netBps:gross-20,late:prior?10000*d*(e/prior.o-1)>=50:null};
 };
 // No model fill before original server decision: next full minute boundary.
 // Retest gets the same one-minute-after-close convention. No actual execution claim.
 const immediate=measure(Math.floor(seed.observedAt/M)*M+M);
 const r=retestEntry({t,d,level},bm,end);
 const retest=r.state==='ENTRY'?{...measure(r.at+M),confirmedAt:r.at}:r;
 const paired=immediate.state==='COMPLETE'&&retest.state==='COMPLETE',resolved=immediate.state==='COMPLETE'&&(paired||retest.state.startsWith('CANCEL'));
 const improvement=paired?10000*d*(immediate.entryPrice-retest.entryPrice)/immediate.entryPrice:null;
 return {id:seed.id,symbol:seed.symbol,direction:seed.direction,candleCloseTime:t,observedAt:seed.observedAt,level,immediate,retest,paired,resolved,entryImprovementBps:improvement,netDifferenceBps:paired?retest.netBps-immediate.netBps:null,delayMinutes:paired?(retest.entry-immediate.entry)/M:null,missedPositive:resolved&&!paired&&immediate.netBps>0,costBps:20,holdMinutes:15,source:'ACTUAL_SERVER_CONFIRMED_PAPER_ONLY',method:'12-bar original breakout; next full minute after original observation / retest close +1m; 15m after each entry',ordersSent:0,marketPush:false};
}
async function calculate(d,{fetchPublic,normalizeCandles}){
 const t=d.candleCloseTime,end=t+30*M,s=d.symbol.replace(/USDT$/,'-USDT');
 const one=normalizeCandles(await fetchPublic('v3/quote/klines',{symbol:s,interval:'1m',limit:90,endTime:end}),'1m',end).bars;
 const five=normalizeCandles(await fetchPublic('v3/quote/klines',{symbol:s,interval:'5m',limit:60,endTime:end}),'5m',end).bars;
 if(one.at(-1)?.t+M!==end||five.at(-1)?.t+F!==end)throw Error('FROZEN_END_MISMATCH');
 return paperPair(d,one,five,end);
}
export async function retestCycle({slot,fetchPublic,normalizeCandles,reader=get,writer=put,now=Date.now()}){
 if(!validSlot(slot)||slot+30*M>now||now>=END||slot+30*M>END)throw Error('OUTSIDE_MATURE_PILOT_WINDOW');
 const a=await archiveSlot(slot,reader),rows=[];
 for(const d of a.signals){
  const path=Q+d.id+'.json',old=await read(path,reader);
  if(old.state==='OK'&&old.v?.id===d.id&&old.v.resolved===true){rows.push({...old.v,journalVerified:true,reused:true});continue;}
  try{
   const p=await calculate(d,{fetchPublic,normalizeCandles});if(!p.resolved){rows.push({...p,journalVerified:false});continue;}
   const value={...p,recordedAt:Date.now()};
   try{await writer(path,JSON.stringify(value),opts);}catch{const saved=await read(path,reader);if(saved.state==='OK'&&saved.v?.id===d.id&&saved.v.resolved===true){rows.push({...saved.v,journalVerified:true,reused:true});continue;}throw Error('WRITE_FAILED');}
   const saved=await read(path,reader);if(JSON.stringify(saved.v)!==JSON.stringify(value))throw Error('READBACK_MISMATCH');
   rows.push({...saved.v,journalVerified:true});
  }catch(e){rows.push({id:d.id,symbol:d.symbol,candleCloseTime:slot,state:'UNAVAILABLE',error:safe(e),journalVerified:false});}
 }
 return {scope:'ACTUAL_CONFIRMED_RETEST_CYCLE',slot,verified:a.verified,confirmed:a.signals.length,rows,ordersSent:0,marketPush:false};
}
export async function retestJournal({start,count=1,now=Date.now(),reader=get}){
 if(!validSlot(start)||!Number.isInteger(count)||count<1||count>12||start>now)throw Error('INVALID_WINDOW');
 const rows=[],slots=[];
 for(let t=start;t<Math.min(start+count*F,END,Math.floor(now/F)*F+1);t+=F){
  const a=await archiveSlot(t,reader);slots.push({slot:t,verified:a.verified,confirmed:a.signals.length});
  for(const d of a.signals){const p=await read(Q+d.id+'.json',reader);
   if(p.state==='OK'&&p.v?.id===d.id&&p.v.resolved===true)rows.push({...p.v,journalVerified:true});
   else rows.push({id:d.id,symbol:d.symbol,direction:d.direction,candleCloseTime:t,state:t+30*M>Math.min(now,END)?'PENDING_OUTCOME':'NOT_MEASURED',readState:p.state,journalVerified:false});
  }
 }
 const resolved=rows.filter(r=>r.resolved&&r.journalVerified),both=resolved.filter(r=>r.paired),sum=(a,fn)=>a.reduce((n,r)=>n+fn(r),0),avg=(a,fn)=>a.length?sum(a,fn)/a.length:null;
 return {scope:'ACTUAL_CONFIRMED_RETEST_JOURNAL',start,count:slots.length,slots,rows,summary:{confirmed:rows.length,resolved:resolved.length,both:both.length,cancelled:resolved.length-both.length,pending:rows.filter(r=>r.state==='PENDING_OUTCOME').length,notMeasured:rows.filter(r=>r.state==='NOT_MEASURED').length,immediateMeanPerScenarioBps:avg(resolved,r=>r.immediate.netBps),retestMeanPerScenarioBps:avg(resolved,r=>r.retest.netBps??0),bothImmediateMeanBps:avg(both,r=>r.immediate.netBps),bothRetestMeanBps:avg(both,r=>r.retest.netBps),betterEntry:both.filter(r=>r.entryImprovementBps>0).length,worseEntry:both.filter(r=>r.entryImprovementBps<0).length,sameEntry:both.filter(r=>r.entryImprovementBps===0).length,missedPositive:resolved.filter(r=>r.missedPositive).length},ordersSent:0,marketPush:false};
}
