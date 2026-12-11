// Separate research ledgers, shared market-memory input, no order/notification output.
import {MEMORY_GROUPS} from '../memory-universe.mjs';
import {sessionForMarket} from './mega-market-entry.mjs';
import {stepSelfEvolution,selfEvolutionSummary} from './self-evolution.mjs';
const M=60000, POLICY='weex-self-evolution-groups-v1';
export function researchSession(group,symbol,slot){
 // XAUT is treated as tokenized gold; XAU/XAG use a conservative weekday
 // liquid-session model, not an assertion about actual exchange hours.
 if(group==='CRYPTO'||symbol==='XAUTUSDT')return true;
 const model=group==='METALS'?'FX':group;
 return sessionForMarket(model,slot-13*M)&&sessionForMarket(model,slot)&&sessionForMarket(model,slot+17*M);
}
export function stepGroupedEvolution(prior,rows,slot,now){
 const groups={};
 for(const [group,symbols] of Object.entries(MEMORY_GROUPS)){
  const old=prior?.policy===POLICY?prior.groups?.[group]:group==='CRYPTO'&&prior?.policy==='minute-entry-diagnostics-v1'?null:group==='CRYPTO'&&prior?.policy==='weex-self-evolution-v1'?prior:null;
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
