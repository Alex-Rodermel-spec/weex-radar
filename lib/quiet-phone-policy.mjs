// Notification-only grouping. Never changes the scanner or trade permissions.
const GOLD=new Set(['XAUUSDT','XAUTUSDT']);
export const notificationFamily=s=>GOLD.has(s)?'GOLD':s;
export function isRelatedDuplicate(candidate,history,kind,now){
 if(!GOLD.has(candidate?.symbol)||!['LONG','SHORT'].includes(candidate.direction))return false;
 const limit=kind==='early'?10*60000:5*60000;
 return history.some(r=>r.kind===kind&&GOLD.has(r.symbol)&&r.symbol!==candidate.symbol&&
  r.direction===candidate.direction&&Number.isFinite(r.sentAt)&&r.sentAt<=now&&now-r.sentAt<limit);
}
export function meaningfulOutcome(outcome){
 return [5,10,15].some(h=>Number.isFinite(outcome?.[h])&&Math.abs(outcome[h])>=0.5);
}
export function followerPhoneAmplitude(c){
 return Number.isFinite(c?.recent15mRangeBps)&&c.recent15mRangeBps>=50&&c.recent15mRangeBps<=10000;
}
