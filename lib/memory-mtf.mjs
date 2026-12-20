// Multi-timeframe SHADOW filter. No live gate, orders or notification changes.
const M=60000, pos=x=>Number.isFinite(x)&&x>0, num=x=>typeof x==='number'||typeof x==='string'&&x.trim()!==''?Number(x):NaN;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c)&&Number.isFinite(b.v)&&b.v>=0&&Number.isFinite(b.b)&&b.b>=0&&b.b<=b.v;
const bps=(a,b)=>10000*(a/b-1);
export function closedNative(raw,minutes,at){
 const d=minutes*M;if(!Array.isArray(raw)||raw.length>200)return [];
 const map=new Map(),seen=new Set();
 for(const r of raw){if(!Array.isArray(r)||r.length<10)continue;const [t,o,h,l,c,v,e,,,b]=r.map(num);if(!Number.isSafeInteger(t)||t<=0||t%d||t+d>at||![t+d,t+d-1].includes(e))continue;if(seen.has(t)){map.delete(t);continue}seen.add(t);const q={t,o,h,l,c,v,b};if(valid(q,t))map.set(t,q);}
 return [...map.values()].sort((a,b)=>a.t-b.t);
}
export function aggregateClosed(bars,source,target,at,count=4,{priceOnly=false}={}){
 if(target%source||!Number.isSafeInteger(at))return null;
 const d=target*M,s=source*M,end=Math.floor(at/d)*d,map=new Map();
 for(const b of bars??[]){if(map.has(b.t)){map.set(b.t,null);continue}map.set(b.t,b)}
 const result=[];
 for(let t=end-count*d;t<end;t+=d){const a=[];for(let u=t;u<t+d;u+=s){const b=map.get(u);if(priceOnly?!(b?.t===u&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h)):!valid(b,u))return null;a.push(b)}result.push({t,o:a[0].o,h:Math.max(...a.map(b=>b.h)),l:Math.min(...a.map(b=>b.l)),c:a.at(-1).c,...(priceOnly?{}:{v:a.reduce((z,b)=>z+b.v,0),b:a.reduce((z,b)=>z+b.b,0)})})}
 return result;
}
function describe(bars,minutes,at){
 if(!bars)return null;
 const a=bars.at(-1),p=bars.at(-2),prior=bars.slice(0,-1),avg=prior.reduce((s,b)=>s+b.v,0)/prior.length;
 const move=bps(a.c,bars[0].o),lastMove=bps(a.c,a.o),prevMove=bps(p.c,p.o);
 const scale=prior.reduce((s,b)=>s+bps(b.h,b.l),0)/prior.length;
 const threshold=Math.max(5,scale*.35),dir=move>=threshold?1:move<=-threshold?-1:0;
 const share=a.v>0?100*a.b/a.v:null,pressure=share===null?0:share>=55?1:share<=45?-1:0;
 const hi=Math.max(...prior.map(b=>b.h)),lo=Math.min(...prior.map(b=>b.l));
 return {minutes,end:a.t+minutes*M,ageMs:at-(a.t+minutes*M),dir,moveBps:move,lastMoveBps:lastMove,previousMoveBps:prevMove,pressure,buyShare:share,volumeRatio:avg>0?a.v/avg:null,breakout:a.c>hi?1:a.c<lo?-1:0,high:hi,low:lo};
}
export function higherContext(bars,at){
 const frames={};for(const n of [15,30,60,240])frames[n]=describe(aggregateClosed(bars,15,n,at),n,at);
 return Object.values(frames).every(Boolean)?{asOf:Math.floor(at/(15*M))*15*M,frames}:null;
}
export function freshHigher(cache,at){
 return !!(cache&&cache.asOf===Math.floor(at/(15*M))*15*M&&[15,30,60,240].every(n=>{const f=cache.frames?.[n];return f&&f.minutes===n&&f.end===Math.floor(at/(n*M))*n*M&&[-1,0,1].includes(f.dir)}));
}
export function mtfFilter(row,bars,higher){
 const at=row.live.time,frames={};for(const n of [1,3,5])frames[n]=describe(aggregateClosed(bars,1,n,at),n,at);
 const base={policy:'mtf-shadow-v1',asOf:at,frames,decision:'NO_ENTRY',tradeReady:false,notTrade:true,arms:null};
 if(!Object.values(frames).every(Boolean)||!freshHigher(higher,at))return {...base,reason:'MISSING_TIMEFRAME'};
 for(const n of [15,30,60,240])frames[n]={...higher.frames[n],ageMs:at-higher.frames[n].end};
 const g=frames[240].dir,h=frames[60].dir,structure=frames[30].dir,phase=frames[15].dir,setup=frames[5].dir;
 const context=h||g||structure,regime=g&&h&&g!==h?'HIGHER_CONFLICT':context&&phase===-context?'PULLBACK_CANDIDATE':context&&phase===context?'ALIGNED_CONTEXT':'MIXED_CONTEXT';
 const liveBuy=row.live.volume>0?100*row.live.takerBuyVolume/row.live.volume:null;
 const liveMove=bps(row.live.close,row.live.open),liveDirection=liveBuy!==null&&liveBuy>=55&&liveMove>=0?1:liveBuy!==null&&liveBuy<=45&&liveMove<=0?-1:0;
 // Same anchor / same fill / same hold: compare trigger lengths independently.
 // Context is a separate optional filter, not an all-timeframe conjunction.
 const trigger=n=>{const f=frames[n];return f.lastMoveBps>=5&&f.pressure===1?1:f.lastMoveBps<=-5&&f.pressure===-1?-1:0};
 const arms={};for(const n of [1,3,5]){const d=trigger(n);arms['trigger'+n]=d;arms['context'+n]=d&&context===d?d:0;arms['contextLive'+n]=arms['context'+n]&&liveDirection===d?d:0;}
 // Separate hierarchical arm: older conflict is context, not a veto.
 // For an ongoing pullback, the 5m candle must show weakening opposition;
 // 30m structure may be neutral or aligned; 1m pressure adds timing.
 for(const n of [1,3,5]){
  const d=arms['contextLive'+n],five=frames[5];
  const phaseOk=d&&((phase===d&&setup===d)||(phase===-d&&d*(five.lastMoveBps-five.previousMoveBps)>0));
  arms['hierarchy'+n]=phaseOk&&(!structure||structure===d)&&frames[1].pressure===d?d:0;
 }
 const d=arms.contextLive3;
 return {...base,regime,context,structure,phase,setup,liveDirection,arms,decision:d===1?'LONG_WATCH':d===-1?'SHORT_WATCH':'NO_ENTRY',reason:'SHADOW_ONLY'};
}

