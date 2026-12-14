// #342: replay the frozen #341 M15/M5 idea on saved 1m market paths,
// plus independent descriptive higher-timeframe context arms. NOT a production
// execution reconstruction: historical book/spread and actual fills absent.
import fs from 'node:fs/promises';
import path from 'node:path';
import {ATRZigZagClimax} from '../lib/atr-zigzag-climax.mjs';
import {sessionContext} from '../lib/global-session-intelligence.mjs';
const M=60000,DAY=1440*M,CAP=250,MIN=20,HOLD=120;
const ARMS=['BASE_341','RECLAIM_ALL','WICK_BOTH','SAME_BOTH','BASE_H4_ALIGNED','BASE_H4_OPPOSITE','BASE_D1_ALIGNED','BASE_W1_ALIGNED','BASE_H4_D1_ALIGNED'];
async function files(dir){let out=[];for(const e of await fs.readdir(dir,{withFileTypes:true})){const p=path.join(dir,e.name);if(e.isDirectory())out.push(...await files(p));else if(/USDT\.json$/.test(e.name))out.push(p);}return out;}
const avg=a=>a.reduce((s,x)=>s+x,0)/a.length;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(x=>Number.isFinite(x)&&x>0)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
function aggregate(map,from,to,tf){let out=[];for(let t=Math.ceil(from/(tf*M))*tf*M;t+tf*M<=to;t+=tf*M){const a=Array.from({length:tf},(_,i)=>map.get(t+i*M));if(!a.every((b,i)=>valid(b,t+i*M)&&Number.isFinite(b.v)&&b.v>=0))continue;out.push({t,o:a[0].o,h:Math.max(...a.map(b=>b.h)),l:Math.min(...a.map(b=>b.l)),c:a.at(-1).c,v:a.reduce((s,b)=>s+b.v,0)});}return out;}
function context(rows,dt,t,short,long,offset=0){
 const end=Math.floor((t-offset)/dt)*dt+offset;
 const m=new Map(rows.map(b=>[b.t,b])),a=Array.from({length:long},(_,i)=>m.get(end-(long-i)*dt));
 if(!a.every((b,i)=>valid(b,end-(long-i)*dt)))return null;
 const x=avg(a.slice(-short).map(b=>b.c)),y=avg(a.map(b=>b.c));return x>y?1:x<y?-1:0;
}
function findReclaim(q,data,last){
 const zone=q.extreme-q.d*.618*q.span,tol=Math.max(.1*q.atr,.0002*last.c),start=q.confirmedAt+M,end=q.confirmedAt+60*M;
 const b0=data.map.get(start);if(!valid(b0,start))return {state:'MISSING'};
 if(q.d*(b0.o-zone)<=0)return {state:'PASSED'};
 let touch=null;
 for(let t=start;t<end;t+=M){
  const b=data.map.get(t);if(!valid(b,t))return {state:'MISSING'};
  if(q.d*((q.d===1?b.l:b.h)-q.origin)<=0)return {state:'INVALIDATED'};
  const at=t+M;
  if(touch===null&&b.l<=zone+tol&&b.h>=zone-tol){touch=at;continue;}
  if(touch!==null&&at>touch&&at%(5*M)===0&&at<end){
   const f=Array.from({length:5},(_,i)=>data.map.get(at-(5-i)*M));
   if(!f.every((b,i)=>valid(b,at-(5-i)*M)))return {state:'MISSING'};
   if(q.d*(b.c-zone)>tol&&q.d*(b.c-f[0].o)>0)return {state:'RECLAIM',first:at+M,reference:b.c,touch,reclaim:at};
  }
 }
 return {state:touch===null?'NO_TOUCH':'NO_RECLAIM'};
}
function funding(data,first,last,d,qty){
 let cover=first;
 for(const w of data.windows){
  if(w.end<=cover)continue;if(w.start>cover||!w.querySucceeded||w.rejected!==0||w.possiblyTruncated)break;
  cover=Math.max(cover,w.end);if(cover>last)break;
 }
 if(cover<=last)return null;
 let net=0;for(const f of data.funding){if(f.at<first||f.at>last)continue;if(f.at<first+M||f.at>=last-M)return null;if(!Number.isFinite(f.rate)||!Number.isFinite(f.markPrice)||f.markPrice<=0)return null;net-=d*qty*f.markPrice*f.rate;}
 return net;
}
function plan(q,data,event){
 if(event.state!=='RECLAIM')return {state:event.state};
 const first=event.first,b=data.map.get(first),d=q.d,fee=.0008,slip=.0003,stop=q.origin-d*.15*q.atr;
 if(!valid(b,first))return {state:'MISSING',first,end:first+HOLD*M};
 if(d*(b.o-q.origin)<=0||Math.abs(b.o-event.reference)>q.atr*.5)return {state:'STALE',first,end:first};
 const entry=b.o,risk=d*(entry-stop)+(entry+stop)*(fee+slip);
 if(!(risk>0&&stop>0))return {state:'INVALID_RISK',first,end:first};
 let exit=null,reason='TIME',end=first+HOLD*M,minMark=Infinity;
 // A unit starting equity and 0.5% target risk, notional capped by starting equity.
 const qty=Math.min(.005/risk,1/(entry*(1+fee+slip)));
 for(let t=first;t<end;t+=M){
  const b=data.map.get(t);if(!valid(b,t))return {state:'MISSING',first,end};
  const adverse=d===1?b.l:b.h;
  if(d*(adverse-stop)<=0){exit=d*(b.o-stop)<0?b.o:stop;end=t+M;reason='STOP';break;}
  if(t+M===end)exit=b.c;
  minMark=Math.min(minMark,qty*(d*(b.c-entry)-(entry+b.c)*(fee+slip)));
 }
 if(!Number.isFinite(exit))return {state:'MISSING',first,end};
 const gross=qty*d*(exit-entry),cost=qty*(entry+exit)*(fee+slip),fund=funding(data,first,end,d,qty);
 if(fund===null)return {state:'FUNDING_UNCERTAIN',first,end};
 return {state:'MEASURED',first,end,entry,exit,qty,gross,cost,fund,net:gross-cost+fund,stress:gross-cost+fund-qty*(entry+exit)*.0005,reason,minMark:Number.isFinite(minMark)?minMark:0};
}
function allowed(a,arm){const b=a.d===1?a.wick===true:a.same===true;
 switch(arm){case 'BASE_341':return b;case 'RECLAIM_ALL':return true;case 'WICK_BOTH':return a.wick===true;case 'SAME_BOTH':return a.same===true;case 'BASE_H4_ALIGNED':return a.h4===null?null:b&&a.h4===a.d;case 'BASE_H4_OPPOSITE':return a.h4===null?null:b&&a.h4===-a.d;case 'BASE_D1_ALIGNED':return a.d1===null?null:b&&a.d1===a.d;case 'BASE_W1_ALIGNED':return a.w1===null?null:b&&a.w1===a.d;case 'BASE_H4_D1_ALIGNED':return a.h4===null||a.d1===null?null:b&&a.h4===a.d&&a.d1===a.d;default:throw Error('ARM');}
}
function sim(anchors,from,to,arm,stress=false,direction=0){
 let cash=CAP,peak=CAP,dd=0,busy=from,n=0,wins=0,losses=0,gp=0,gl=0,unknown=0,contextUnknown=0,skips=0,overlap=0,riskSkips=0;
 const dayNet={},dates=new Set(),session={},reasons={};let halted=false;
 for(const a of anchors){
  if(a.confirmedAt<from||a.confirmedAt+(60+HOLD+2)*M>to||direction&&a.d!==direction)continue;
  const ok=allowed(a,arm);if(ok===null){contextUnknown++;continue;}if(!ok)continue;
  if(a.state!=='MEASURED'){reasons[a.state]=(reasons[a.state]??0)+1;if(['MISSING','FUNDING_UNCERTAIN'].includes(a.state))unknown++;continue;}
  if(a.first<busy){overlap++;continue;}
  const day=Math.floor(a.first/DAY);
  if(halted||cash<=0||(dayNet[day]??0)<=-10){riskSkips++;continue;}
  const raw=stress?a.stress:a.net,pnl=cash*raw;
  const room=Math.min(cash*.005,25-dd,10+(dayNet[day]??0));
  if(!(room>0)){riskSkips++;continue;}
  const scale=Math.min(1,room/(cash*.005)),p=pnl*scale;
  cash+=p;busy=a.end;peak=Math.max(peak,cash);dd=Math.max(dd,peak-cash);if(dd>=25||cash<=225)halted=true;
  const closeDay=Math.floor(a.end/DAY);dayNet[closeDay]=(dayNet[closeDay]??0)+p;dates.add(closeDay);
  n++;wins+=Number(p>0);losses+=Number(p<0);gp+=Math.max(0,p);gl+=Math.max(0,-p);
  const k=sessionContext(a.first)?.session??'UNKNOWN',s=session[k]??={n:0,net:0};s.n++;s.net+=p;
 }
 return {n,wins,losses,netUSD:cash-CAP,netPct:(cash/CAP-1)*100,maxRealizedDD:dd,pf:gl>0?gp/gl:null,gp,gl,days:dates.size,unknown,contextUnknown,overlap,riskSkips,halted,session,reasons};
}
const minuteDir=process.argv[2]??'minute-history',higherDir=process.argv[3]??'higher-history',groups=new Map();
for(const f of await files(minuteDir)){const raw=JSON.parse(await fs.readFile(f,'utf8'));if(!Array.isArray(raw.bars)||!raw.symbol||raw.symbol==='XAUUSDT')continue;const g=groups.get(raw.symbol)??{symbol:raw.symbol,map:new Map(),fundingMap:new Map(),windows:[]};
 for(const b of raw.bars){const p=g.map.get(b.t);if(p&&JSON.stringify(p)!==JSON.stringify(b))throw Error('CONFLICT '+raw.symbol);g.map.set(b.t,b);}
 for(const f of raw.funding??[]){const p=g.fundingMap.get(f.at);if(p&&JSON.stringify(p)!==JSON.stringify(f))throw Error('FUNDING_CONFLICT');g.fundingMap.set(f.at,f);}
 g.windows.push(...(raw.fundingWindows??[]));groups.set(raw.symbol,g);}
