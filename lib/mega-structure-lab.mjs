// MEGA structure research, no orders, no notifications, no automatic promotion.
// All swing coordinates come from already closed, contiguous candles.
import {freezeScenario,scenarioPivots} from './video-scenario-study.mjs';
const M=60000;
const positive=x=>Number.isFinite(x)&&x>0;
export const ratios=Object.freeze([.382,.5,.618,.65,.786]);
export function closedSwing(bars,tf,at){
 const s=freezeScenario(bars,at,tf);
 if(!s||s.confirmedAt>at||!positive(s.origin)||!positive(s.extreme))return null;
 const span=s.d*(s.extreme-s.origin);
 if(!positive(span))return null;
 return {...s,span,levels:ratios.map(r=>({ratio:r,price:s.extreme-s.d*r*span})),targets:[1.272,1.618].map(r=>({ratio:r,price:s.origin+s.d*r*span}))};
}
export function cluster(local,oneHour,fourHour,d,tolerance){
 if(!positive(tolerance)||!local||local.d!==d)return {state:'NO_LOCAL_STRUCTURE'};
 const zone=local.extreme-d*.618*local.span;
 if(!oneHour&&!fourHour)return {state:'HIGHER_STRUCTURE_UNAVAILABLE',zone,match1:false,match4:false};
 const nearest=s=>s.levels.reduce((a,b)=>Math.abs(a.price-zone)<=Math.abs(b.price-zone)?a:b);
 const n1=oneHour?nearest(oneHour):null,n4=fourHour?nearest(fourHour):null;
 const match1=!!n1&&Math.abs(n1.price-zone)<=tolerance,match4=!!n4&&Math.abs(n4.price-zone)<=tolerance;
 return {state:'READY',zone,match1,match4,dual:match1&&match4,orientation:!oneHour||!fourHour?'PARTIAL':oneHour.d===d&&fourHour.d===d?'ALIGNED':oneHour.d===-d&&fourHour.d===-d?'OPPOSITE':'MIXED',near1:n1,near4:n4,tolerance};
}
// Touch a frozen level AFTER anchor. At touch use only structure already known at that minute.
// Confirm break of opposite 5m structure; optionally a subsequent 1m continuation close.
export function pullbackEvents({one,five,at,d,zone,origin,tolerance,tail5,wait=30}){
 if(![1,-1].includes(d)||!positive(zone)||!positive(origin)||!positive(tolerance))return {state:'INVALID'};
 const start=at+M,deadline=at+wait*M;
 const initial=one.get(start);
 if(!initial)return {state:'MISSING_PATH'};
 if(d*(initial.o-zone)<=0)return {state:'LEVEL_PASSED'};
 let touchAt=null,level=null,knownAt=null,pivotAt=null,breakAt=null,oneAt=null;
 for(let u=start;u<deadline;u+=M){
  const b=one.get(u);if(!b)return {state:'MISSING_PATH'};
  if(b.l<=origin&&d===1||b.h>=origin&&d===-1){
   if(breakAt!==null)break;
   return {state:'ORIGIN_BROKEN',touchAt};
  }
  const close=u+M;
  if(touchAt===null&&b.l<=zone+tolerance&&b.h>=zone-tolerance){
   touchAt=close;
   const prior=tail5(close),old=freezeScenario(prior,close,5);
   if(!old||old.d!==-d)return {state:'NO_OPPOSITE_AT_TOUCH',touchAt};
   const p=scenarioPivots(prior,5,close,2).filter(p=>p.kind===(d===1?'H':'L')).at(-1);
   if(!p||p.confirmedAt>close)return {state:'NO_CAUSAL_PIVOT',touchAt};
   level=p.price;knownAt=p.confirmedAt;pivotAt=p.t;
   continue;
  }
  if(touchAt!==null&&breakAt===null&&close%(5*M)===0&&close>touchAt){
   const q=five.get(close-5*M),prev=five.get(close-10*M);
   if(!q||!prev)return {state:'MISSING_PATH'};
   if(d*(prev.c-level)<=0&&d*(q.c-level)>0)breakAt=close;
  }else if(breakAt!==null&&close>breakAt&&d*(b.c-level)>0&&d*(b.c-b.o)>0){
   oneAt=close;break;
  }
 }
 if(breakAt!==null&&!(knownAt<=touchAt&&touchAt<breakAt&&(oneAt===null||breakAt<oneAt)))throw Error('LOOKAHEAD');
 return {state:touchAt===null?'NO_TOUCH':breakAt===null?'NO_CHOCH':'CONFIRMED',touchAt,level,pivotAt,knownAt,breakAt,oneAt};
}
