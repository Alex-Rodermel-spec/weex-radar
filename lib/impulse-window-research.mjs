// Fixed research-only first range expansion, independent of legacy gates.
// Same closed WEEX bars. Never generates a live alert or a trading order.
const M=60000,COST=26;
const finite=Number.isFinite;
const round=x=>Math.round(x*100)/100;
const range=rs=>Math.max(...rs.map(r=>r.high))-Math.min(...rs.map(r=>r.low));
const median=a=>{const b=[...a].sort((x,y)=>x-y);return (b[2]+b[3])/2;};
const valid=(b)=>b&&Number.isSafeInteger(b.time)&&b.time%M===0&&b.closeTime===b.time+M&&
 [b.open,b.high,b.low,b.close].every(x=>finite(x)&&x>0)&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close);
export const IMPULSE_POLICY=Object.freeze({version:'impulse-compression-first-expansion-v1',
 recentRangeMinutes:5,priorBlocks:6,compressionRatio:.6,bodyFraction:.6,
 minimumBodyBps:3,maximumBodyBps:25,holdMinutes:[5,10,15],latencyMinutes:[0,1,5],
 costProxyBps:COST,minimumSpacingMinutes:20,ordersSent:0,liveChanges:0,readyForPromotion:false});
export function detectImpulseWindow(bars){
 if(!Array.isArray(bars)||bars.length!==36||!bars.every((b,i)=>valid(b)&&(!i||b.time===bars[i-1].closeTime)))return null;
 const last=bars.at(-1),recent=bars.slice(-6,-1),old=bars.slice(0,30);
 const upper=Math.max(...recent.map(b=>b.high)),lower=Math.min(...recent.map(b=>b.low));
 const sign=last.close>upper&&last.close>last.open?1:last.close<lower&&last.close<last.open?-1:0;
 const body=Math.abs(last.close-last.open),bodyBps=10000*body/last.open,span=last.high-last.low;
 if(!sign||span<=0||body/span<.6||bodyBps<3||bodyBps>25)return null;
 const reference=median(Array.from({length:6},(_,i)=>range(old.slice(i*5,i*5+5))));
 if(!finite(reference)||reference<=0)return null;
 const ratio=range(recent)/reference;
 return {sign,at:last.closeTime,reference:last.close,ratio,compressed:ratio<=.6};
}
export function replayImpulseWindow(one){
 if(!Array.isArray(one)||one.length<200||one.length>2000||!one.every((b,i)=>valid(b)&&(!i||b.time===one[i-1].closeTime)))
  return {available:false,reason:'MISSING_OR_GAPPED_CLOSED_DATA',ordersSent:0};
 const rows=[];let lastAt=-Infinity;
 for(let i=35;i+20<one.length;i++){
  const x=detectImpulseWindow(one.slice(i-35,i+1));
  if(!x||x.at-lastAt<20*M)continue;
  lastAt=x.at;
  const outcomes={};
  for(const delay of [0,1,5])for(const hold of [5,10,15]){
   const entry=one[i+delay+1].open,exit=one[i+delay+hold].close;
   const gross=x.sign*(exit/entry-1)*10000;
   outcomes[delay+'_'+hold]=gross;
  }
  rows.push({...x,outcomes});
 }
 // Boundary set by candle time, not by count or profitable outcomes.
 const cutoff=one[Math.floor(one.length*.6)].closeTime;
 const panel=rs=>{
  const summarize=xs=>{
   const n=xs.length;
   return {n,long:xs.filter(x=>x.sign===1).length,short:xs.filter(x=>x.sign===-1).length,
    outcomes:Object.fromEntries([0,1,5].flatMap(d=>[5,10,15].map(h=>{
     const v=xs.map(x=>x.outcomes[d+'_'+h]),mean=n?v.reduce((a,b)=>a+b,0)/n:null;
     return [d+'_'+h,{n,positive:v.filter(x=>x>COST).length,strong50:v.filter(x=>x>=50).length,adverse50:v.filter(x=>x<=-50).length,
      meanNetProxyBps:mean===null?null:round(mean-COST)}];
    })))};
  };
  return {baseline:summarize(rs),compression:summarize(rs.filter(x=>x.compressed)),withoutCompression:summarize(rs.filter(x=>!x.compressed))};
 };
 return {available:true,policy:IMPULSE_POLICY,historyHours:round((one.at(-1).closeTime-one[0].time)/3600000),
  all:panel(rows),training:panel(rows.filter(x=>x.at+20*M<=cutoff)),holdout:panel(rows.filter(x=>x.at>=cutoff)),
  cutoff,ordersSent:0,liveChanges:0,readyForPromotion:false,
  note:'First closed 1m break of prior 5m range with fixed 3..25bps body and 60% body fraction; compare with/without prior compression. Same baseline spacing, next-open hypothetical fills, fixed 26bps cost proxy. No limit fill, spread measured, funding, actual notification latency or prospective validation. Selected subset not independent alternative trade stream.'};
}
