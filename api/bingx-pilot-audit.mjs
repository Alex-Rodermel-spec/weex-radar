// Read-only bounded archive audit. Never starts a scan, sends a push or places an order.
import {get} from '@vercel/blob';
import {createHash} from 'node:crypto';
import {entryCardFromDecision,entryPreview} from '../bingx-entry-card.mjs';
import {MEMORY_SYMBOLS,memoryGroup} from '../memory-universe.mjs';
const F=300000,START=Date.parse('2026-12-08T19:15:00Z'),END=Date.parse('2026-12-09T19:00:00Z'),BASE='bingx/research/cycle/v1/';
const symbols=MEMORY_SYMBOLS.filter(s=>memoryGroup(s)==='CRYPTO'||s==='XAUTUSDT');
const idFor=(s,t)=>createHash('sha256').update('BingX|5m|'+s+'|'+t+'|confirmed').digest('hex').slice(0,24);
async function read(path){try{const x=await get(path,{access:'private'});if(!x?.stream)return {state:'MISSING'};return {state:'OK',value:JSON.parse(await new Response(x.stream).text())};}catch{return {state:'READ_ERROR_OR_MISSING'};}}
function valid(r,s,t){return r?.id===idFor(s,t)&&r.exchange==='BingX'&&r.symbol===s&&r.candleCloseTime===t&&r.scheduledAt===t&&r.source==='SERVER_CRON'&&r.status==='CONFIRMED'&&['LONG','SHORT'].includes(r.direction);}
async function confirmation(s,t){const id=idFor(s,t),prefix=BASE+id+'/';const a=await read(prefix+'decision.json');if(a.state!=='OK')return {symbol:s,id,decisionState:a.state};const d=a.value;if(!valid(d,s,t))return {symbol:s,id,decisionState:'INVALID'};const r=await read(prefix+'market-receipt.json'),p=r.value;const same=p?.id===id&&p.symbol===s&&p.direction===d.direction&&p.candleCloseTime===t;const entryCard=entryCardFromDecision(d,{archived:true});return {...(entryCard?{entryCard,ntfyPreview:entryPreview(entryCard)}:{}),symbol:s,id,direction:d.direction,candleCloseTime:t,observedAt:d.observedAt,decisionState:'CONFIRMED',receiptState:r.state,receiptMatch:same,delivery:same?p.delivery:null,ntfyId:same?p.ntfyId??null:null,ntfyTime:same?p.ntfyTime??null:null,phoneVerified:false};}
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='GET'||process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='research/bingx-market-adapter-20261208')return res.status(403).json({error:'PREVIEW_ONLY'});
 const now=Date.now(),start=Number(req.query?.start),count=Number(req.query?.count??12);
 if(!Number.isSafeInteger(start)||start%F||start<START||start>=END||start>now||!Number.isInteger(count)||count<1||count>12)return res.status(400).json({error:'INVALID_WINDOW',start:START,endExclusive:END,maxSlots:12});
 const slots=[],signals=[];
 for(let t=start;t<Math.min(start+count*F,END,Math.floor(now/F)*F+1);t+=F){
  const shards=await Promise.all(Array.from({length:6},(_,i)=>read(BASE+'scheduled/'+t+'/'+i+'.json')));
  let journaled=0,completeShards=0;const gaps=[],candidates=new Set();
  for(let i=0;i<6;i++){
   const expected=symbols.slice(i*3,i*3+3),x=shards[i],m=x.value;
   if(x.state!=='OK'||m?.scheduledAt!==t||m.shard!==i||m.source!=='SERVER_CRON'||!Array.isArray(m.results)){
    gaps.push({shard:i,state:x.state==='OK'?'INVALID_MANIFEST':x.state});expected.forEach(s=>candidates.add(s));continue;
   }
   let good=0;
   for(const s of expected){const rr=m.results.filter(r=>r.symbol===s),r=rr[0];if(rr.length!==1||r.journalVerified!==true||r.candleCloseTime!==t){gaps.push({shard:i,symbol:s,state:'MISSING_OR_INVALID_DECISION'});candidates.add(s);continue;}good++;journaled++;if(r.status==='CONFIRMED')candidates.add(s);}
   if(good===expected.length)completeShards++;
  }
  const checks=await Promise.all([...candidates].map(s=>confirmation(s,t)));
  for(const a of checks)if(a.decisionState==='CONFIRMED')signals.push(a);
  slots.push({slot:t,journaled,completeShards,gaps,confirmationChecks:checks.filter(a=>a.decisionState!=='CONFIRMED'),confirmed:checks.filter(a=>a.decisionState==='CONFIRMED').length});
 }
 return res.status(200).json({exchange:'BingX',scope:'READ_ONLY_PILOT_AUDIT',start,endExclusive:slots.length?slots.at(-1).slot+F:start,pilotEndExclusive:END,slots,signals,completeSlots:slots.filter(s=>s.journaled===17&&s.completeShards===6).length,observedDecisions:slots.reduce((n,s)=>n+s.journaled,0),confirmed:signals.length,relayAccepted:signals.filter(s=>s.receiptMatch&&s.delivery==='RELAY_ACCEPTED'&&s.ntfyId).length,ordersSentByAudit:0,phoneReceiptRequiresOwnerEvidence:true});
}
