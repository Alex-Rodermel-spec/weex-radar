// Historical research only. Reuses existing causal frozen structure and session model.
// No new exchange requests, live policy, portfolio writes or automatic promotion.
import {freezeScenario,scenarioAggregate} from './video-scenario-study.mjs';
import {contiguousTail} from '../memory-universe.mjs';
import {sessionForMarket} from './mega-market-entry.mjs';
const M=60000,DAY=1440*M;
export const ZONES=Object.freeze([[.236,.382],[.382,.5],[.382,.618],[.5,.618],[.5,.786],[.618,.786]].map(Object.freeze));
export const BASE=2;
const positive=x=>Number.isFinite(x)&&x>0;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(positive)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h)&&Number.isFinite(b.v)&&b.v>=0&&Number.isFinite(b.b)&&b.b>=0&&b.b<=b.v;
export function adx14(bars){
 if(bars.length<29)return null;
 let tr=0,plus=0,minus=0,dx=[],adx=null;
 for(let i=1;i<bars.length;i++){
  const p=bars[i-1],b=bars[i],u=b.h-p.h,d=p.l-b.l,r=Math.max(b.h-b.l,Math.abs(b.h-p.c),Math.abs(b.l-p.c));
  const a=u>d&&u>0?u:0,c=d>u&&d>0?d:0;
  if(i<=14){tr+=r;plus+=a;minus+=c;}else{tr=tr-tr/14+r;plus=plus-plus/14+a;minus=minus-minus/14+c;}
  if(i>=14){const v=plus+minus>0&&tr>0?100*Math.abs(plus-minus)/(plus+minus):0;if(adx===null){dx.push(v);if(dx.length===14)adx=dx.reduce((s,x)=>s+x,0)/14;}else adx+=(v-adx)/14;}
 }return adx;
}
const tailAt=(map,at,dt,max)=>{const a=[];for(let t=Math.floor(at/dt)*dt-dt;a.length<max&&map.has(t);t-=dt)a.push(map.get(t));return a.reverse();};
export function simulateZone(ctx,zone,path,five,at,cost,group,symbol,cfg=null,featureCache=null){
 const d=ctx.d,span=d*(ctx.extreme-ctx.origin);
 if(!positive(span)||!Array.isArray(path)||path.length!==240||!path.every((b,i)=>valid(b,at+i*M)))return null;
 const prices=zone.map(z=>ctx.extreme-d*z*span),buffer=cfg?cfg.buffer*ctx.atr:0,lo=Math.max(Math.min(ctx.origin,ctx.extreme),Math.min(...prices)-buffer),hi=Math.min(Math.max(ctx.origin,ctx.extreme),Math.max(...prices)+buffer);
 let approached=d===1?path[0].o>hi:path[0].o<lo,touch=null,extreme=null,entry=null;
 const wait=cfg?.wait??120;
 for(let i=0;i<wait;i++){
  const b=path[i],end=b.t+M;
  if(d*((d===1?b.l:b.h)-ctx.origin)<=0)return {state:'SKIP',reason:'ORIGIN_BROKEN'};
  if(touch===null&&approached&&b.l<=hi&&b.h>=lo){touch=end;extreme=d===1?b.l:b.h;}
  if(touch===null){if(d===1?b.c>hi:b.c<lo)approached=true;continue;}
  extreme=d===1?Math.min(extreme,b.l):Math.max(extreme,b.h);
  if(end%(5*M))continue;
  const q=five.get(end-5*M);
  if(!q||(!cfg&&q.t<touch-M)||q.h<=q.l||d*(q.c-q.o)/(q.h-q.l)<(cfg?.body??.45)||d*(q.c-(d===1?hi:lo))<=0)continue;
  const features=cfg?closedFeatures(five,end,featureCache):null;
  if(cfg&&(!features||cfg.ema&&d*(features.ema20-features.ema50)<=0||cfg.rsi&&(d===1?features.rsi<50:features.rsi>50)))continue;
  // Confirmation at end; next complete minute is deliberately skipped.
  const j=i+2,fill=path[j];if(!fill||j>=wait)return {state:'SKIP',reason:'ENTRY_EXPIRED'};
  if(path[i+1]&&d*((d===1?path[i+1].l:path[i+1].h)-ctx.origin)<=0)return {state:'SKIP',reason:'PRE_ENTRY_INVALIDATED'};
  const session=t=>symbol==='XAUTUSDT'||sessionForMarket(group==='METALS'?'FX':group,t);
  if(!session(fill.t))return {state:'SKIP',reason:'SESSION'};
  // Structural stop plus 0.15 of last closed 5m range (explicit fixed proxy).
  const stop=extreme-d*(cfg?cfg.stopATR*features.atr:.15*(q.h-q.l)),risk=d*(fill.o-stop);
  if(!positive(stop)||!positive(risk))return {state:'SKIP',reason:'STOP_INVALID'};
  const rr=cfg?.rr??2,target=fill.o+d*rr*risk,rb=10000*risk/fill.o;
  if(!positive(target)||(rr*rb-cost)/(rb+cost)<1)return {state:'SKIP',reason:'LOW_FILL_NET_RR'};
  // No entry after a substantial extension from the confirmed candle.
  if(10000*d*(fill.o/q.c-1)>(cfg?.chase??8)||cfg&&d*(fill.o-(d===1?hi:lo))<0)return {state:'SKIP',reason:'CHASE'};
  entry={j,price:fill.o,stop,target,session};break;
 }
 if(!entry)return {state:'SKIP',reason:'NO_CONFIRMED_RETEST'};
 const last=Math.min(path.length,entry.j+(cfg?.hold??path.length));
 for(let i=entry.j;i<last;i++){
  const b=path[i];let exit=null,reason=null;
  if(!entry.session(b.t)){exit=b.o;reason='SESSION_EXIT';}
  else if(d*(b.o-entry.stop)<=0){exit=b.o;reason='STOP_GAP';}
  else if(d*(b.o-entry.target)>=0){exit=entry.target;reason='TARGET_GAP';}
  else if(d*((d===1?b.l:b.h)-entry.stop)<=0){exit=entry.stop;reason='STOP';}
  else if(d*((d===1?b.h:b.l)-entry.target)>=0){exit=entry.target;reason='TARGET';}
  else if(i===last-1){exit=b.c;reason='TIME';}
  if(exit!==null){const net=10000*d*(exit/entry.price-1)-cost;return {state:'MEASURED',net,stress:net-10,reason,entryAt:path[entry.j].t,exitAt:b.t+M};}
 }
 return null;
}
export function replayFibWindows(bars,group,symbol,{start,end,cost=36}){
 const map=new Map(bars.map(b=>[b.t,b])),five=new Map(scenarioAggregate(bars,1,5,end).map(b=>[b.t,b])),hour=new Map(scenarioAggregate(bars,1,60,end).map(b=>[b.t,b])),four=new Map(scenarioAggregate(bars,1,240,end).map(b=>[b.t,b]));
 const rows=[],diag={anchors:0,missingPath:0,missingContext:0,range:0,conflict:0,eligible:0};
 for(let at=Math.ceil(start/(240*M))*240*M;at+240*M<=end;at+=240*M){
  diag.anchors++;
  const h4=tailAt(four,at,240*M,60),h1=tailAt(hour,at,60*M,60),c4=freezeScenario(h4,at,240),c1=freezeScenario(h1,at,60),adx=adx14(h4);
  if(!c4||!c1||adx===null){diag.missingContext++;continue;}
  if(c4.d!==c1.d){diag.conflict++;continue;}
  const regime=adx>=25?'IMPULSE_TREND':adx>=18?'CALM_TREND':null;if(!regime){diag.range++;continue;}
  const path=Array.from({length:240},(_,i)=>map.get(at+i*M));if(!path.every((b,i)=>valid(b,at+i*M))){diag.missingPath++;continue;}
  diag.eligible++;rows.push({at,end:at+240*M,symbol,group,regime,arms:ZONES.map(z=>simulateZone(c1,z,path,five,at,cost,group,symbol))});
 }
 return {rows,diag};
}
export function score(rows,index){
 const a=rows.map(r=>r.arms[index]),measured=a.filter(x=>x?.state==='MEASURED'),net=measured.reduce((s,x)=>s+x.net,0),stress=measured.reduce((s,x)=>s+x.stress,0),wins=measured.filter(x=>x.net>0),loss=measured.filter(x=>x.net<0).reduce((s,x)=>s-x.net,0);
 return {opportunities:a.length,known:a.filter(Boolean).length,trades:measured.length,wins:wins.length,net,stress,meanPerOpportunity:a.length?net/a.length:null,pf:loss?wins.reduce((s,x)=>s+x.net,0)/loss:null};
}
const pass=(s,min)=>s.opportunities>0&&s.known===s.opportunities&&s.trades>=min&&s.net>0&&s.stress>0&&s.pf!==null&&s.pf>=1.25;
export function walkForward(rows,group,regime,start,end){
 const w={CRYPTO:[14,3,25],METALS:[21,5,20],FX:[30,7,20],EQUITY:[60,10,20]}[group];
 if(!w)throw Error('GROUP');const [trainDays,testDays,min]=w,folds=[];
 for(let mid=start+trainDays*DAY;mid+testDays*DAY<=end;mid+=testDays*DAY){
  const a=rows.filter(r=>r.group===group&&r.regime===regime&&r.at>=mid-trainDays*DAY&&r.end<=mid),b=rows.filter(r=>r.group===group&&r.regime===regime&&r.at>=mid&&r.end<=mid+testDays*DAY);
  const train=ZONES.map((_,i)=>score(a,i)),baseline=train[BASE];
  // Predeclared neighbors: share at least one bound, differ by one listed Fib level.
  const levels=[.236,.382,.5,.618,.786],near=(i,j)=>{const x=ZONES[i],y=ZONES[j];return i!==j&&Math.abs(levels.indexOf(x[0])-levels.indexOf(y[0]))+Math.abs(levels.indexOf(x[1])-levels.indexOf(y[1]))===1;};
  const candidates=train.map((s,i)=>({s,i})).filter(({s,i})=>i!==BASE&&pass(s,min)&&s.stress>baseline.stress&&s.net>baseline.net&&train.some((q,j)=>near(i,j)&&pass(q,min)&&q.meanPerOpportunity>=s.meanPerOpportunity*.85)).sort((x,y)=>y.s.meanPerOpportunity-x.s.meanPerOpportunity||x.i-y.i);
  const choice=candidates[0]?.i??null,testBase=score(b,BASE),test=choice===null?null:score(b,choice);
  const accepted=test!==null&&pass(test,min)&&test.net>testBase.net&&test.stress>testBase.stress;
  folds.push({train:[mid-trainDays*DAY,mid],holdout:[mid,mid+testDays*DAY],choice,trainScores:train,holdoutBaseline:testBase,holdoutCandidate:test,accepted});
 }
 return {group,regime,folds,state:!folds.length?'INSUFFICIENT_HISTORY':folds.some(f=>f.accepted)?'RESEARCH_POSITIVE_FOLD':'NO_QUALIFIED_FOLD',automaticPromotion:false};
}

