// Display-only local paper research; never opens orders or sends alerts.
import {stepDynamicLifecycle,dynamicLifecycleView} from './lib/dynamic-entry-plan.mjs';
const M=60000,KEY='bingx-301-paper-v1:',TTL=180000,MAX_PREFIX=/^[A-Z0-9]{2,28}USDT$/;
const pos=x=>Number.isFinite(x)&&x>0,valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h)&&Number.isFinite(b.v)&&b.v>=0;
export function aggregateBingxPaper(bars,source,target,at,count=4){
 if(source!==1||target!==5||count!==4||!Number.isSafeInteger(at))return null;
 const d=target*M,end=Math.floor(at/d)*d,map=new Map(bars.map(x=>[x.t,x]));
 const out=[];
 for(let t=end-count*d;t<end;t+=d){const a=Array.from({length:5},(_,i)=>map.get(t+i*M));if(!a.every((b,i)=>valid(b,t+i*M)))return null;out.push({t,o:a[0].o,h:Math.max(...a.map(b=>b.h)),l:Math.min(...a.map(b=>b.l)),c:a.at(-1).c,v:a.reduce((s,b)=>s+b.v,0),b:null});}
 return out;
}
export function paperRow(packet,symbol,now){
 const x=packet?.paperClosedMinutes;
 if(!MAX_PREFIX.test(symbol)||packet?.exchange!=='BingX'||packet.symbol!==symbol||packet.notTrade!==true||packet.evidence?.closedOnly!==true||packet.evidence?.sameExchangeTimeframeCloseMatched!==true||packet.displayFrameSource!=='BINGX_CLOSED_PRICE_ONLY'||x?.exchange!=='BingX'||x.symbol!==symbol||x.through!==packet.closedAt)return null;
 const at=packet.observedAt,through=x.through,bs=x.bars;
 if(!Number.isSafeInteger(at)||!Number.isSafeInteger(through)||through%M||at<through||at-through>=M||at>now||now-at>10000||!Array.isArray(bs)||bs.length<20||bs.length>45||!bs.every((b,i)=>valid(b,through-(bs.length-i)*M)))return null;
 const frames={};
 for(const n of [1,3,5,15,30,60,240]){const f=packet.displayFrames?.[n];if(f?.end===Math.floor(through/(n*M))*n*M&&[-1,0,1].includes(f.dir))frames[n]={end:f.end,dir:f.dir,buyShare:null};}
 return {symbol,at,live:{time:through},closedBars:bs,mtf:{frames,liveDirection:null},sessionPreference:'UNKNOWN'};
}
export function createBingxPaper(storage){
 const snapshots=new Map(),lifecycle=new Map();
 function read(symbol){
  if(lifecycle.has(symbol))return lifecycle.get(symbol);
  try{const raw=storage?.getItem(KEY+symbol);if(!raw||raw.length>20000)return null;const p=JSON.parse(raw);
   if(p?.policy==='dynamic-lifecycle-v1'&&p.symbol===symbol&&p.notTrade===true&&p.tradeReady===false&&Number.isSafeInteger(p.lastSlot))return p;
  }catch{}
  return null;
 }
 return {
  update(packet,symbol,now=Date.now()){
   const row=paperRow(packet,symbol,now);if(!row)return false;
   const prior=read(symbol);
   if(prior&&prior.lastSlot>row.live.time)return false;
   const s=prior&&prior.lastSlot===row.live.time?{...prior,observedAt:row.at}:stepDynamicLifecycle(prior,row,now,{aggregate:aggregateBingxPaper});
   if(!s.available)return false;
   lifecycle.set(symbol,s);snapshots.set(symbol,row);
   try{storage?.setItem(KEY+symbol,JSON.stringify(s));}catch{}
   return true;
  },
  view(symbol,now=Date.now()){
   const row=snapshots.get(symbol),s=read(symbol);
   if(!row||!s||now-row.at>TTL)return null;
   try{return dynamicLifecycleView(s,row,now);}catch{return null;}
  }
 };
}
