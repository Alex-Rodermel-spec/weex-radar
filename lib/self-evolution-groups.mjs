// Separate research ledgers, shared market-memory input, no order/notification output.
import {MEMORY_GROUPS} from '../memory-universe.mjs';
import {stepSelfEvolution,selfEvolutionSummary} from './self-evolution.mjs';
const M=60000, POLICY='weex-self-evolution-groups-v1';
// Same model preferences as sessionForMarket, with reusable formatters for
// calendar construction; these are not verified exchange holiday hours.
const formats=Object.fromEntries(['America/New_York','Europe/London'].map(tz=>[tz,new Intl.DateTimeFormat('en-US',{timeZone:tz,weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})]));
function local(at,tz){const p=Object.fromEntries(formats[tz].formatToParts(at).map(x=>[x.type,x.value]));return {weekday:!['Sat','Sun'].includes(p.weekday),minute:Number(p.hour)*60+Number(p.minute)};}
function modelSession(group,at){const n=local(at,'America/New_York');if(group==='EQUITY')return n.weekday&&n.minute>=575&&n.minute<945;const l=local(at,'Europe/London');return l.weekday&&l.minute>=480&&l.minute<990||n.weekday&&n.minute>=480&&n.minute<720;}
export function researchSession(group,symbol,slot){
 // XAUT is treated as tokenized gold; XAU/XAG use a conservative weekday
 // liquid-session model, not an assertion about actual exchange hours.
 if(group==='CRYPTO'||symbol==='XAUTUSDT')return true;
 const model=group==='METALS'?'FX':group;
 return modelSession(model,slot-13*M)&&modelSession(model,slot)&&modelSession(model,slot+17*M);
}
export function stepGroupedEvolution(prior,rows,slot,now){
 const groups={};
 for(const [group,symbols] of Object.entries(MEMORY_GROUPS)){
  const old=prior?.policy===POLICY?prior.groups?.[group]:group==='CRYPTO'&&prior?.policy==='weex-self-evolution-v1'?prior:null;
  // Memoize the identical session lookup across symbols in a calendar slot.
  const cache=new Map();
  const eligible=(symbol,at)=>{
   if(symbol==='XAUTUSDT')return true;
   if(!cache.has(at))cache.set(at,researchSession(group,symbol,at));
   return cache.get(at);
  };
  groups[group]=stepSelfEvolution(old,rows,slot,now,symbols,group==='CRYPTO'?null:eligible);
 }
 return {policy:POLICY,slot,groups,notTrade:true,changesLiveSignals:false};
}
export function groupedEvolutionSummary(s){
 if(!s)return null;
 return {policy:POLICY,slot:s.slot,universe:Object.values(MEMORY_GROUPS).flat().length,groups:Object.fromEntries(Object.entries(s.groups).map(([g,v])=>[g,{configured:MEMORY_GROUPS[g].length,...selfEvolutionSummary(v)}])),sessionPolicy:'MODEL_SESSION_NOT_EXCHANGE_STATUS',notTrade:true,changesLiveSignals:false,ordersSent:0};
}
