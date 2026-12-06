// Independent, predeclared research hypotheses. No FORECAST receipt, live gates or orders.
import {scoreMatchedHorizons,summarizeMatchedHorizons,HORIZONS,FIXED_STOP_BPS} from './matched-horizon-study.mjs';
const M=60000,LOOKBACK=250,STEP=5,CONFIRM=2;
const MODELS=['ema20_50','ema9_20','ema9_20_context200','zigzag','zigzag_ema9_20','zigzag_flow','zigzag_ema9_20_flow'];
const pos=x=>Number.isFinite(x)&&x>0;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c);
function ema(a,p){
 let v=a.slice(0,p).reduce((s,b)=>s+b.c,0)/p;
 for(let i=p;i<a.length;i++)v+=(a[i].c-v)*2/(p+1);
 return v;
}
// Confirm only after two CLOSED right-hand candles. Both-side outside pivots
// are ambiguous and skipped. No backdating a signal to the pivot candle.
export function confirmedSwings(a){
 const out=[];
 for(let i=CONFIRM;i<a.length-CONFIRM;i++){
  const b=a[i],neighbors=a.slice(i-CONFIRM,i+CONFIRM+1).filter((_,j)=>j!==CONFIRM);
  const low=neighbors.every(x=>b.l<x.l),high=neighbors.every(x=>b.h>x.h);
  if(low===high)continue;
  const p={kind:low?'LOW':'HIGH',price:low?b.l:b.h,pivotAt:b.t+M,confirmedAt:a[i+CONFIRM].t+M};
  const prev=out.at(-1);
  if(prev?.kind===p.kind){
   if(low?p.price<prev.price:p.price>prev.price)out[out.length-1]=p;
  }else out.push(p);
 }
 return out;
}
export function independentStructureSnapshot(bars,at,pressure=null){
 if(!Number.isSafeInteger(at)||at%M||!Array.isArray(bars)||bars.length!==LOOKBACK||
    !bars.every((b,i)=>valid(b,at-(LOOKBACK-i)*M)))return null;
 const e=Object.fromEntries([9,20,50,200].map(p=>[p,ema(bars,p)]));
 const swings=confirmedSwings(bars),last=swings.at(-1),prev=swings.at(-2);
 const atr=bars.slice(-14).reduce((s,b,i)=>{const c=bars[bars.length-15+i].c;return s+Math.max(b.h-b.l,Math.abs(b.h-c),Math.abs(b.l-c));},0)/14;
 const price=bars.at(-1).c;
 const slow=Math.sign(e[20]-e[50]),fast=Math.sign(e[9]-e[20]);
 // A recent confirmed alternating swing, meaningful excursion and recovery
 // from the pivot, without requiring the previous trend or a FORECAST alert.
 const fresh=last&&prev&&at-last.confirmedAt>=0&&at-last.confirmedAt<STEP*M;
 const side=last?.kind==='LOW'?1:-1;
 const zig=fresh&&atr>0&&side*(prev.price-last.price)>=atr&&side*(price-last.price)>=.25*atr?side:0;
 const flow=pressure?.at===at&&[1,0,-1].includes(pressure.sign)?pressure.sign:null;
 return {at,ema:e,price,swings:swings.slice(-6),zigzag:zig,flow,
  candidates:{ema20_50:slow,ema9_20:fast,ema9_20_context200:fast===Math.sign(price-e[200])?fast:0,
   zigzag:zig,zigzag_ema9_20:zig===fast?zig:0,zigzag_flow:zig===flow?zig:0,
   zigzag_ema9_20_flow:zig===fast&&zig===flow?zig:0}};
}
export function independentStructureReplay(bars,pressureSnapshot){
 const rows=[],missing={PENDING:0,MISSING:0,INVALID:0},now=bars.at(-1)?.t+M,cutoff=bars[Math.floor(bars.length*.6)]?.t??Infinity;
 let anchors=0,completeAnchors=0,invalidContext=0,unknownFlow=0;
 for(let i=LOOKBACK-1;i<bars.length;i++){
  const at=bars[i].t+M;if(at%(STEP*M))continue;
  anchors++;
  const s=independentStructureSnapshot(bars.slice(i-LOOKBACK+1,i+1),at,pressureSnapshot(bars.slice(i-9,i+1)));
  if(!s){invalidContext++;continue;}
  const long=scoreMatchedHorizons({at,sign:1,bars,now});
  if(long.state!=='OBSERVED'){missing[long.state]++;continue;}
  completeAnchors++;if(s.flow===null)unknownFlow++;
  let short;
  const record={at,completedAt:long.completedAt,signs:s.candidates,flowKnown:s.flow!==null,outcomes:{1:long}};
  if(Object.values(s.candidates).includes(-1))record.outcomes[-1]=short=scoreMatchedHorizons({at,sign:-1,bars,now});
  rows.push(record);
 }
 function panel(rs){
  const models=Object.fromEntries(MODELS.map(k=>[k,Object.fromEntries(['LONG','SHORT'].map(side=>{
   const sign=side==='LONG'?1:-1;
   return [side,summarizeMatchedHorizons(rs.filter(r=>r.signs[k]===sign).map(r=>r.outcomes[sign]))];
  }))]));
  // Paired same-anchor comparisons use actual fixed-stop outcomes of both
  // models, not unequal sample means. Missing pressure never becomes neutral.
  const paired=Object.fromEntries(MODELS.slice(1).map(k=>{
   const joint=rs.filter(r=>r.signs[k]&&r.signs.ema20_50);
   return [k,{n:joint.length,opposite:joint.filter(r=>r.signs[k]!==r.signs.ema20_50).length,
    meanDeltaNetBps:Object.fromEntries(HORIZONS.map(h=>[h,joint.length?Math.round(100*joint.reduce((s,r)=>s+r.outcomes[r.signs[k]].fixedStopHorizons[h].netProxyBps-r.outcomes[r.signs.ema20_50].fixedStopHorizons[h].netProxyBps,0)/joint.length)/100:null]))}];
  }));
  return {anchors:rs.length,models,paired};
 }
 return {policy:'independent-structure-ema-v1',status:'HISTORICAL_DESCRIPTIVE_ONLY',lookbackMinutes:LOOKBACK,anchorSpacingMinutes:STEP,pivotRightBars:CONFIRM,anchors,completeAnchors,invalidContext,unknownFlow,missing,
  overlapPossible:true,fixedStopBps:FIXED_STOP_BPS,costProxyBps:26,fundingIncluded:false,ordersSent:0,readyForPromotion:false,
  all:panel(rows),training:panel(rows.filter(r=>r.completedAt<=cutoff)),holdout:panel(rows.filter(r=>r.at>=cutoff))};
}
