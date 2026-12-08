// Video-inspired, predeclared research proxy. No claim to reproduce trader's private settings.
const M=60000,COST=26,finite=Number.isFinite,positive=x=>finite(x)&&x>0;
const num=x=>typeof x==='number'||typeof x==='string'&&x.trim()?Number(x):NaN;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(positive)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c)&&finite(b.v)&&b.v>=0&&finite(b.b)&&b.b>=0&&b.b<=b.v;
export function scenarioNative(raw,minutes,now){
 if(!Array.isArray(raw)||raw.length>1000)return [];
 const d=minutes*M,map=new Map(),seen=new Set();
 for(const r of raw){if(!Array.isArray(r)||r.length<10)continue;const [t,o,h,l,c,v,e,,,b]=r.map(num);if(!Number.isSafeInteger(t)||t<=0||t%d||t+d>now||![t+d,t+d-1].includes(e))continue;if(seen.has(t)){map.delete(t);continue}seen.add(t);const q={t,o,h,l,c,v,b};if(valid(q,t))map.set(t,q);}
 return [...map.values()].sort((a,b)=>a.t-b.t);
}
export function scenarioAggregate(bars,source,target,at){
 const s=source*M,d=target*M;if(target%source||!bars.length)return [];
 const map=new Map(bars.map(b=>[b.t,b])),out=[];
 for(let t=Math.ceil(bars[0].t/d)*d;t+d<=Math.min(at,bars.at(-1).t+s);t+=d){
  const a=[];for(let u=t;u<t+d;u+=s){const b=map.get(u);if(!valid(b,u))break;a.push(b)}
  if(a.length!==target/source)continue;
  out.push({t,o:a[0].o,h:Math.max(...a.map(b=>b.h)),l:Math.min(...a.map(b=>b.l)),c:a.at(-1).c,v:a.reduce((z,b)=>z+b.v,0),b:a.reduce((z,b)=>z+b.b,0)});
 }return out;
}
// Strict pivots need two completed bars on each side. Confirmation is at t+3*d.
export function scenarioPivots(bars,minutes,at,right=2){
 if(![1,2].includes(right))throw Error('UNSUPPORTED_PIVOT');
 const d=minutes*M,out=[];
 for(let i=2;i+right<bars.length;i++){
  const a=bars.slice(i-2,i+right+1),p=a[2],known=p.t+(right+1)*d;
  if(known>at||!a.every((b,j)=>valid(b,p.t+(j-2)*d)))continue;
  if(a.every((b,j)=>j===2||b.h<p.h))out.push({kind:'H',t:p.t,price:p.h,confirmedAt:known});
  if(a.every((b,j)=>j===2||b.l>p.l))out.push({kind:'L',t:p.t,price:p.l,confirmedAt:known});
 }return out;
}
export function freezeScenario(higher,at,minutes=240){
 if(![1,3,5,15,30,60,240].includes(minutes))return null;
 const dt=minutes*M,h=higher.filter(b=>b.t+dt<=at);if(h.length<12||h.at(-1).t+dt!==Math.floor(at/dt)*dt||!h.every((b,i)=>!i||b.t===h[i-1].t+dt))return null;
 const p=scenarioPivots(h,minutes,at),high=p.filter(x=>x.kind==='H').slice(-2),low=p.filter(x=>x.kind==='L').slice(-2);
 if(high.length!==2||low.length!==2)return null;
 const d=high[1].price>high[0].price&&low[1].price>low[0].price?1:high[1].price<high[0].price&&low[1].price<low[0].price?-1:0;
 if(!d)return null;
 const top=d===1?high[1]:low[1],old=d===1?high[0]:low[0];
 const origin=p.filter(x=>x.kind===(d===1?'L':'H')&&x.t<top.t).at(-1);
 if(!origin)return null;
 const span=d*(top.price-origin.price);if(!positive(span))return null;
 const a=top.price-d*.618*span,b=top.price-d*.382*span;
 const retestTol=old.price*.0015;
 return {at,d,origin:origin.price,extreme:top.price,fib:[Math.min(a,b),Math.max(a,b)],retest:[old.price-retestTol,old.price+retestTol],confirmedAt:Math.max(...high.map(x=>x.confirmedAt),...low.map(x=>x.confirmedAt),origin.confirmedAt)};
}
const intersects=(b,z)=>b.l<=z[1]&&b.h>=z[0];
const move=(a,b)=>10000*(a/b-1);
export function doubleBreak(bars,minutes,at,touch,d){
 const dt=minutes*M,closed=bars.filter(b=>b.t+dt<=at&&b.t>=touch-dt);
 const p=scenarioPivots(closed,minutes,at),kind=d===1?'L':'H',l=p.filter(x=>x.kind===kind&&x.t>=touch-dt);
 if(l.length<2)return null;
 const [a,b]=l.slice(-2);if(b.t-a.t<2*dt||Math.abs(move(a.price,b.price))>20)return null;
 const between=closed.filter(q=>q.t>a.t&&q.t<b.t);if(!between.length)return null;
 const neck=d===1?Math.max(...between.map(q=>q.h)):Math.min(...between.map(q=>q.l));
 if(d*move(neck,b.price)<10)return null;
 const last=closed.at(-1),prev=closed.at(-2);
 if(!last||!prev||last.t+dt!==at||last.t< b.confirmedAt-dt||d*(last.c-neck)<=0||d*(prev.c-neck)>0)return null;
 return {at,neck,first:a.price,second:b.price,confirmedAt:b.confirmedAt,pressure:last.v>0?100*last.b/last.v:null};
}
export function replayScenario(one,fifteen,{source=1,hold=60,wait=45}={}){
 if(![[1,60,45],[1,240,180],[5,240,180]].some(x=>x[0]===source&&x[1]===hold&&x[2]===wait))throw Error('UNSUPPORTED_PROTOCOL');
 const triggers=[3,5,15].filter(n=>n%source===0),frames=Object.fromEntries(triggers.map(n=>[n,scenarioAggregate(one,source,n,Infinity)])),higher=scenarioAggregate(fifteen,15,240,Infinity);
 // Infinity in aggregation is bounded by the last supplied closed source candle.
 const map=new Map(one.map(b=>[b.t,b])),out=[],names=['trend','fibTouch','retestTouch',...triggers.flatMap(n=>['fibBreak'+n,'retestBreak'+n,'fibBreak'+n+'Pressure'])];
 for(const b of one){
  const at=b.t;if(at%(hold*M))continue;
  const exitAt=at+hold*M,path=Array.from({length:hold/source},(_,i)=>map.get(at+i*source*M));if(!path.every((q,i)=>valid(q,at+i*source*M)))continue;
  const s=freezeScenario(higher,at);if(!s)continue;
  const d=s.d,entries={trend:at+source*M},touches={};
  // Avoid counting an immediate touch from the wrong side of a zone as a pullback.
  const approached=Object.fromEntries(['fib','retest'].map(z=>[z,d===1?b.o>s[z][1]:b.o<s[z][0]]));
  for(let i=0;i<wait/source;i++){
   const q=path[i],end=q.t+source*M;
   if(d*( (d===1?q.l:q.h)-s.origin)<=0)break;
   for(const zone of ['fib','retest']){
    if(!touches[zone]&&approached[zone]&&intersects(q,s[zone])){touches[zone]=end;entries[zone+'Touch']=end+source*M;}
    if(!touches[zone]){if(d===1?q.c>s[zone][1]:q.c<s[zone][0])approached[zone]=true;continue;}
    for(const n of triggers){
     const key=zone+'Break'+n;if(entries[key]||end%(n*M))continue;
     const hit=doubleBreak(frames[n],n,end,touches[zone],d);
     if(!hit)continue;entries[key]=end+source*M;
     if(zone==='fib'&&hit.pressure!==null&&(d===1?hit.pressure>=55:hit.pressure<=45))entries[key+'Pressure']=end+source*M;
    }
   }
  }
  const arms={};for(const k of names){const t=entries[k],entry=map.get(t);arms[k]=entry&&t<exitAt?{net:d*move(path.at(-1).c,entry.o)-COST,delay:(t-at)/M}:null;}
  out.push({at,d,arms});
 }
 const cutoff=one[Math.floor(one.length*.6)]?.t??Infinity;
 const panel=rs=>({anchors:rs.length,models:Object.fromEntries(names.map(k=>{const a=rs.map(r=>r.arms[k]).filter(Boolean),n=a.length,total=a.reduce((s,r)=>s+r.net,0);return [k,{n,positive:a.filter(r=>r.net>0).length,sumNetBps:total,meanTradeBps:n?total/n:null,meanAnchorBps:rs.length?total/rs.length:null,delayMinutes:n?a.reduce((s,r)=>s+r.delay,0)/n:null}]}))});
 return {policy:'video-scenario-fixed-v1',sourceMinutes:source,holdMinutes:hold,waitMinutes:wait,lagMinutes:source,costProxyBps:COST,all:panel(out),training:panel(out.filter(r=>r.at+hold*M<=cutoff)),holdout:panel(out.filter(r=>r.at>=cutoff)),noOrders:true,readyForPromotion:false};
}

