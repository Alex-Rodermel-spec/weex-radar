// Causal wedge and triangle observer. Lines use candle decision time.
import {adaptiveMarketStructure,causalMarketStructure} from '../desktop-overlays.mjs';
import {detectWedge} from './wedge-study.mjs';
const pos=x=>Number.isFinite(x)&&x>0;
const line=(w,k,t)=>w[k]+w[k+'Slope']*(t-w.at);
export function triangleGeometry(points,at,dt){
 const p=points.filter(x=>x.confirmedAt<=at),hi=p.filter(x=>x.kind==='HIGH').slice(-2),lo=p.filter(x=>x.kind==='LOW').slice(-2);
 if(hi.length!==2||lo.length!==2)return null;
 const slope=a=>(a[1].price-a[0].price)/(a[1].time-a[0].time),u=slope(hi),l=slope(lo);
 const start=Math.max(hi[0].time,lo[0].time),end=Math.max(hi[1].time,lo[1].time);
 if(!(u<0&&l>0&&end-start>=4*dt&&at-start<=50*dt&&at-end<=12*dt))return null;
 const upper=t=>hi[0].price+u*(t-hi[0].time),lower=t=>lo[0].price+l*(t-lo[0].time),w0=upper(start)-lower(start),w=upper(at)-lower(at);
 if(!(w0>0&&w>0&&w<=.75*w0))return null;
 return {kind:'SYMMETRIC_TRIANGLE',d:0,at,start,upper:upper(at),lower:lower(at),upperSlope:u,lowerSlope:l,widthRatio:w/w0,pivotTimes:[...hi,...lo].map(x=>x.time)};
}
export function qualifyGeometry(w,points,rows,dt){
 if(!w)return null;
 const used=points.filter(x=>w.pivotTimes.includes(x.time));
 if(used.length!==4)return null;
 const known=Math.max(...used.map(x=>x.confirmedAt));
 const examined=rows.filter(b=>b.time+dt>=known&&b.time+dt<=w.at);
 if(!examined.length||examined[0].time+dt!==known||examined.at(-1).time+dt!==w.at)return null;
 const inside=b=>{const t=b.time+dt;return line(w,'upper',t)>line(w,'lower',t)&&b.close<=line(w,'upper',t)&&b.close>=line(w,'lower',t)};
 return {...w,id:[w.kind,...w.pivotTimes].join(':'),firstKnownAt:known,valid:examined.every(inside)};
}
export function patternSnapshot(rows,dt,{kind='wedge',right=2}={}){
 const base={state:'UNAVAILABLE',pattern:null,break:null,notTrade:true};
 if(!Array.isArray(rows)||rows.length<41||!Number.isSafeInteger(dt)||dt<=0)return base;
 const a=rows.slice(-121),last=a.at(-1),at=last.time+dt;
 if(!a.every((b,i)=>Number.isSafeInteger(b.time)&&(!i||b.time===a[i-1].time+dt)&&[b.open,b.high,b.low,b.close].every(pos)&&b.high>=Math.max(b.open,b.close,b.low)&&b.low<=Math.min(b.open,b.close)))return base;
 const previous=adaptiveMarketStructure(a.slice(0,-1),dt,right),current=adaptiveMarketStructure(a,dt,right),geom=kind==='triangle'?triangleGeometry:detectWedge;
 const w=qualifyGeometry(geom(previous.points,last.time,dt),previous.points,a.slice(0,-1),dt);
 const p=qualifyGeometry(geom(current.points,at,dt),current.points,a,dt);
 let hit=null;
 if(w?.valid&&line(w,'upper',at)>line(w,'lower',at)){
  const prev=a.at(-2).close,up=prev<=w.upper&&last.open<=w.upper&&last.close>line(w,'upper',at),down=prev>=w.lower&&last.open>=w.lower&&last.close<line(w,'lower',at);
  const d=up?1:down?-1:0;
  if(d&&(w.d===0||w.d===d)){
   const side=d===1?'LONG':'SHORT',fixed=causalMarketStructure(a,dt);
   const choch=z=>z.breaks.some(e=>e.confirmedAt===at&&e.type==='CHoCH'&&e.direction===side);
   const buy=Number.isFinite(last.takerBuyVolume)&&last.volume>0?last.takerBuyVolume/last.volume:null;
   const width=w.upper-w.lower,stop=d===1?line(w,'lower',at):line(w,'upper',at),target=last.close+d*width;
   hit={...w,d,confirmedAt:at,price:last.close,choch:choch(current),fixedChoch:choch(fixed),pressure:buy===null?null:d===1?buy>=.55:buy<=.45,stop,target};
  }
 }
 return {state:hit?'BREAK_OBSERVED':p?.valid?'FORMING':p?'LATE_OR_OUTSIDE':'NO_PATTERN',pattern:p?.valid?p:null,break:hit,rejected:p&&!p.valid?{kind:p.kind,firstKnownAt:p.firstKnownAt}:null,notTrade:true};
}
