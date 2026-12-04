// Prospective independent market-entry study, same private paper ledger.
// A new signal path is automatically admitted only on two separated cohorts
// of ACTUAL quote-anchored forward observations; never historical replay.
import {createHash} from 'node:crypto';
import {MARKET_MIN as MIN,ENTRY_VARIANTS,marketClass,planMarketEntry,evaluateMarketOutcome,marketOutcomeSummary} from './mega-market-entry.mjs';
import {parseConfirmedNotification} from './signal-quality.mjs';
import {notificationFamily} from './quiet-phone-policy.mjs';
const DAY=86400000,groups=['CRYPTO','METALS','FX','EQUITY'],sides=['LONG','SHORT'];
export const MARKET_STUDY_POLICY=Object.freeze({version:'market-entry-forward-v1',
 historyDays:21,trainingDays:7,forwardDays:7,minEach:30,minDaysEach:3,minSymbolsEach:2,
 minCoverage:.8,minMeanNetBps:10,positiveDaysFraction:2/3,
 automaticQualification:true,automaticWithdrawal:true,ordersSent:0,realOrders:false});
const key=r=>r.group+'_'+r.direction;
const idFor=s=>createHash('sha256').update('market-entry-v1|'+s.symbol+'|'+s.direction+'|'+s.at+'|'+(s.variant??'STRUCTURE')).digest('hex').slice(0,32);
export function marketEntryStateValid(s){return s&&s.version===MARKET_STUDY_POLICY.version&&Array.isArray(s.pending)&&s.pending.length<=100&&Array.isArray(s.history)&&s.history.length<=2400;}
const empty=()=>({version:MARKET_STUDY_POLICY.version,pending:[],history:[]});
function cohort(rows){
 const observed=rows.filter(r=>Number.isFinite(r.netBps)),d=new Map();
 for(const r of observed){const day=Math.floor(r.entryAt/DAY);const a=d.get(day)??[];a.push(r.netBps);d.set(day,a);}
 const means=[...d.values()].map(a=>a.reduce((s,v)=>s+v,0)/a.length);
 const summary=marketOutcomeSummary(rows);
 const ready=observed.length>=30&&d.size>=3&&new Set(observed.map(r=>r.symbol)).size>=2&&
 observed.length>=.8*rows.length&&summary.meanNetBps>10&&means.filter(v=>v>10).length>=means.length*2/3;
 return {...summary,days:d.size,symbols:new Set(observed.map(r=>r.symbol)).size,
  positiveStressDays:means.filter(v=>v>10).length,passes:ready};
}
export function qualifyMarketEntries(history,now){
 const end=now-20*MIN,split=end-7*DAY,start=split-7*DAY;
 return Object.fromEntries(groups.flatMap(g=>sides.map(d=>{
  const k=g+'_'+d,rows=history.filter(r=>key(r)===k&&r.entryAt>=start&&r.entryAt<end);
  const variants=Object.fromEntries(ENTRY_VARIANTS.map(v=>{
   const arm=rows.filter(r=>(r.variant??'STRUCTURE')===v);
   return [v,{training:cohort(arm.filter(r=>r.entryAt<split)),forward:cohort(arm.filter(r=>r.entryAt>=split))}];
  }));
  // Choose only on training, not on the forward outcome; no cherry-picking
  // a different winner from the second chronological cohort.
  const winner=ENTRY_VARIANTS.filter(v=>variants[v].training.passes)
   .sort((a,b)=>variants[b].training.meanNetBps-variants[a].training.meanNetBps||a.localeCompare(b))[0]??null;
  const selected=winner?variants[winner]:variants.STRUCTURE;
  return [k,{...selected,variants,selectedVariant:winner,qualified:Boolean(winner&&selected.forward.passes)}];
 })));
}
export function summarizeMarketStudy(raw,now=Date.now()){
 const s=marketEntryStateValid(raw)?raw:empty();
 return {policy:MARKET_STUDY_POLICY,pending:s.pending.length,completed:s.history.length,slots:qualifyMarketEntries(s.history,now)};
}
export function stepMarketStudy(raw,setups,quotes,barsBySymbol,now=Date.now()){
 if(raw!=null&&!marketEntryStateValid(raw))throw Error('MARKET_STUDY_INVALID_STATE');
 const s=raw?structuredClone(raw):empty(),pending=[],notices=[];
 for(const p of s.pending){
  if(now<p.first+15*MIN+1000){pending.push(p);continue;}
  const bars=(barsBySymbol instanceof Map?barsBySymbol.get(p.symbol):null)??[];
  const result=evaluateMarketOutcome(p,bars.filter(b=>b.time>=p.first&&b.closeTime<=p.first+15*MIN),p.first);
  if(result.status==='MISSING'&&now<p.first+18*MIN){pending.push(p);continue;}
  s.history.push({...p,...result});
 }
 s.pending=pending;
 s.history=s.history.filter(r=>r.entryAt>=now-21*DAY&&r.entryAt<=now).slice(-2400);
 const qualification=qualifyMarketEntries(s.history,now);
 const seen=[...s.history,...s.pending];
 for(const setup of (Array.isArray(setups)?setups:[]).slice(0,4)){
  if(s.pending.length>100-ENTRY_VARIANTS.length)break;
  if(seen.some(r=>notificationFamily(r.symbol)===notificationFamily(setup.symbol)&&now-r.entryAt<30*MIN))continue;
  const arms=ENTRY_VARIANTS.map(v=>planMarketEntry(setup,quotes?.[setup.symbol],now,v)).filter(p=>p.ok);
  for(const plan of arms){
   const record={...plan,id:idFor(plan),first:Math.ceil((now+1)/MIN)*MIN};
   s.pending.push(record);seen.push(record);
   const qualified=qualification[key(record)];
   if(qualified?.qualified&&qualified.selectedVariant===record.variant)notices.push(record);
  }
 }
 return {state:s,notices,summary:summarizeMarketStudy(s,now)};
}
// New model has its own title, so it is never counted as a legacy RADAR alert.
export function parseMarketEntryTitle(title){
 const m=typeof title==='string'?title.match(/^🧠 MEGA BRAIN · ВХОДИ · ([A-Z0-9]{2,24}) (🟢 LONG|🔴 SHORT) · МОДЕЛЬ 1М$/u):null;
 return m?{symbol:m[1],direction:m[2].endsWith('LONG')?'LONG':'SHORT'}:null;
}
const decimal=n=>n.toFixed(12).replace(/0+$/,'').replace(/\.$/,'');
const berlin=t=>new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(t);
export async function publishQualifiedMarketEntries(plans,{primaryRows,env=process.env,publish,now=Date.now()}={}){
 const report={sent:0,failed:0,suppressed:0,ordersSent:0};
 if(env.VERCEL_ENV!=='production'||typeof publish!=='function'||!/^[A-Za-z0-9_-]{16,64}$/.test(env.NTFY_TOPIC??'')||!Array.isArray(primaryRows))return report;
 const prior=primaryRows.flatMap(row=>{
  const r=parseConfirmedNotification(row),m=parseMarketEntryTitle(row.title);
  if(r&&r.decisionAtAlert==='CHECK')return [r];
  if(m&&Number.isSafeInteger(row.time))return [{...m,sentAt:row.time*1000}];
  return [];
 });
 for(const p of plans.slice(0,2)){
  const current=Math.max(now,Date.now());
  if(!p?.ok||!marketClass(p.symbol)||current>=p.expiresAt-12000||current-p.quoteTime>30000||
   prior.some(r=>notificationFamily(r.symbol)===notificationFamily(p.symbol)&&r.sentAt<=current&&current-r.sentAt<15*MIN)){
   report.suppressed++;continue;
  }
  const side=p.direction==='LONG'?'🟢 LONG':'🔴 SHORT';
  try{
   await publish(env.NTFY_TOPIC,{title:'🧠 MEGA BRAIN · ВХОДИ · '+p.symbol+' '+side+' · МОДЕЛЬ 1М',
    message:['Источник: '+p.group+' / '+p.method+' / '+p.variant,'WEEX · экспериментальная модель, прошедшая внутренний forward-тест',
     '📍 Вход: '+decimal(p.entry)+' USDT','SL '+decimal(p.stop)+' · TP '+decimal(p.take),
     'Чистый R/R (модель): '+p.netRR.toFixed(2)+':1','⏰ До '+berlin(p.expiresAt)+' · сверь цену в WEEX'].join('\n'),
    priority:5,sequenceId:p.id,click:'https://weex-radar.vercel.app/tradingview.html?symbol='+encodeURIComponent(p.symbol)+'&interval=1'});
   report.sent++;prior.push({symbol:p.symbol,sentAt:current});
  }catch{report.failed++;}
 }
 return report;
}
