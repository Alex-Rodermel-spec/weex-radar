// Frozen Fibonacci zones by timeframe. A touch is observed only after arming.
import {contiguousTail} from '../memory-universe.mjs';
import {freezeScenario,scenarioAggregate} from './video-scenario-study.mjs';
const M=60000;
export function fibContexts(fifteen,at,fourHour){
 return Object.fromEntries([30,60,240].map(n=>[n,n===240?fourHour??null:freezeScenario(contiguousTail(scenarioAggregate(fifteen??[],15,n,at),n*M),at,n)]));
}
export function stepFibZones(prior,contexts,row){
 const at=row.live?.time,b=row.closedBars?.at(-1);
 return Object.fromEntries([30,60,240].map(n=>{
  const c=contexts?.[n],old=prior?.[n];
  if(!c||!b||b.t!==at-M||!Number.isSafeInteger(c.confirmedAt)||c.confirmedAt>at||!c.fib?.every(Number.isFinite))return [n,{state:'UNAVAILABLE'}];
  const id=[c.d,c.origin,c.extreme].join(':'),[lo,hi]=c.fib;
  if(old?.id!==id||old.state==='UNAVAILABLE')return [n,{id,d:c.d,origin:c.origin,extreme:c.extreme,bounds:[lo,hi],armedAt:at,slot:at,approached:c.d===1?b.c>hi:b.c<lo,touchAt:null,state:'WAIT_PULLBACK'}];
  const s={...old,slot:at};
  if(old.state==='INVALIDATED'||old.slot!==at-M||c.d*( (c.d===1?b.l:b.h)-c.origin)<=0)return [n,{...s,state:'INVALIDATED'}];
  if(!s.touchAt&&s.approached&&b.l<=hi&&b.h>=lo)s.touchAt=at;
  if(!s.touchAt&&(c.d===1?b.c>hi:b.c<lo))s.approached=true;
  s.state=s.touchAt?(at-s.touchAt<=180*M?'TOUCHED':'EXPIRED'):'WAIT_PULLBACK';
  return [n,s];
 }));
}
export function chartFib(rows,minutes){
 const at=rows.at(-1)?.time+minutes*M;
 if(!Number.isSafeInteger(at))return null;
 const s=freezeScenario(rows.map(b=>({t:b.time,o:b.open,h:b.high,l:b.low,c:b.close,v:Number.isFinite(b.volume)&&b.volume>=0?b.volume:0,b:Number.isFinite(b.takerBuyVolume)&&b.takerBuyVolume>=0&&b.takerBuyVolume<=b.volume?b.takerBuyVolume:0})),at,minutes);
 if(!s)return null;
 return {minutes,d:s.d,confirmedAt:s.confirmedAt,origin:s.origin,extreme:s.extreme,levels:Object.fromEntries([0,.236,.382,.5,.618,.786,1].map(n=>[n,s.extreme-n*(s.extreme-s.origin)])),zone:s.fib,notTrade:true};
}
export function fibAgreement(zones,d,at){
 return Object.fromEntries([30,60,240].map(n=>{const z=zones?.[n];return [n,!z||z.state==='UNAVAILABLE'||z.slot!==at?'UNKNOWN':z.state==='TOUCHED'&&z.d===d?'TOUCH_ALIGNED':z.d!==d?'CONFLICT':z.state]}));
}
