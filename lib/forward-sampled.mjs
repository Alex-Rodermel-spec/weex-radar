// Prospective sampled shadow experiment. No account data, writes, alerts or orders.
import {freezeScenario,scenarioAggregate,localStructureBreak,nativeTrend} from './video-scenario-study.mjs';
const M=60000,H=60*M,COST=26;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(x=>Number.isFinite(x)&&x>0)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
export function forwardSnapshot(one,higher,day,week,now){
 const at=one.at(-1)?.t+M,anchor=Math.floor(at/H)*H;
 const entryAt=Math.ceil(now/(5*M))*5*M+5*M;
 const base={policy:'forward-sampled-v1',observedAt:now,closedAt:at,anchor,entryAt,exitAt:entryAt+H,notTrade:true,ordersSent:0};
 if(!Number.isSafeInteger(at)||at>now||now-at>90000||at-anchor<2*M||at-anchor>45*M)return {...base,state:'NO_FRESH_WINDOW',arms:{B:null,C:null,D:null,E:null}};
 const bars=one.filter(b=>b.t>=anchor&&b.t<at);
 if(bars.length!==(at-anchor)/M||!bars.every((b,i)=>valid(b,anchor+i*M)))return {...base,state:'MISSING_PATH',arms:{B:null,C:null,D:null,E:null}};
 const frame3=scenarioAggregate(one,1,3,at),frame5=scenarioAggregate(one,1,5,at);
 const daily=nativeTrend(day,1440,anchor),weekly=nativeTrend(week,10080,anchor);
 const observed=[];
 for(const tf of [60,240]){
  const s=freezeScenario(higher[tf]??[],anchor,tf);if(!s)continue;
  const span=s.extreme-s.origin;
  const zones=[['FIB',s.fib],['SHALLOW',[s.extreme-.382*span,s.extreme-.236*span].sort((a,b)=>a-b)],['RETEST',s.retest]];
  for(const [zone,z] of zones){
   const d=s.d;let approached=d===1?bars[0].o>z[1]:bars[0].o<z[0],touch=null,b=null,c=null,invalid=false;
   for(const q of bars){
    const end=q.t+M;if(d*((d===1?q.l:q.h)-s.origin)<=0){invalid=true;break;}
    if(touch===null&&approached&&q.l<=z[1]&&q.h>=z[0])touch=end;
    if(touch===null){if(d===1?q.c>z[1]:q.c<z[0])approached=true;continue;}
    if(end<=touch)continue;
    if(!b&&end%(3*M)===0)b=localStructureBreak(frame3,3,end,d,2);
    if(!c&&end%(5*M)===0)c=localStructureBreak(frame5,5,end,d,1);
   }
   if(invalid||touch===null)continue;
   const fresh=x=>x&&at-x.at<=5*M;
   const hit=(x)=>({direction:d===1?'LONG':'SHORT',tf,zone,touchAt:touch,triggerAt:x.at,level:x.level,reference:bars.at(-1).c,origin:s.origin,day:daily?.direction??null,week:weekly?.direction??null});
   if(fresh(b))observed.push({arm:'B',...hit(b)});
   if(fresh(c))observed.push({arm:'C',...hit(c)});
   if(b&&c&&Math.abs(b.at-c.at)<=15*M&&(fresh(b)||fresh(c)))observed.push({arm:'D',...hit(b.at>=c.at?b:c)});
   if(daily?.direction===d&&weekly?.direction===d){
    const x=[b,c].filter(fresh).sort((a,b)=>a.at-b.at)[0];if(x)observed.push({arm:'E',...hit(x)});
   }
  }
 }
 const arms={};for(const k of ['B','C','D','E']){
  const list=observed.filter(x=>x.arm===k).sort((a,b)=>a.triggerAt-b.triggerAt||a.tf-b.tf||a.zone.localeCompare(b.zone));
  arms[k]=new Set(list.map(x=>x.direction)).size===1?list[0]:null;
 }
 return {...base,state:'OBSERVED',contexts:{daily:daily?.direction??null,weekly:weekly?.direction??null},arms,notTrade:true};
}
export function forwardOutcome(one,entryAt,now){
 if(!Number.isSafeInteger(entryAt)||entryAt%M||entryAt>now)return {state:'PENDING'};
 const map=new Map(one.map(b=>[b.t,b])),entry=map.get(entryAt);
 if(!valid(entry,entryAt))return {state:'NO_ENTRY_BAR'};
 const horizons={};
 for(const n of [5,15,30,60,120,240]){
  if(now<entryAt+n*M){horizons[n]={state:'PENDING'};continue;}
  const path=Array.from({length:n},(_,i)=>map.get(entryAt+i*M));
  if(!path.every((b,i)=>valid(b,entryAt+i*M))){horizons[n]={state:'MISSING'};continue;}
  const move=10000*(path.at(-1).c/entry.o-1),up=10000*(Math.max(...path.map(b=>b.h))/entry.o-1),down=10000*(Math.min(...path.map(b=>b.l))/entry.o-1);
  horizons[n]={state:'MEASURED',exit:path.at(-1).c,LONG:{netBps:move-COST,mfeBps:Math.max(0,up),maeBps:Math.max(0,-down)},SHORT:{netBps:-move-COST,mfeBps:Math.max(0,-down),maeBps:Math.max(0,up)}};
 }
 return {state:'OBSERVED',entryAt,entry:entry.o,costBps:COST,horizons,notTrade:true};
}
