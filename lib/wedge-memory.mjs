// Read-only WEDGE observer. Reuse original #282 causal pattern rules.
import {adaptiveMarketStructure,causalMarketStructure} from '../desktop-overlays.mjs';
import {detectWedge,wedgeBreak,newsContext} from './wedge-study.mjs';
import {scenarioAggregate} from './video-scenario-study.mjs';
const M=60000,COST=26;
const pos=x=>Number.isFinite(x)&&x>0;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
export function wedgeSnapshot(rows,duration){
 const base={state:'UNAVAILABLE',pattern:null,break:null,notTrade:true};
 if(!Array.isArray(rows)||rows.length<41||!Number.isSafeInteger(duration)||duration<=0)return base;
 const a=rows.slice(-121),last=a.at(-1),at=last.time+duration;
 if(!a.every((b,i)=>Number.isSafeInteger(b.time)&&(!i||b.time===a[i-1].time+duration)&&[b.open,b.high,b.low,b.close].every(pos)&&b.high>=Math.max(b.open,b.close,b.low)&&b.low<=Math.min(b.open,b.close)))return base;
 const before=adaptiveMarketStructure(a.slice(0,-1),duration),current=adaptiveMarketStructure(a,duration);
 const w=detectWedge(before.points,last.time,duration),p=detectWedge(current.points,at,duration);
 const id=x=>[x.kind,...x.pivotTimes].join(':');
 const pattern=p?{...p,id:id(p)}:null;
 let hit=null;
 if(w&&wedgeBreak(w,{t:last.time,o:last.open,c:last.close},at,duration)){
  const side=w.d===1?'LONG':'SHORT',fixed=causalMarketStructure(a,duration);
  const choch=z=>z.breaks.some(e=>e.confirmedAt===at&&e.type==='CHoCH'&&e.direction===side);
  const buy=Number.isFinite(last.takerBuyVolume)&&last.volume>0?last.takerBuyVolume/last.volume:null;
  hit={...w,id:id(w),confirmedAt:at,price:last.close,choch:choch(current),fixedChoch:choch(fixed),pressure:buy===null?null:w.d===1?buy>=.55:buy<=.45};
 }
 return {state:hit?'BREAK_OBSERVED':pattern?'FORMING':'NO_PATTERN',pattern,break:hit,notTrade:true};
}
export function stepWedgeMemory(prior,row,now){
 const slot=row.live?.time,frames={},pending=[],outcomes=[],seen=new Set(prior?.seen??[]);
 const by=new Map();for(const b of row.closedBars??[]){if(by.has(b.t))by.set(b.t,null);else by.set(b.t,b)}
 for(const p of prior?.pending??[]){
  if(p.symbol!==row.symbol||!Number.isSafeInteger(p.entryAt)||slot-p.entryAt>90*M)continue;
  if(slot<p.entryAt+30*M){pending.push(p);continue}
  const a=Array.from({length:30},(_,i)=>by.get(p.entryAt+i*M));
  if(!a.every((b,i)=>valid(b,p.entryAt+i*M))){outcomes.push({id:p.id,status:'MISSING_PATH'});continue}
  outcomes.push({id:p.id,status:'MEASURED',minutes:p.minutes,kind:p.kind,choch:p.choch,pressure:p.pressure,scenarioAligned:p.scenarioAligned,news:p.news,netBps:Object.fromEntries([5,15,30].map(h=>[h,10000*p.d*(a[h-1].c/a[0].o-1)-COST]))});
 }
 for(const n of [3,5,15]){
  const bars=scenarioAggregate(row.closedBars??[],1,n,slot).map(b=>({time:b.t,open:b.o,high:b.h,low:b.l,close:b.c,volume:b.v,takerBuyVolume:b.b}));
  const snap=wedgeSnapshot(bars,n*M);
  if(bars.at(-1)?.time+n*M!==Math.floor(slot/(n*M))*n*M){frames[n]={state:'UNAVAILABLE',pattern:null,break:null,notTrade:true};continue}
  const hit=snap.break;
  frames[n]=snap;
  if(!hit||hit.confirmedAt!==slot||!Number.isSafeInteger(now)||now<slot||now-row.at>10000||now>=slot+M)continue;
  const id=[row.symbol,n,hit.id].join(':');if(seen.has(id))continue;seen.add(id);
  const s=row.scenario,scenarioAligned=s?.stage==='BREAK_OBSERVED'&&s.state?.d===hit.d;
  const entryAt=Math.ceil(now/M)*M+M;
  pending.push({id,symbol:row.symbol,minutes:n,kind:hit.kind,d:hit.d,entryAt,choch:hit.choch,pressure:hit.pressure,scenarioAligned,news:newsContext(null,row.symbol,now).state});
 }
 return {policy:'wedge-memory-v1',frames,pending:pending.slice(-24),seen:[...seen].slice(-60),outcomes,notTrade:true,ordersSent:0};
}
