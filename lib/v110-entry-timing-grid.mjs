// Fixed timing grid, observational only. No selection from future labels.
const MIN=60000,DAY=86400000,DELAYS=[0,5,10,15],COST=22;
const valid=x=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=1e6;
const round=x=>Math.round(x*100)/100;
export const TIMING_POLICY=Object.freeze({version:'v110-entry-timing-grid-v1',entryMinutes:DELAYS,holdMinutes:[5,15],costProxyBps:COST,shadowOnly:true,ordersSent:0,additionalMarketRequests:0,liveChanges:0,forwardBoundaryUtc:'2026-12-04T06:00:00Z'});
// Only complete contiguous 30-minute post-receipt paths can add this optional
// compact six-close field. No raw candle storage or future-derived input.
export function captureTimingGrid(changes){
 if(!Array.isArray(changes)||changes.length<30||!changes.slice(0,30).every(valid))return null;
 return [5,10,15,20,25,30].map(h=>round(changes[h-1]));
}
export function normalizeTimingGrid(g){
 return Array.isArray(g)&&g.length===6&&g.every(valid)?g.map(round):null;
}
export function captureFollowerTiming(row,bars,now){
 if(!Array.isArray(bars)||!Number.isSafeInteger(row?.frozenAt)||!['LONG','SHORT'].includes(row.direction)||!valid(row.referencePrice)||row.referencePrice<=0)return null;
 const first=Math.ceil((row.frozenAt+1)/MIN)*MIN;
 if(first+30*MIN>now-1000)return null;
 const map=new Map(),duplicate=new Set(),s=row.direction==='LONG'?1:-1;
 for(const b of bars){
  if(!Number.isSafeInteger(b?.time)||b.closeTime!==b.time+MIN||!Number.isFinite(b.close)||b.close<=0)continue;
  if(map.has(b.time))duplicate.add(b.time);
  else map.set(b.time,b.close);
 }
 const changes=Array.from({length:30},(_,i)=>{
  const t=first+i*MIN,p=map.get(t);
  return !duplicate.has(t)&&p?10000*s*(p/row.referencePrice-1):null;
 });
 return captureTimingGrid(changes);
}
function getMove(r,h){
 if(h===0)return 0;
 const grid=normalizeTimingGrid(r.entryTimingGrid);
 if(grid&&h%5===0&&h<=30)return grid[h/5-1];
 const v=r.windows?.[h]??r.horizons?.[h];
 return v?.status==='OBSERVED'&&valid(v.moveBps??v.signedBps)?v.moveBps??v.signedBps:null;
}
// Signed bps from the NEW delayed reference, including correct SHORT denominator.
export function timingReturn(row,delay,hold){
 const a=getMove(row,delay),b=getMove(row,delay+hold),s=row.direction==='LONG'?1:-1;
 if(!valid(a)||!valid(b)||!['LONG','SHORT'].includes(row.direction))return null;
 const denom=1+s*a/10000;
 return denom>0&&1+s*b/10000>0?(b-a)/denom:null;
}
function metrics(values){
 const n=values.length,mean=n?values.reduce((s,v)=>s+v,0)/n:null;
 return {n,strong50:values.filter(v=>v>=50).length,adverse50:values.filter(v=>v<=-50).length,
  netPositive:values.filter(v=>v>COST).length,meanBps:n?round(mean):null,meanAfterCostBps:n?round(mean-COST):null};
}
function cohort(rows,delays,hold){
 const eligible=rows.filter(r=>delays.every(d=>valid(timingReturn(r,d,hold))));
 return {n:eligible.length,days:new Set(eligible.map(r=>Math.floor((r.sentAt??r.frozenAt)/DAY))).size,
  missing:rows.length-eligible.length,byDelay:Object.fromEntries(delays.map(d=>[d,metrics(eligible.map(r=>timingReturn(r,d,hold)))]))};
}
function report(input,now){
 const unique=[],last=new Map();
 for(const r of [...input].filter(r=>r&&['LONG','SHORT'].includes(r.direction)&&typeof r.symbol==='string'&&Number.isSafeInteger(r.sentAt??r.frozenAt)&&(r.sentAt??r.frozenAt)<=now).sort((a,b)=>(a.sentAt??a.frozenAt)-(b.sentAt??b.frozenAt))){
  const t=r.sentAt??r.frozenAt;
  // Do not select by future outcomes; space all receipt anchors first.
  if(t-(last.get(r.symbol)??-Infinity)<30*MIN)continue;
  last.set(r.symbol,t);unique.push(r);
 }
 const panel=rs=>({anchors:rs.length,
  full5mHold:cohort(rs,DELAYS,5),full15mHold:cohort(rs,DELAYS,15),
  legacy5mHold:cohort(rs,[0,5,10],5),
  legacy15mHold:cohort(rs,[0,5,15],15)});
 const boundary=Date.parse(TIMING_POLICY.forwardBoundaryUtc);
 return {all:panel(unique),historical:panel(unique.filter(r=>(r.sentAt??r.frozenAt)<boundary)),forward:panel(unique.filter(r=>(r.sentAt??r.frozenAt)>=boundary)),
  byDirection:Object.fromEntries(['LONG','SHORT'].map(s=>[s,panel(unique.filter(r=>r.direction===s))]))};
}
export function summarizeTimingGrid({forecastRows=[],confirmedRows=[],followerRows=[]}={},now=Date.now()){
 return {policy:TIMING_POLICY,status:'RESEARCH_ONLY',readyForPromotion:false,
  forecast:report(forecastRows,now),radarConfirmed:report(confirmedRows,now),followerResearch:report(followerRows,now),
  caveat:'Same complete cohort and holding duration per comparison. Legacy incomplete delays shown separately, never imputed. Follower rows are sampled research, not actual phone notices. Radar confirmed anchor already passed its old gate. No executable fills, intrabar stop ordering, spread, funding or real profit. No per-coin timer is chosen from historical winners.'};
}
