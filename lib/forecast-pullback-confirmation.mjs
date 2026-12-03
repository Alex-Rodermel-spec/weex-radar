// Research only: replay a fixed causal pullback rule after published FORECAST.
// No new requests, notifications, orders, or changes to V4/108.
export const PROTOCOL=Object.freeze({version:'forecast-pullback-confirmation-v1',
 prospectiveFrom:Date.UTC(2026,11,4),maxEntryMinute:15,holdMinutes:15,
 pullbackBps:10,recoveryBps:5,recoveryCloses:2,adverseCancelBps:30,
 maxEntryAheadBps:10,missedImpulseBps:50,costProxyBps:22});
const finite=x=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=1000000;
const round=x=>Math.round(x*100)/100;
export function replayForecastPullback(changes,direction){
 if(!Array.isArray(changes)||changes.length<30||!changes.slice(0,30).every(finite)||
 !['LONG','SHORT'].includes(direction))return null;
 const sign=direction==='LONG'?1:-1;
 let low=0,previous=0,run=0,entry=0,state='NO_CONFIRMATION';
 for(let i=0;i<15;i++){
  const x=changes[i];
  if(x<=-30){state='CANCELLED';break}
  if(x>=50){state='ALREADY_MOVED';break}
  low=Math.min(low,x);
  run=x>previous?run+1:0;previous=x;
  if(low<=-10&&run>=2&&x-low>=5&&x<=10){entry=i+1;state='CONFIRMED';break}
 }
 const immediate=changes[14];
 const reached=changes.slice(0,15).some(x=>x>=50);
 if(!entry)return {state,immediate,reached};
 const at=changes[entry-1];
 const factor=1+sign*at/10000;
 if(factor<=0)return null;
 const result=round((changes[entry+14]-at)/factor);
 let worst=0,best=0;
 for(const x of changes.slice(entry,entry+15)){
  const move=(x-at)/factor;worst=Math.min(worst,move);best=Math.max(best,move)
 }
 return {state,immediate,reached,entry,at,result,worst:round(worst),best:round(best)};
}
export function normalizeForecastPullback(p){
 if(!p||!['NO_CONFIRMATION','CANCELLED','ALREADY_MOVED','CONFIRMED'].includes(p.state)||
 !finite(p.immediate)||typeof p.reached!=='boolean')return null;
 const base={state:p.state,immediate:p.immediate,reached:p.reached};
 if(p.state!=='CONFIRMED')return base;
 if(!Number.isInteger(p.entry)||p.entry<2||p.entry>15||
 ![p.at,p.result,p.worst,p.best].every(finite)||p.at<=-30||p.at>10||
 p.worst>Math.min(0,p.result)||p.best<Math.max(0,p.result))return null;
 return {...base,entry:p.entry,at:p.at,result:p.result,worst:p.worst,best:p.best};
}
function summarize(rows){
 const valid=rows.map(r=>({row:r,p:normalizeForecastPullback(r.forecastPullback)})).filter(x=>x.p);
 const chosen=valid.filter(x=>x.p.state==='CONFIRMED');
 const mean=(arr,key)=>arr.length?round(arr.reduce((s,x)=>s+x.p[key],0)/arr.length):null;
 const result=mean(chosen,'result'),immediate=mean(chosen,'immediate');
 return {total:rows.length,observed:valid.length,unknown:rows.length-valid.length,
 confirmed:chosen.length,missedStrong:valid.filter(x=>x.p.state!=='CONFIRMED'&&x.p.reached).length,
 states:Object.fromEntries(['NO_CONFIRMATION','CANCELLED','ALREADY_MOVED','CONFIRMED'].map(k=>[k,valid.filter(x=>x.p.state===k).length])),
 distinctDays:new Set(chosen.map(x=>Math.floor(x.row.sentAt/86400000))).size,
 meanEntryMinute:mean(chosen,'entry'),meanAllImmediateBps:mean(valid,'immediate'),
 meanMatchedImmediateBps:immediate,meanConfirmedBps:result,
 meanConfirmedAfterCostProxyBps:result===null?null:round(result-22),
 meanMatchedImmediateAfterCostProxyBps:immediate===null?null:round(immediate-22),
 strongConfirmed:chosen.filter(x=>x.p.result>=50).length,
 adverseConfirmed:chosen.filter(x=>x.p.worst<=-50).length};
}
export function forecastPullbackStudy(rows,now){
 const chosen=rows.filter(r=>Number.isSafeInteger(r.sentAt)&&Math.ceil((r.sentAt+1)/60000)*60000+1800000<=now-1000);
 const cohort=r=>({all:summarize(r),LONG:summarize(r.filter(x=>x.direction==='LONG')),SHORT:summarize(r.filter(x=>x.direction==='SHORT'))});
 return {protocol:PROTOCOL,researchOnly:true,ordersSent:0,liveChanges:0,readyForPromotion:false,
 historical:cohort(chosen.filter(r=>r.sentAt<PROTOCOL.prospectiveFrom)),
 prospective:cohort(chosen.filter(r=>r.sentAt>=PROTOCOL.prospectiveFrom)),
 caveat:'Closed-minute replay only. Fixed rule uses only data available at each decision; outcomes require complete 30m path. Matched immediate baseline uses the same alerts but different clock time, not randomized. Missing paths unknown; repeats correlated. No fill, spread or profit proof.'};
}
