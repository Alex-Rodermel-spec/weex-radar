// Read-only WEDGE observer. Reuse original #282 causal pattern rules.
import {contiguousTail,memoryGroup} from '../memory-universe.mjs';
import {newsContext} from './wedge-study.mjs';
import {patternSnapshot} from './pattern-confluence.mjs';
import {fibAgreement} from './fib-context.mjs';
import {timingExitPaths} from './scenario-timing-exit.mjs';
import {scenarioAggregate} from './video-scenario-study.mjs';
const M=60000,COST=26;
const pos=x=>Number.isFinite(x)&&x>0;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
export const wedgeSnapshot=(rows,duration)=>patternSnapshot(rows,duration);
export function stepWedgeMemory(prior,row,now){
 const slot=row.live?.time,frames={},triangles={},early={},pending=[],outcomes=[],seen=new Set(prior?.seen??[]);
 const by=new Map();for(const b of row.closedBars??[]){if(by.has(b.t))by.set(b.t,null);else by.set(b.t,b)}
 for(const p of prior?.pending??[]){
  if(p.symbol!==row.symbol||!Number.isSafeInteger(p.entryAt)||slot-p.entryAt>90*M)continue;
  if(slot<p.entryAt+30*M){pending.push(p);continue}
  const a=Array.from({length:30},(_,i)=>by.get(p.entryAt+i*M));
  if(!a.every((b,i)=>valid(b,p.entryAt+i*M))){outcomes.push({id:p.id,status:'MISSING_PATH'});continue}
  outcomes.push({id:p.id,status:'MEASURED',minutes:p.minutes,kind:p.kind,choch:p.choch,pressure:p.pressure,scenarioAligned:p.scenarioAligned,news:p.news,model:p.model??'WEDGE_LEGACY',fib:p.fib??null,book:p.book??null,acceleration:p.acceleration??null,timingExit:p.plan?timingExitPaths({d:p.d,stop:p.plan.stop,target:p.plan.target,first:p.entryAt},a):null,netBps:Object.fromEntries([5,15,30].map(h=>[h,10000*p.d*(a[h-1].c/a[0].o-1)-COST]))});
 }
 for(const n of [3,5,15]){
  const source=n===15&&row.fifteen?.length>=41?row.fifteen:row.closedBars??[],src=n===15&&source===row.fifteen?15:1;
  const aggregated=scenarioAggregate(source,src,n,slot),segment=memoryGroup(row.symbol)==='CRYPTO'?aggregated:contiguousTail(aggregated,n*M);
  const bars=segment.map(b=>({time:b.t,open:b.o,high:b.h,low:b.l,close:b.c,volume:b.v,takerBuyVolume:b.b}));
  const fresh=bars.at(-1)?.time+n*M===Math.floor(slot/(n*M))*n*M;
  for(const [model,store,options] of [['WEDGE',frames,{}],['TRIANGLE',triangles,{kind:'triangle'}],['EARLY_WEDGE',early,{right:1}]]){
   const snap=fresh?patternSnapshot(bars,n*M,options):{state:'UNAVAILABLE',pattern:null,break:null,notTrade:true};
   store[n]=snap;
   const hit=snap.break;
   if(!hit||hit.confirmedAt!==slot||!Number.isSafeInteger(now)||now<slot||now-row.at>10000||now>=slot+M)continue;
   const id=[row.symbol,n,model,hit.id].join(':');if(seen.has(id))continue;seen.add(id);
   const s=row.scenario,scenarioAligned=s?.stage==='BREAK_OBSERVED'&&s.state?.d===hit.d;
   const entryAt=Math.ceil(now/M)*M+M,plan=pos(hit.stop)&&pos(hit.target)&&hit.d*(hit.price-hit.stop)>0&&hit.d*(hit.target-hit.price)>0?{stop:hit.stop,target:hit.target}:null;
   pending.push({id,symbol:row.symbol,minutes:n,kind:hit.kind,model,d:hit.d,entryAt,choch:hit.choch,pressure:hit.pressure,scenarioAligned,news:newsContext(null,row.symbol,now).state,fib:fibAgreement(row.fib,hit.d,slot),book:Number.isFinite(row.book?.bidShare)?(hit.d===1?row.book.bidShare>=60:row.book.bidShare<=40):null,acceleration:row.core?.acceleration?.state??null,plan});
  }
 }
 return {policy:'wedge-memory-v1',frames,triangles,early,pending:pending.slice(-48),seen:[...seen].slice(-120),outcomes,notTrade:true,ordersSent:0};
}
