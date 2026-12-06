// Fixed research comparators; no live trade gates, no order side effects.
import {independentStructureSnapshot} from './independent-structure-study.mjs';
import {HORIZONS,scoreMatchedHorizons} from './matched-horizon-study.mjs';
const M=60000,COST=26,DELAYS=[0,1,3,5,10,15],MAX=240;
const round=x=>Math.round(x*100)/100;
const pos=x=>Number.isFinite(x)&&x>0;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c);
function atr(a){return a.slice(-14).reduce((s,b,i)=>{const prev=a[a.length-15+i].c;return s+Math.max(b.h-b.l,Math.abs(b.h-prev),Math.abs(b.l-prev))},0)/14}
function closedRsi(a,at,n){
 const end=Math.floor(at/(n*M))*n*M, map=new Map(a.map(b=>[b.t,b]));
 const closes=[];
 for(let i=14;i>=0;i--){
  const start=end-(i+1)*n*M;
  for(let j=0;j<n;j++)if(!valid(map.get(start+j*M),start+j*M))return null;
  closes.push(map.get(start+(n-1)*M).c);
 }
 let gain=0,loss=0;
 for(let i=1;i<closes.length;i++){const d=closes[i]-closes[i-1];gain+=Math.max(d,0);loss+=Math.max(-d,0)}
 return gain+loss===0?50:100*gain/(gain+loss);
}
export function riskSnapshot(a,at,sign){
 const r5=closedRsi(a,at,5),r10=closedRsi(a,at,10);
 const recent=a.slice(-21,-1),avg=recent.reduce((s,b)=>s+b.v,0)/20;
 const rel=recent.length===20&&pos(avg)&&Number.isFinite(a.at(-1)?.v)?a.at(-1).v/avg:null;
 if(r5===null||r10===null||rel===null||![1,-1].includes(sign))return {state:'UNKNOWN'};
 const extreme=x=>sign===1?x>=70:x<=30;
 const multi=extreme(r5)&&extreme(r10),weak=rel<1;
 return {state:multi&&weak?'MULTI_RSI_WEAK_VOLUME':'OTHER',r5,r10,rel,multi,weak};
}
// Dynamic exit uses completed post-entry 1m closes below/above previous five
// candles' extremes, then the NEXT open. Initial hard stop stays active.
export function compareExits({at,sign,bars,now,context}){
 const base=scoreMatchedHorizons({at,sign,bars,now});
 if(base.state!=='OBSERVED')return base;
 const start=base.entryAt,entry=base.entryProxy,by=new Map(bars.map(b=>[b.t,b]));
 if(!pos(context?.atr)||!pos(context?.pivot)||!pos(context?.price))return {state:'MISSING'};
 const atrDistance=Math.max(20,Math.min(150,10000*1.5*context.atr/context.price));
 const pivotStop=context.pivot-sign*.25*context.atr;
 const pivotDistance=10000*sign*(entry-pivotStop)/entry;
 if(!pos(pivotDistance)||pivotDistance>150||pivotDistance<20)return {state:'INELIGIBLE_STRUCTURE'};
 const policies={fixed:50,atr:atrDistance,structure:pivotDistance,dynamic:50};
 const result={};
 for(const [key,distance] of Object.entries(policies)){
  const stop=entry*(1-sign*distance/10000),out={};let exit=null,scheduled=false,stopped=false;
  for(let h=1;h<=MAX;h++){
   const t=start+(h-1)*M,b=by.get(t);
   if(!exit){
    const gap=sign*(b.o-stop)<=0,hit=sign*((sign===1?b.l:b.h)-stop)<=0;
    if(gap||scheduled){exit={price:b.o,minute:h,reason:gap?'STOP_OPEN':'DYNAMIC_NEXT_OPEN'};stopped=gap}
    else if(hit){exit={price:stop,minute:h,reason:'STOP_TOUCH'};stopped=true}
    else if(key==='dynamic'){
     const prev=Array.from({length:5},(_,i)=>by.get(t-(5-i)*M));
     if(prev.every((x,i)=>valid(x,t-(5-i)*M))){
      const level=sign===1?Math.min(...prev.map(x=>x.l)):Math.max(...prev.map(x=>x.h));
      if(sign*(b.c-level)<0)scheduled=true;
     }
    }
   }
   if(HORIZONS.includes(h)){
    const e=exit??{price:b.c,minute:h,reason:'HORIZON'},net=10000*sign*(e.price/entry-1)-COST;
    out[h]={netBps:round(net),netR:round(net/distance),stopped,exitReason:e.reason,exitMinute:e.minute};
   }
  }
  result[key]={distanceBps:round(distance),horizons:out};
 }
 return {state:'OBSERVED',result};
}
export function timingExitReplay(bars,pressureSnapshot){
 const now=bars.at(-1)?.t+M,cut=bars[Math.floor(bars.length*.6)]?.t??Infinity,rows=[];
 let seeds=0,pending=0,missing=0,exitIneligible=0;
 for(let i=249;i<bars.length;i++){
  const at=bars[i].t+M;if(at%(5*M))continue;
  const a=bars.slice(i-249,i+1),s=independentStructureSnapshot(a,at,pressureSnapshot(a.slice(-10)));
  if(!s?.zigzag)continue;
  seeds++;const end=at+256*M;if(now<end){pending++;continue}
  const timing=Object.fromEntries(DELAYS.map(d=>[d,scoreMatchedHorizons({at:at+d*M,sign:s.zigzag,bars,now})]));
  if(Object.values(timing).some(x=>x.state!=='OBSERVED')){missing++;continue}
  const exit=compareExits({at,sign:s.zigzag,bars,now,context:{atr:atr(a),pivot:s.swings.at(-1).price,price:s.price}});
  if(exit.state!=='OBSERVED')exitIneligible++;
  rows.push({at,end,side:s.zigzag,risk:riskSnapshot(a,at,s.zigzag).state,timing,exit:exit.state==='OBSERVED'?exit.result:null});
 }
 const avg=(a,f)=>a.length?round(a.reduce((sum,r)=>sum+f(r),0)/a.length):null;
 function panel(rs){
  const er=rs.filter(r=>r.exit);
  const timing=Object.fromEntries(DELAYS.map(d=>[d,Object.fromEntries(HORIZONS.map(h=>[h,{n:rs.length,meanNetBps:avg(rs,r=>r.timing[d].fixedStopHorizons[h].netProxyBps),pairedDeltaBps:avg(rs,r=>r.timing[d].fixedStopHorizons[h].netProxyBps-r.timing[0].fixedStopHorizons[h].netProxyBps)}]))]));
  const exits=Object.fromEntries(['fixed','atr','structure','dynamic'].map(k=>[k,{n:er.length,meanInitialRiskBps:avg(er,r=>r.exit[k].distanceBps),horizons:Object.fromEntries(HORIZONS.map(h=>[h,{meanNetBps:avg(er,r=>r.exit[k].horizons[h].netBps),meanNetR:avg(er,r=>r.exit[k].horizons[h].netR),positive:er.filter(r=>r.exit[k].horizons[h].netBps>0).length,stopped:er.filter(r=>r.exit[k].horizons[h].stopped).length}]))}]));
  const risk=Object.fromEntries(['MULTI_RSI_WEAK_VOLUME','OTHER','UNKNOWN'].map(k=>{const a=rs.filter(r=>r.risk===k);return [k,{n:a.length,horizons:Object.fromEntries(HORIZONS.map(h=>[h,{meanNetBps:avg(a,r=>r.timing[0].fixedStopHorizons[h].netProxyBps),positive:a.filter(r=>r.timing[0].fixedStopHorizons[h].netProxyBps>0).length}]))}]}));
  return {n:rs.length,exitN:er.length,timing,exits,risk};
 }
 const split=rs=>({all:panel(rs),long:panel(rs.filter(r=>r.side===1)),short:panel(rs.filter(r=>r.side===-1))});
 return {policy:'timing-exit-risk-v1',status:'HISTORICAL_DESCRIPTIVE_ONLY',seeds,complete:rows.length,pending,missing,exitIneligible,all:split(rows),training:split(rows.filter(r=>r.end<=cut)),holdout:split(rows.filter(r=>r.at>=cut)),costProxyBps:COST,fundingIncluded:false,ordersSent:0,readyForPromotion:false,overlapPossible:true,caveat:'Independent ZigZag seeds, not live alerts. RSI simple 14 changes of fully closed 5/10m bars; no actual fills or exact live filters. Every timing arm uses same direction and complete paths with one-minute execution delay; later entries imply different calendar exits. Exit comparison uses common eligible subset, same entry, risk normalized and per notional outcomes; excludes structure distances outside 20–150bps. No TP or funding. Dynamic stop remains active.'};
}
