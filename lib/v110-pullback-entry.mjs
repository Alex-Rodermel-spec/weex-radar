// Fixed, research-only delayed-entry comparison. No future-derived entry selection.
// Observe full post-notice minutes; use the existing journal and candle fetches.
const MIN=60000,DAY=86400000;
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const round=x=>Math.round(x*100)/100;
const move=(a,b,s)=>round(s*(b/a-1)*10000);
export const POLICY=Object.freeze({version:'v110-pullback-entry-v1',entryMinutes:[0,5,9,10,15],
 holdMinutes:15,deadlineMinute:30,roundTripProxyBps:22,pullbackMinBps:10,
 recoveryMinBps:5,recoveryConsecutiveCloses:2,searchLastMinute:15,shadowOnly:true,
 extraMarketRequests:0,ordersSent:0,liveChanges:0});
export function capturePullbackStudy(alert,candles,now){
 if(alert?.watchType!=='PRE_BREAK'||!finite(alert.entry)||alert.entry<=0||
 !Number.isSafeInteger(alert.sentAt)||!['LONG','SHORT'].includes(alert.direction)||
 !Array.isArray(candles))return null;
 const start=Math.ceil((alert.sentAt+1)/MIN)*MIN;
 if(start+30*MIN>now-1000)return null;
 const map=new Map(candles.map(b=>[b.time,b]));
 const path=[alert.entry];
 for(let i=0;i<30;i++){
  const b=map.get(start+i*MIN);
  if(!b||!finite(b.close)||b.close<=0||b.closeTime!==start+(i+1)*MIN)return null;
  path.push(b.close);
 }
 const s=alert.direction==='LONG'?1:-1;
 // Rule is fixed before scoring; only past closes can trigger it.
 // Use the actually printed invalidation boundary when available.
 const invalid=finite(alert.invalidationPrice)&&alert.invalidationPrice>0?alert.invalidationPrice:null;
 let trough=0,streak=0,trigger=null,invalidated=false;
 for(let i=1;i<=15;i++){
  const m=move(path[0],path[i],s),prev=move(path[0],path[i-1],s);
  if(invalid!==null&&(s===1?path[i]<invalid:path[i]>invalid)){invalidated=true;break;}
  if(m<trough){trough=m;streak=0;}
  else streak=m>prev?streak+1:0;
  if(invalid!==null&&i>=5&&trough<=-10&&m-trough>=5&&streak>=2&&m<=10){trigger=i;break;}
 }
 const result=i=>{
  const a=path[i],future=path.slice(i+1,i+16).map(p=>move(a,p,s));
  const strong=future.findIndex(x=>x>=50),adverse=future.findIndex(x=>x<=-50);
  return {minute:i,held15:future.at(-1),deadline30:move(a,path[30],s),
   best15:Math.max(0,...future),worst15:Math.min(0,...future),
   firstStrong:strong<0?null:strong+1,firstAdverse:adverse<0?null:adverse+1};
 };
 return {version:1,fixed:POLICY.entryMinutes.map(result),conditional:trigger===null?null:result(trigger),
  condition:trigger!==null?'TRIGGERED':invalidated?'INVALIDATED':invalid===null?'BOUNDARY_UNKNOWN':'NO_CONFIRMATION'};
}
export function normalizePullbackStudy(x){
 if(x?.version!==1||!Array.isArray(x.fixed)||x.fixed.length!==5)return null;
 const normalize=(r,i)=>r&&r.minute===i&&['held15','deadline30','best15','worst15'].every(k=>finite(r[k])&&Math.abs(r[k])<=1000000)&&r.best15>=0&&r.worst15<=0&&['firstStrong','firstAdverse'].every(k=>r[k]===null||Number.isInteger(r[k])&&r[k]>=1&&r[k]<=15)?{minute:i,held15:r.held15,deadline30:r.deadline30,best15:r.best15,worst15:r.worst15,firstStrong:r.firstStrong,firstAdverse:r.firstAdverse}:null;
 const fixed=x.fixed.map((r,i)=>normalize(r,POLICY.entryMinutes[i]));
 if(fixed.some(r=>!r)||!['TRIGGERED','INVALIDATED','BOUNDARY_UNKNOWN','NO_CONFIRMATION'].includes(x.condition))return null;
 const conditional=x.condition==='TRIGGERED'&&Number.isInteger(x.conditional?.minute)&&x.conditional.minute>=5&&x.conditional.minute<=15?normalize(x.conditional,x.conditional.minute):null;
 if(x.condition==='TRIGGERED'&&!conditional||x.condition!=='TRIGGERED'&&x.conditional!==null)return null;
 return {version:1,fixed,conditional,condition:x.condition};
}
function stats(rows){
 const n=rows.length,mean=k=>n?round(rows.reduce((a,r)=>a+r[k],0)/n):null;
 return {n,strongCloseWithin15:rows.filter(r=>r.best15>=50).length,veryStrongCloseWithin15:rows.filter(r=>r.best15>=100).length,
 adverseFirst:rows.filter(r=>r.firstAdverse!==null&&(r.firstStrong===null||r.firstAdverse<r.firstStrong)).length,
 meanHeld15Bps:mean('held15'),meanAfter22bps:n?round(mean('held15')-22):null,meanDeadline30Bps:mean('deadline30')};
}
// Legacy forecast checkpoint-only comparison uses the same complete cohort.
function forecastBaseline(rows){
 const eligible=rows.filter(r=>['LONG','SHORT'].includes(r.direction)&&[5,10,15,20,30].every(h=>r.windows?.[h]?.status==='OBSERVED'&&finite(r.windows[h].moveBps)));
 const unique=[],last=new Map();
 for(const r of [...eligible].sort((a,b)=>a.sentAt-b.sentAt)){
  if(r.sentAt-(last.get(r.symbol)??-Infinity)<30*MIN)continue;
  last.set(r.symbol,r.sentAt);unique.push(r);
 }
 const report=rs=>({n:rs.length,byEntry:Object.fromEntries([0,5,10,15].map(i=>{
  const values=rs.map(r=>{
   const a=i?r.windows[i].moveBps:0,b=r.windows[30].moveBps,s=r.direction==='LONG'?1:-1;
   const denom=1+s*a/10000;
   return denom>0?(b-a)/denom:null;
  }).filter(finite);
  const mean=values.length?round(values.reduce((a,b)=>a+b,0)/values.length):null;
  return [i,{n:values.length,strongAt30:values.filter(x=>x>=50).length,meanBps:mean,meanAfter22bps:mean===null?null:round(mean-22)}];
 }))});
 return {all:report(unique),LONG:report(unique.filter(r=>r.direction==='LONG')),SHORT:report(unique.filter(r=>r.direction==='SHORT')),
  note:'Checkpoint reference to common 30-minute deadline only; unequal holding periods. Not actual fills or confirmation. No 9m checkpoint in legacy archive.'};
}
export function summarizePullbackEntry(earlyRows,forecastRows,now){
 const rows=earlyRows.filter(r=>r.watchType==='PRE_BREAK'&&r.sentAt<=now-32*MIN);
 const withStudy=rows.map(r=>({...r,study:normalizePullbackStudy(r.pullbackStudy)})).filter(r=>r.study);
 const report=rs=>{
  const triggered=rs.filter(r=>r.study.conditional);
  return {n:rs.length,days:new Set(rs.map(r=>Math.floor(r.sentAt/DAY))).size,
   fixed:Object.fromEntries(POLICY.entryMinutes.map((m,i)=>[m,stats(rs.map(r=>r.study.fixed[i]))])),
   conditional:stats(triggered.map(r=>r.study.conditional)),
   sameCasesImmediate:stats(triggered.map(r=>r.study.fixed[0])),
   noConfirmation:rs.filter(r=>r.study.condition==='NO_CONFIRMATION').length,
   invalidated:rs.filter(r=>r.study.condition==='INVALIDATED').length,
   boundaryUnknown:rs.filter(r=>r.study.condition==='BOUNDARY_UNKNOWN').length};
 };
 return {mode:'PULLBACK_ENTRY_RESEARCH',policy:POLICY,archivedPreBreak:rows.length,observed:withStudy.length,
 unknown:rows.length-withStudy.length,all:report(withStudy),
 LONG:report(withStudy.filter(r=>r.direction==='LONG')),SHORT:report(withStudy.filter(r=>r.direction==='SHORT')),
 legacyForecast:forecastBaseline(forecastRows),readyForPromotion:false,
 note:'Fixed rule replay, NOT prospective validation or live entry. Closed prices only; 0 uses printed reference, delays use fully subsequent minute closes. Conditional search respects observed invalidation closes, not intrabar violations. Fixed delays are unconditional hypothetical controls, not valid original scenarios. No volume or quote validation yet. Excludes real spreads, funding and fills.'};
}