// D1/W1 context: accept the exchange's native weekly alignment, not an
// invented epoch-aligned week. Missing/stale data is UNKNOWN, never neutral.
export function nativeTrend(raw,minutes,at){
 if(!Array.isArray(raw))return null;
 const dt=minutes*M,seen=new Set(),map=new Map();
 for(const r of raw){
  if(!Array.isArray(r)||r.length<7)continue;
  const [t,o,h,l,c,v,e]=r.slice(0,7).map(num);
  if(!Number.isSafeInteger(t)||t<=0||t+dt>at||![t+dt,t+dt-1].includes(e)||![o,h,l,c].every(positive)||h<Math.max(o,l,c)||l>Math.min(o,h,c)||!finite(v)||v<0)continue;
  if(seen.has(t)){map.delete(t);continue;}seen.add(t);map.set(t,{t,o,h,l,c});
 }
 const a=[...map.values()].sort((x,y)=>x.t-y.t).slice(-4);
 if(a.length!==4||a.some((x,i)=>i&&x.t!==a[i-1].t+dt)||at-(a.at(-1).t+dt)>=dt)return null;
 const m=move(a.at(-1).c,a[0].o),threshold=Math.max(5,.35*a.slice(0,3).reduce((s,x)=>s+move(x.h,x.l),0)/3);
 return {direction:m>=threshold?1:m<=-threshold?-1:0,asOf:a.at(-1).t+dt,moveBps:m};
}
export function localStructureBreak(bars,minutes,at,d,right=2){
 const dt=minutes*M,a=bars.filter(b=>b.t+dt<=at).slice(-60);
 if(a.length<12||a.at(-1).t+dt!==at||!a.every((b,i)=>valid(b,a[0].t+i*dt)))return null;
 // Levels must have been known before the crossing candle started.
 const p=scenarioPivots(a,minutes,at-dt,right),h=p.filter(x=>x.kind==='H').slice(-2),l=p.filter(x=>x.kind==='L').slice(-2);
 if(h.length!==2||l.length!==2||d*(h[1].price-h[0].price)>=0||d*(l[1].price-l[0].price)>=0)return null;
 const pivot=(d===1?h:l)[1],last=a.at(-1),prev=a.at(-2);
 if(d*(last.c-pivot.price)<=0||d*(prev.c-pivot.price)>0)return null;
 return {at,level:pivot.price,pivotKnownAt:pivot.confirmedAt,pressure:last.v>0?last.b/last.v:null};
}
export function replayStructureTiming(one,higher,rawDay,rawWeek,{hold=60,wait=45}={}){
 if(hold!==60||wait!==45)throw Error('UNSUPPORTED_PROTOCOL');
 const frames=Object.fromEntries([1,3,5].map(n=>[n,scenarioAggregate(one,1,n,Infinity)])),map=new Map(one.map(b=>[b.t,b]));
 const names=['TOUCH','FLOW',...[1,3,5].flatMap(n=>['RANGE_'+n,'CHOCH_1_'+n,'CHOCH_2_'+n,'CHOCH_1_FLOW_'+n,'CHOCH_2_FLOW_'+n])];
 const rows=[],contextCounts={dayKnown:0,weekKnown:0,bothKnown:0},diagnostics={eligibleWindows:0,contexts:0,touches:0,invalidatedBeforeTouch:0,invalidatedAfterTouch:0};
 for(const start of one){
  const at=start.t;if(at%(hold*M))continue;
  const path=Array.from({length:hold},(_,i)=>map.get(at+i*M));
  if(!path.every((b,i)=>valid(b,at+i*M)))continue;diagnostics.eligibleWindows++;
  for(const tf of [60,240]){
   const s=freezeScenario(higher[tf]??[],at,tf);if(!s)continue;diagnostics.contexts++;
   const day=nativeTrend(rawDay,1440,at),week=nativeTrend(rawWeek,10080,at);
   const d=s.d,aligned=c=>c?c.direction===d?'ALIGNED':c.direction===-d?'OPPOSED':'NEUTRAL':'UNKNOWN';
   for(const [zone,z] of [['FIB',s.fib],['SHALLOW',[s.extreme-d*.382*d*(s.extreme-s.origin),s.extreme-d*.236*d*(s.extreme-s.origin)].sort((a,b)=>a-b)],['RETEST',s.retest]]){
    let approached=d===1?start.o>z[1]:start.o<z[0],touch=null,invalidAt=null;
    const entries={},observe=(key,end)=>{if(entries[key]==null)entries[key]=end+M;};
    for(let i=0;i<wait;i++){
     const b=path[i],end=b.t+M;
     if(d*((d===1?b.l:b.h)-s.origin)<=0){invalidAt=end;diagnostics[touch===null?'invalidatedBeforeTouch':'invalidatedAfterTouch']++;break;}
     if(touch===null&&approached&&intersects(b,z)){touch=end;observe('TOUCH',end);}
     if(touch===null){if(d===1?b.c>z[1]:b.c<z[0])approached=true;continue;}
     if(end<=touch)continue;
     const flow=b.v>0&&(d===1?b.b/b.v>=.55:b.b/b.v<=.45);
     if(flow&&d*(b.c-b.o)>0)observe('FLOW',end);
     for(const n of [1,3,5]){
      if(end%(n*M))continue;
      const a=frames[n].filter(q=>q.t+n*M<=end).slice(-5),last=a.at(-1),prior=a.slice(0,-1);
      if(a.length===5&&last.t+n*M===end&&a.every((q,j)=>q.t===a[0].t+j*n*M)){
       const level=d===1?Math.max(...prior.map(q=>q.h)):Math.min(...prior.map(q=>q.l));
       if(d*(last.c-level)>0&&d*(last.o-level)<=0)observe('RANGE_'+n,end);
      }
      for(const right of [1,2]){
       const hit=localStructureBreak(frames[n],n,end,d,right);if(!hit)continue;
       const key='CHOCH_'+right+'_'+n,first=entries[key]==null;
       observe(key,end);
       // Pressure comparison uses the exact same first trigger, not a later cherry-picked entry.
       if(first&&hit.pressure!==null&&(d===1?hit.pressure>=.55:hit.pressure<=.45))observe('CHOCH_'+right+'_FLOW_'+n,end);
      }
     }
    }
    if(touch===null)continue;diagnostics.touches++;
    if(day)contextCounts.dayKnown++;if(week)contextCounts.weekKnown++;if(day&&week)contextCounts.bothKnown++;
    const arms={};
    for(const key of names){
     const t=entries[key],entry=map.get(t);
     // No fill if invalidation already observed, or if entry opens past origin.
     const ok=entry&&t<at+hold*M&&(invalidAt===null||t<invalidAt)&&d*(entry.o-s.origin)>0;
     arms[key]=ok?{net:d*move(path.at(-1).c,entry.o)-COST,delay:(t-touch)/M}:null;
    }
    rows.push({at,tf,zone,d,day:aligned(day),week:aligned(week),arms});
   }
  }
 }
 const panel=rs=>({anchors:rs.length,models:Object.fromEntries(names.map(k=>{const a=rs.map(r=>r.arms[k]).filter(Boolean),n=a.length,sum=a.reduce((s,x)=>s+x.net,0);return [k,{entered:n,positive:a.filter(x=>x.net>0).length,meanNetBps:n?sum/n:null,meanAnchorBps:rs.length?sum/rs.length:null,delayMinutes:n?a.reduce((s,x)=>s+x.delay,0)/n:null,stressMeanBps:n?sum/n-10:null}]}))});
 const groups={};for(const tf of [60,240])for(const zone of ['FIB','SHALLOW','RETEST']){
  const a=rows.filter(r=>r.tf===tf&&r.zone===zone),known=a.filter(r=>r.day!=='UNKNOWN'&&r.week!=='UNKNOWN');
  groups[tf+'_'+zone]={all:panel(a),sameKnownCohort:{baseline:panel(known),dayAligned:panel(known.map(r=>r.day==='ALIGNED'?r:{...r,arms:{}})),dayWeekAligned:panel(known.map(r=>r.day==='ALIGNED'&&r.week==='ALIGNED'?r:{...r,arms:{}}))},day:Object.fromEntries(['ALIGNED','OPPOSED','NEUTRAL','UNKNOWN'].map(k=>[k,panel(a.filter(r=>r.day===k))]))};
 }
 return {policy:'structure-timing-shadow-v1',costBps:COST,holdMinutes:hold,waitMinutes:wait,lagMinutes:1,diagnostics,contextCounts,groups,notTrade:true,readyForPromotion:false,limitations:'Historical common-calendar close, overlapping zone hypotheses; no stop, funding, actual fills, order book, news or live qualification.'};
}