const high=new Map();for(const f of await files(higherDir)){const x=JSON.parse(await fs.readFile(f,'utf8'));if(x.symbol&&x.h4&&x.d1)high.set(x.symbol,x);}
const anchors=[];let min=Infinity,max=-Infinity,detected=0;
for(const g of groups.values()){
 const a=[...g.map.keys()].sort((a,b)=>a-b),from=a[0],to=a.at(-1)+M;min=Math.min(min,from);max=Math.max(max,to);
 const data={...g,windows:g.windows.sort((a,b)=>a.start-b.start),funding:[...g.fundingMap.values()].sort((a,b)=>a.at-b.at)},h=high.get(g.symbol);
 const det=new ATRZigZagClimax();
 for(const b of aggregate(g.map,from,to,15)){
  const q=det.update(b);if(!q)continue;detected++;
  const event=findReclaim(q,data,b),p=plan(q,data,event);
  const t=q.confirmedAt,h4=h?context(h.h4.bars,240*M,t,20,50):null,d1=h?context(h.d1.bars,DAY,t,20,50):null,w1=h?context(h.w1,7*DAY,t,8,20,4*DAY):null;
  anchors.push({...p,symbol:g.symbol,d:q.d,wick:q.wick,same:q.same,confirmedAt:t,h4,d1,w1});
 }
}
anchors.sort((a,b)=>(a.first??a.confirmedAt)-(b.first??b.confirmedAt)||a.symbol.localeCompare(b.symbol));
if(!groups.size||!Number.isFinite(min)||!high.size)throw Error('NO_DATA');
const split=Date.parse('2026-11-20T00:00:00Z'),seen=Date.parse('2026-12-13T00:00:00Z');
const results=ARMS.map(arm=>({arm,train:sim(anchors,min,split,arm),holdout:sim(anchors,split,seen,arm),stress:sim(anchors,split,seen,arm,true),long:sim(anchors,split,seen,arm,false,1),short:sim(anchors,split,seen,arm,false,-1)}));
const folds=[];for(let from=Math.ceil(min/DAY)*DAY;from+28*DAY<=seen;from+=7*DAY){
 const split=from+21*DAY,to=split+7*DAY;
 const train=ARMS.map(arm=>({arm,base:sim(anchors,from,split,arm),stress:sim(anchors,from,split,arm,true)}));
 const eligible=train.filter(x=>x.base.n>=MIN&&x.base.days>=7&&x.base.netUSD>0&&x.stress.netUSD>0&&x.base.pf!==null&&x.base.pf>1&&x.base.unknown===0&&x.base.contextUnknown===0);
 eligible.sort((a,b)=>b.stress.netUSD/Math.max(1,b.stress.maxRealizedDD)-a.stress.netUSD/Math.max(1,a.stress.maxRealizedDD)||a.arm.localeCompare(b.arm));
 const best=eligible[0];folds.push({from,split,to,chosen:best?.arm??'NO_VALID_STRATEGY',oos:best?sim(anchors,split,to,best.arm):null,stress:best?sim(anchors,split,to,best.arm,true):null});
}
const report={policy:'MEGA-342-CONTEXT-EXPLORATORY',symbols:groups.size,higherSymbols:high.size,detected,measured:anchors.filter(x=>x.state==='MEASURED').length,from:min,to:max,results,folds,notTrade:true,automaticPromotion:false,notes:'Already seen 60d minute history; not independent validation. #341 mechanics approximation: historical spread unavailable, 8bps taker +3bps slippage each side; stress +10bps. Public funding query coverage conditional, uncertain settlements excluded/count; realized drawdown only, not exact live portfolio. H4/D1 20/50 SMA and W1 8/20 SMA context; no future candles, unknown context excluded. No automatic selection in production.'};
await fs.writeFile(process.argv[4]??'WEEX342-context.json',JSON.stringify(report));
console.log('CONTEXT342_SUMMARY '+JSON.stringify(report));
