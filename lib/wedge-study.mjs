// Fixed exploratory pattern rules, closed candles only. No live order or gate.
import {adaptiveMarketStructure,causalMarketStructure} from '../desktop-overlays.mjs';
import {scenarioAggregate} from './video-scenario-study.mjs';
const M=60000,COST=26;
const chart=a=>a.map(b=>({time:b.t,open:b.o,high:b.h,low:b.l,close:b.c}));
export function detectWedge(points,at,duration){
 const p=points.filter(x=>x.confirmedAt<=at),hi=p.filter(x=>x.kind==='HIGH').slice(-2),lo=p.filter(x=>x.kind==='LOW').slice(-2);
 if(hi.length!==2||lo.length!==2)return null;
 const slope=a=>(a[1].price-a[0].price)/(a[1].time-a[0].time);
 const u=slope(hi),l=slope(lo),start=Math.max(hi[0].time,lo[0].time),end=Math.max(hi[1].time,lo[1].time);
 if(!(end-start>=4*duration&&at-start<=50*duration&&at-end<=12*duration))return null;
 const upper=t=>hi[0].price+u*(t-hi[0].time),lower=t=>lo[0].price+l*(t-lo[0].time);
 const w0=upper(start)-lower(start),w=upper(at)-lower(at);
 if(!(w0>0&&w>0&&w<=.75*w0))return null;
 const d=u>0&&l>u?-1:u<0&&l<0&&l>u?1:0;if(!d)return null;
 return {d,kind:d===1?'FALLING_WEDGE':'RISING_WEDGE',at,start,upper:upper(at),lower:lower(at),upperSlope:u,lowerSlope:l,widthRatio:w/w0,pivotTimes:[...hi,...lo].map(x=>x.time)};
}
export function wedgeBreak(w,bar,at,duration){
 if(!w||at!==w.at+duration||bar.t+duration!==at)return false;
 const bound=w.d===1?w.upper+w.upperSlope*duration:w.lower+w.lowerSlope*duration;
 const before=w.d===1?w.upper:w.lower;
 const width=w.upper-w.lower;
 if(!(width+(w.upperSlope-w.lowerSlope)*duration>0))return false;
 return w.d*(bar.o-before)<=0&&w.d*(bar.c-bound)>0;
}
export function newsContext(events,symbol,at){
 // Only independently timestamped, already observed items. Unknown is not neutral.
 if(!Array.isArray(events))return {state:'UNAVAILABLE'};
 const rows=events.filter(e=>e.symbol===symbol&&Number.isSafeInteger(e.publishedAt)&&Number.isSafeInteger(e.observedAt)&&e.publishedAt<=e.observedAt&&e.observedAt<=at&&at-e.publishedAt<=60*M&&[-1,0,1].includes(e.direction)&&typeof e.source==='string'&&e.source.length>0&&typeof e.id==='string'&&e.id.length>0);
 const unique=[...new Map(rows.map(e=>[e.id,e])).values()];
 if(!unique.length)return {state:'NO_MATCHED_EVENT'};
 const dirs=new Set(unique.map(e=>e.direction).filter(Boolean));
 return {state:dirs.size>1?'MIXED':dirs.size===1?'DIRECTIONAL':'NEUTRAL',direction:dirs.size===1?[...dirs][0]:0,count:unique.length};
}
export function replayWedges(symbol,one,events=null){
 const out=[],stats={};const map=new Map(one.map(b=>[b.t,b]));
 for(const n of [3,5,15]){
  const frame=scenarioAggregate(one,1,n,Infinity),dt=n*M,seen=new Set();let pending=null;
  stats[n]={patterns:0,breaks:0,choch:0,pressure:0,newsKnown:0};
  for(let i=40;i<frame.length;i++){
   const b=frame[i],at=b.t+dt,past=frame.slice(Math.max(0,i-120),i);
   if(past.at(-1)?.t!==b.t-dt||!past.every((x,j)=>!j||x.t===past[j-1].t+dt)){pending=null;continue}
   const previous=adaptiveMarketStructure(chart(past),dt);
   const w=detectWedge(previous.points,b.t,dt);
   if(w){
    const id=[n,w.kind,...w.pivotTimes].join(':');
    if(!seen.has(id)){seen.add(id);stats[n].patterns++;pending={...w,id};}
    else if(pending?.id===id)pending={...w,id};
   }
   if(!pending||pending.at!==b.t||!wedgeBreak(pending,b,at,dt))continue;
   const candidate=pending;pending=null;stats[n].breaks++;
   const current=adaptiveMarketStructure(chart([...past,b]),dt),fixed=causalMarketStructure(chart([...past,b]),dt);
   const direction=candidate.d===1?'LONG':'SHORT';
   const has=(z)=>z.breaks.some(e=>e.confirmedAt===at&&e.type==='CHoCH'&&e.direction===direction);
   const choch=has(current),fixedChoch=has(fixed),pressure=b.v>0&&(candidate.d===1?b.b/b.v>=.55:b.b/b.v<=.45);
   const nc=newsContext(events,symbol,at);
   if(choch)stats[n].choch++;if(pressure)stats[n].pressure++;if(nc.state==='DIRECTIONAL')stats[n].newsKnown++;
   const entryAt=at+M,path=Array.from({length:30},(_,j)=>map.get(entryAt+j*M));
   if(!path.every((x,j)=>x&&x.t===entryAt+j*M))continue;
   const e=path[0].o;
   const values=Object.fromEntries([5,15,30].map(h=>[h,10000*candidate.d*(path[h-1].c/e-1)-COST]));
   out.push({at,n,d:candidate.d,choch,fixedChoch,pressure,news:nc,values,notTrade:true});
  }
 }
 const cutoff=one[Math.floor(one.length*.6)]?.t??Infinity;
 const panel=rs=>Object.fromEntries([3,5,15].map(n=>[n,Object.fromEntries(Object.entries({wedge:r=>true,choch:r=>r.choch,fixedChoch:r=>r.fixedChoch,pressure:r=>r.pressure,chochPressure:r=>r.choch&&r.pressure,newsAligned:r=>r.news.state==='DIRECTIONAL'&&r.news.direction===r.d}).map(([k,f])=>{
  const a=rs.filter(r=>r.n===n&&f(r));return [k,Object.fromEntries([5,15,30].map(h=>[h,{n:a.length,positive:a.filter(r=>r.values[h]>0).length,sumNetBps:a.reduce((s,r)=>s+r.values[h],0)}]))]
 }))]));
 return {stats,events:out,all:panel(out),holdout:panel(out.filter(r=>r.at>=cutoff)),costProxyBps:COST,newsAvailable:Array.isArray(events),readyForPromotion:false,notTrade:true};
}
