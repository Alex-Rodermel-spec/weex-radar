// Synchronized five-minute candle reaction, separate from rolling pressure.
// Fixed, predeclared descriptive research; no live orders or signals.
import {intrabarOutcome} from './intrabar-timing-study.mjs';
const M=60000, COST=26, END=30;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(x=>Number.isFinite(x)&&x>0)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c)&&Number.isFinite(b.v)&&b.v>=0&&Number.isFinite(b.b)&&b.b>=0&&b.b<=b.v;
const rnd=x=>Math.round(x*100)/100;
export function syncedReaction(bars,at){
 if(!Number.isSafeInteger(at)||at%(5*M)||bars.length!==10||!bars.every((b,i)=>valid(b,at-(10-i)*M)))return null;
 const sum=(a,k)=>a.reduce((s,b)=>s+b[k],0),cur=bars.slice(-5),prev=bars.slice(0,5),v=sum(cur,'v'),pv=sum(prev,'v');
 if(v<=0||pv<=0)return null;
 const buy=100*sum(cur,'b')/v,previousBuy=100*sum(prev,'b')/pv,move=10000*(cur.at(-1).c/cur[0].o-1);
 const pressure=buy>=55?1:buy<=45?-1:0,price=move>=10?1:move<=-10?-1:0;
 const state=!pressure?'BALANCED':!price?'WEAK':pressure===price?'ALIGNED':'OPPOSED';
 return {at,buy,move,pressure,price,state,deltaPp:buy-previousBuy,accelerating:!!pressure&&pressure*(buy-previousBuy)>=10};
}
export function synchronizedReactionReplay(bars){
 const rows=[],now=bars.at(-1)?.t+M,cut=bars[Math.floor(bars.length*.6)]?.t??Infinity;
 let missing=0,pending=0;
 // 30-minute spacing prevents overlapping outcome windows within a market.
 for(let i=9;i<bars.length;i++){
  const at=bars[i].t+M;if(at%(30*M))continue;
  if(now<at+END*M){pending++;continue}
  const signal=syncedReaction(bars.slice(i-9,i+1),at),path=bars.slice(i+1,i+1+END);
  if(!signal||path.length!==END||!path.every((b,j)=>valid(b,at+j*M))){missing++;continue}
  const long=intrabarOutcome(path,{at,sign:1},at,COST),short=intrabarOutcome(path,{at,sign:-1},at,COST);
  if(!long||!short){missing++;continue}
  rows.push({...signal,end:at+END*M,long,short});
 }
 const mean=a=>a.length?rnd(a.reduce((s,x)=>s+x,0)/a.length):null;
 const groups=['ALIGNED','OPPOSED','WEAK','BALANCED'];
 function panel(rs){
  return {n:rs.length,groups:Object.fromEntries(groups.map(k=>{
   const g=rs.filter(r=>r.state===k),directional=g.filter(r=>r.price);
   const models={continuation:r=>r.price,reversal:r=>-r.price,pressure:r=>r.pressure,accelerating:r=>r.accelerating?r.pressure:0};
   return [k,{n:g.length,models:Object.fromEntries(Object.entries(models).map(([m,dir])=>{
    const chosen=g.filter(r=>dir(r)),a=chosen.map(r=>dir(r)===1?r.long:r.short);
    return [m,{entered:a.length,long:chosen.filter(r=>dir(r)===1).length,short:chosen.filter(r=>dir(r)===-1).length,positive:a.filter(x=>x.netBps>0).length,meanNetBps:mean(a.map(x=>x.netBps))}];
   })),pairedContinuationMinusReversalBps:mean(directional.map(r=>r.price*(r.long.netBps-r.short.netBps)))}];
  }))};
 }
 return {policy:'synced-reaction-30m-v1',status:'HISTORICAL_DESCRIPTIVE_ONLY',all:panel(rows),holdout:panel(rows.filter(r=>r.at>=cut)),training:panel(rows.filter(r=>r.end<=cut)),missing,pending,spacingMinutes:30,horizonMinutes:30,lagMinutes:1,stopBps:50,targetBps:125,costProxyBps:COST,fundingIncluded:false,crossMarketDependencePossible:true,ordersSent:0,readyForPromotion:false};
}
