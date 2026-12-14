// Reference liquidity windows only, not exchange opening hours or trade advice.
const POLICY='global-session-intelligence-v1',ARMS=['BASE','COST_RR','ATR_COST','RETEST_5'];
const windows=[['SYDNEY','Australia/Sydney',8,17],['TOKYO','Asia/Tokyo',9,18],['LONDON','Europe/London',8,17],['NEW_YORK','America/New_York',8,17]];
const formats=new Map([...windows.map(w=>w[1]),'Europe/Berlin'].map(tz=>[tz,new Intl.DateTimeFormat('en-GB',{timeZone:tz,weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})]));
function local(at,tz){const p=Object.fromEntries(formats.get(tz).formatToParts(at).map(x=>[x.type,x.value]));return {weekday:p.weekday,hour:Number(p.hour),minute:Number(p.minute),weekend:['Sat','Sun'].includes(p.weekday)};}
export function sessionContext(at){
 if(!Number.isSafeInteger(at)||at<0||at>8640000000000000)return null;
 const berlin=local(at,'Europe/Berlin');
 const active=windows.filter(([name,tz,from,to])=>{const t=local(at,tz);return !t.weekend&&t.hour>=from&&t.hour<to;}).map(w=>w[0]);
 return {session:active.join('+')||'OFF_REFERENCE_WINDOWS',berlinHour:berlin.hour,berlinDay:berlin.weekend?'WEEKEND':'WEEKDAY'};
}
export function createSessionStudy(now){return {policy:POLICY,since:now,settled:0,unknownContext:0,cohorts:{}};}
const stat=()=>({expected:0,missing:0,skipped:0,n:0,wins:0,gross:0,net:0,stress:0,paired:0,lift:0});
export function recordSessionStudy(s,p,result){
 const ctx=sessionContext(p.first);
 if(!ctx||!/^((CRYPTO|METALS|FX|EQUITY)\/(LONG|SHORT))$/.test(p.key)){s.unknownContext++;return;}
 s.settled++;
 const base=result?.BASE;
 for(const [kind,bucket] of [['SESSION',ctx.session],['BERLIN_HOUR',String(ctx.berlinHour).padStart(2,'0')],['DAY_TYPE',ctx.berlinDay]]){
  const key=p.key+'/'+kind+'/'+bucket,g=s.cohorts[key]??={};
  for(const arm of ARMS){
   const z=g[arm]??=stat();z.expected++;
   const v=result?.[arm];
   if(!v||(!v.skipped&&(!Number.isFinite(v.netBps)||!Number.isFinite(v.grossBps)))){z.missing++;continue;}
   if(v.skipped)z.skipped++;else{z.n++;z.wins+=Number(v.netBps>0);z.gross+=v.grossBps;z.net+=v.netBps;z.stress+=v.netBps-10;}
   if(base&&(base.skipped||Number.isFinite(base.netBps))){z.paired++;z.lift+=(v.skipped?0:v.netBps)-(base.skipped?0:base.netBps);}
  }
 }
}
export function sessionStudyView(s,pending=0){
 if(s?.policy!==POLICY)return null;
 return {policy:POLICY,since:s.since,settled:s.settled,pending,unknownContext:s.unknownContext,cohorts:Object.entries(s.cohorts).map(([key,g])=>({key,arms:Object.entries(g).map(([arm,a])=>({arm,...a,meanNetBps:a.n?a.net/a.n:null,meanStressBps:a.n?a.stress/a.n:null,meanPerOpportunityBps:a.expected>a.missing?a.net/(a.expected-a.missing):null,meanPairedLiftBps:a.paired?a.lift/a.paired:null}))})),notTrade:true,automaticPromotion:false,ordersSent:0,notes:'New SMART anchors only, attributed by planned first entry time (not actual retest fill); mutually exclusive reference-session combinations, Berlin hour and weekday/weekend separate views, do not sum across views. Local IANA timezone DST; Sydney 08-17, Tokyo 09-18, London and NY 08-17 weekdays. Not actual exchange hours, no holiday calendar. Same 30m economics and costs, +10bps stress. Correlated observations, descriptive not evidence of edge. No signal or portfolio changes.'};
}
