// Research only. Evaluate the same frozen direction and delayed entry at every horizon.
export const HORIZONS=Object.freeze([5,10,15,30,60,120,240]);
const M=60000, COST=26, MAX=240;
export const FIXED_STOP_BPS=50; // Predeclared research comparator; NOT a live stop setting.
const pos=x=>Number.isFinite(x)&&x>0;
const rnd=x=>Math.round(x*100)/100;
function valid(b,t){
 return b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c);
}
// at is the closed-minute decision time, not the later entry time.
// One full minute delay. Require an identical complete 240m path for every horizon.
export function scoreMatchedHorizons({at,sign,bars,now}={}){
 if(!Number.isSafeInteger(at)||at%M||!Number.isSafeInteger(now)||at>now||![1,-1].includes(sign)||!Array.isArray(bars))return {state:'INVALID'};
 const start=at+M,end=start+MAX*M;
 if(now<end)return {state:'PENDING'};
 const map=new Map();
 for(const b of bars){
  if(!Number.isSafeInteger(b?.t)||b.t<at||b.t>=end)continue;
  if(map.has(b.t))return {state:'MISSING'};
  map.set(b.t,b);
 }
 for(let t=at;t<end;t+=M)if(!valid(map.get(t),t))return {state:'MISSING'};
 const entry=map.get(start).o;
 const horizons={},fixedStopHorizons={};
 const stopPrice=entry*(1-sign*FIXED_STOP_BPS/10000);
 let adverse=0,favorable=0,stop=null;
 for(let h=1;h<=MAX;h++){
  const b=map.get(start+(h-1)*M);
  const move=p=>10000*sign*(p/entry-1);
  adverse=Math.min(adverse,move(sign===1?b.l:b.h));
  favorable=Math.max(favorable,move(sign===1?b.h:b.l));
  // One stop only, no intrabar TP assumption. A gap past the stop fills at the worse open.
  if(!stop){
   const gap=sign===1?b.o<=stopPrice:b.o>=stopPrice;
   const hit=sign===1?b.l<=stopPrice:b.h>=stopPrice;
   if(gap||hit)stop={exitPrice:gap?b.o:stopPrice,exitMinute:h,reason:gap?'STOP_OPEN':'STOP_TOUCH'};
  }
  if(HORIZONS.includes(h)){
   horizons[h]={grossBps:rnd(move(b.c)),netProxyBps:rnd(move(b.c)-COST),maeBps:rnd(adverse),mfeBps:rnd(favorable)};
   const exit=stop??{exitPrice:b.c,exitMinute:h,reason:'HORIZON'};
   fixedStopHorizons[h]={...exit,netProxyBps:rnd(move(exit.exitPrice)-COST)};
  }
 }
 return {state:'OBSERVED',entryAt:start,entryProxy:entry,completedAt:end,horizons,fixedStopHorizons};
}
export function summarizeMatchedHorizons(rows){
 return {n:rows.length,horizons:Object.fromEntries(HORIZONS.map(h=>{
  const a=rows.map(r=>r.horizons[h]);
  const avg=k=>a.length?rnd(a.reduce((s,v)=>s+v[k],0)/a.length):null;
  const stopped=rows.map(r=>r.fixedStopHorizons[h]);
  return [h,{n:a.length,positive:a.filter(v=>v.netProxyBps>0).length,meanNetProxyBps:avg('netProxyBps'),meanMaeBps:avg('maeBps'),meanMfeBps:avg('mfeBps'),worstMaeBps:a.length?Math.min(...a.map(v=>v.maeBps)):null,
   fixedStop:{n:stopped.length,stopped:stopped.filter(v=>v.reason!=='HORIZON').length,positive:stopped.filter(v=>v.netProxyBps>0).length,meanNetProxyBps:stopped.length?rnd(stopped.reduce((s,v)=>s+v.netProxyBps,0)/stopped.length):null}}];
 }))};
}
// Causal context: 60m close-to-close return from 61 contiguous completed bars.
// Fixed, unoptimized directional hypothesis; not a replacement for live EMA.
export function priorHourDirection(bars,at){
 if(!Array.isArray(bars)||bars.length!==61||!Number.isSafeInteger(at)||at%M)return null;
 if(!bars.every((b,i)=>valid(b,at-(61-i)*M)))return null;
 return Math.sign(bars.at(-1).c-bars[0].c);
}
function trendPanel(rows){
 const flow=rows.filter(r=>r.model==='flow'),known=flow.filter(r=>r.trend!==null);
 const keys=['baseline','aligned','opposed','neutral','unknown'];
 const bucket=k=>k==='baseline'?known:flow.filter(r=>k==='unknown'?r.trend===null:k==='neutral'?r.trend===0:k==='aligned'?r.trend===(r.side==='LONG'?1:-1):r.trend===-(r.side==='LONG'?1:-1));
 return Object.fromEntries(keys.map(k=>{
  const selected=bucket(k);
  return [k,{n:selected.length,long:selected.filter(r=>r.side==='LONG').length,short:selected.filter(r=>r.side==='SHORT').length,
   horizons:Object.fromEntries(HORIZONS.map(h=>{
    const v=selected.map(r=>r.fixedStopHorizons[h]);
    return [h,{meanNetProxyBps:v.length?rnd(v.reduce((a,b)=>a+b.netProxyBps,0)/v.length):null,positive:v.filter(x=>x.netProxyBps>0).length,stopped:v.filter(x=>x.reason!=='HORIZON').length}];
   }))}];
 }));
}
// Use existing closed WEEX data only. Freeze the same fixed pressure hypotheses
// as the short-horizon baseline. Fixed anchors overlap; never claim independence.
export function matchedPressureReplay(bars,snapshot){
 const groups=['flow','accelerating','responds','weakResponse','opposed'];
 const rows=[],missing={PENDING:0,MISSING:0,INVALID:0};
 const now=bars.at(-1)?.t+M,cutoff=bars[Math.floor(bars.length*.6)]?.t??Infinity;
 let anchors=0,completeAnchors=0;
 for(let i=9;i<bars.length;i++){
  const at=bars[i].t+M;if(at%(20*M)!==0)continue;
  const s=snapshot(bars.slice(i-9,i+1));if(!s)continue;
  anchors++;
  const result=scoreMatchedHorizons({at,sign:1,bars,now});
  if(result.state!=='OBSERVED'){missing[result.state]++;continue;}
  completeAnchors++;
  const trend=priorHourDirection(bars.slice(Math.max(0,i-60),i+1),at);
  for(const k of groups){
   const sign=s.candidates[k];if(![1,-1].includes(sign))continue;
   const scored=sign===1?result:scoreMatchedHorizons({at,sign,bars,now});
   rows.push({at,trend,model:k,side:sign===1?'LONG':'SHORT',...scored});
  }
 }
 const panel=rs=>Object.fromEntries(groups.map(k=>[k,Object.fromEntries(['LONG','SHORT'].map(side=>[side,summarizeMatchedHorizons(rs.filter(r=>r.model===k&&r.side===side))]))]));
 return {policy:'matched-horizons-v3-trend-context',status:'HISTORICAL_DESCRIPTIVE_ONLY',anchors,completeAnchors,missing,anchorSpacingMinutes:20,overlapPossible:true,
  costProxyBps:COST,fixedStopBps:FIXED_STOP_BPS,stopFillModel:'OHLC_TOUCH_OR_WORSE_OPEN',fundingIncluded:false,delayMinutes:1,holdoutPurgeMinutes:241,ordersSent:0,readyForPromotion:false,
  trendContext:{policy:'prior-60m-close-direction-v1',model:'flow',stopBps:FIXED_STOP_BPS,
   all:trendPanel(rows),training:trendPanel(rows.filter(r=>r.completedAt<=cutoff)),holdout:trendPanel(rows.filter(r=>r.at>=cutoff))},
  all:panel(rows),training:panel(rows.filter(r=>r.completedAt<=cutoff)),holdout:panel(rows.filter(r=>r.at>=cutoff))};
}