/* Offline Optuna adapter. No portfolio writes, no promotion, no new exchange requests.
   All feature timestamps precede the simulated fill. #362 defaults remain unchanged. */
function atr14(a){
 if(a.length<15)return null;
 let v=0;for(let i=1;i<a.length;i++){const b=a[i],p=a[i-1],r=Math.max(b.h-b.l,Math.abs(b.h-p.c),Math.abs(b.l-p.c));if(i<=14)v+=r/14;else v+=(r-v)/14;}return positive(v)?v:null;
}
function ema(a,n){let e=a.slice(0,n).reduce((s,b)=>s+b.c,0)/n;for(let i=n;i<a.length;i++)e+=(a[i].c-e)*2/(n+1);return e;}
function rsi14(a){let u=0,d=0;for(let i=1;i<a.length;i++){const x=a[i].c-a[i-1].c;if(i<=14){u+=Math.max(0,x)/14;d+=Math.max(0,-x)/14;}else{u+=(Math.max(0,x)-u)/14;d+=(Math.max(0,-x)-d)/14;}}return u+d?100*u/(u+d):50;}
function closedFeatures(five,at,cache){
 if(cache?.has(at))return cache.get(at);
 const a=tailAt(five,at,5*M,100),atr=atr14(a),v=a.length>=50&&atr?{atr,ema20:ema(a,20),ema50:ema(a,50),rsi:rsi14(a)}:null;
 cache?.set(at,v);return v;
}
export function prepareTuningAnchors(bars,group,symbol,{start,end}){
 const map=new Map(bars.map(b=>[b.t,b])),five=new Map(scenarioAggregate(bars,1,5,end).map(b=>[b.t,b])),hour=new Map(scenarioAggregate(bars,1,60,end).map(b=>[b.t,b])),four=new Map(scenarioAggregate(bars,1,240,end).map(b=>[b.t,b]));
 const anchors=[],featureCache=new Map(),diag={anchors:0,missingContext:0,missingPath:0,range:0,eligible:0};
 for(let at=Math.ceil(start/(240*M))*240*M;at+240*M<=end;at+=240*M){
  diag.anchors++;
  const h4=tailAt(four,at,240*M,60),h1=tailAt(hour,at,60*M,60),c4=freezeScenario(h4,at,240),adx=adx14(h4),atr=atr14(h1);
  if(!c4||adx===null||!atr){diag.missingContext++;continue;}
  const regime=adx>=25?'IMPULSE_TREND':adx>=18?'CALM_TREND':null;if(!regime){diag.range++;continue;}
  const ctx=Object.fromEntries([1,2].map(n=>{const c=freezeScenario(h1,at,60,n);return [n,c?.d===c4.d?{...c,atr}:null];}));
  if(!ctx[1]&&!ctx[2]){diag.missingContext++;continue;}
  const path=Array.from({length:240},(_,i)=>map.get(at+i*M));if(!path.every((b,i)=>valid(b,at+i*M))){diag.missingPath++;continue;}
  anchors.push({at,end:at+240*M,symbol,group,regime,adx,ctx,path,five,featureCache});diag.eligible++;
 }
 return {anchors,diag};
}
export function evaluateTuning(anchors,group,regime,start,end,cfg=null,cost=36){
 const rows=anchors.filter(a=>a.group===group&&a.regime===regime&&a.at>=start&&a.end<=end);
 if(cfg&&(!Number.isInteger(cfg.zone)||!ZONES[cfg.zone]||![1,2].includes(cfg.right)||![cfg.adx,cfg.impulse,cfg.buffer,cfg.body,cfg.wait,cfg.stopATR,cfg.rr,cfg.hold,cfg.chase].every(Number.isFinite)||cfg.adx<18||cfg.impulse<0||cfg.buffer<0||cfg.buffer>.3||cfg.body<.3||cfg.body>.7||![30,60,120].includes(cfg.wait)||cfg.stopATR<.1||cfg.stopATR>2||cfg.rr<1.5||cfg.rr>3||![30,60,120].includes(cfg.hold)||cfg.chase<0||cfg.chase>20||typeof cfg.ema!=='boolean'||typeof cfg.rsi!=='boolean'))throw Error('INVALID_TUNING_CONFIG');
 const outcomes=[];
 for(const a of rows){
  const c=a.ctx[cfg?.right??2];
  if(!c||cfg&&(a.adx<cfg.adx||Math.abs(c.extreme-c.origin)/c.atr<cfg.impulse)){outcomes.push({arms:[{state:'SKIP'}]});continue;}
  outcomes.push({arms:[simulateZone(c,ZONES[cfg?.zone??BASE],a.path,a.five,a.at,cost,a.group,a.symbol,cfg,a.featureCache)]});
 }
 return score(outcomes,0);
}
