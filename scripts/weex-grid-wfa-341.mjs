// #341 grid/WFA experiment only. Existing 60-day WEEX artifact, no external requests.
import fs from 'node:fs/promises';
import path from 'node:path';
import {ATRZigZagClimax} from '../lib/atr-zigzag-climax.mjs';
const M=60000,DAY=1440*M,CAP=250,RISK=.005,MAKER=.0002,TAKER=.0008,SLIP=.001;
const ARMS=[.786,1].flatMap(stop=>['PREVIOUS','EXTREME','EXTENSION'].flatMap(target=>['NONE','WICK'].map(filter=>({id:[stop,target,filter].join('/'),stop,target,filter}))));
const avg=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
async function walk(dir){let out=[];for(const e of await fs.readdir(dir,{withFileTypes:true})){const p=path.join(dir,e.name);if(e.isDirectory())out.push(...await walk(p));else if(/USDT\.json$/.test(e.name))out.push(p);}return out;}
function aggregates(rows,tf){const map=new Map(rows.map(b=>[b.t,b])),out=[];for(let t=Math.ceil(rows[0].t/(tf*M))*tf*M;t+tf*M<=rows.at(-1).t+M;t+=tf*M){const a=[];for(let i=0;i<tf;i++){const b=map.get(t+i*M);if(!b)break;a.push(b);}if(a.length===tf)out.push({t,o:a[0].o,h:Math.max(...a.map(b=>b.h)),l:Math.min(...a.map(b=>b.l)),c:a.at(-1).c,v:a.reduce((s,b)=>s+b.v,0)});}return out;}
function simulate(q,arm,data){
 const start=q.confirmedAt+M,end=start+240*M,stop=q.extreme-q.d*(arm.stop*q.span+.15*q.atr),d=q.d,buffer=.05*q.atr;
 if(arm.filter==='WICK'&&!q.wick)return null;
 const first=data.map.get(start);if(!first||!Number.isFinite(stop)||stop<=0)return null;
 const levels=[.382,.5,.618],targets=[.236,.382,.5],orders=levels.map((r,i)=>{
  const ep=q.extreme-d*r*q.span+d*buffer,tp=arm.target==='PREVIOUS'?q.extreme-d*targets[i]*q.span-d*buffer:arm.target==='EXTREME'?q.extreme-d*buffer:q.origin+d*1.272*q.span-d*buffer;
  const worst=stop*(1-d*SLIP),risk=d*(ep-worst)+ep*MAKER+worst*TAKER;
  if(!(ep>0&&tp>0&&risk>0&&d*(ep-stop)>0&&d*(tp-ep)>0))return null;
  return {r,ep,tp,qty:(RISK/3)/risk,state:'PENDING'};
 });if(orders.some(x=>!x))return null;
 if(orders.some(o=>d*(first.o-o.ep)<=0))return null; // no retrospective limit placement
 // Per unit equity, cap total gross notional to one times starting equity.
 const notional=orders.reduce((a,o)=>a+o.ep*o.qty*(1+MAKER),0);if(notional>1)for(const o of orders)o.qty/=notional;
 let net=0,stress=0,filled=0,fees=0,funding=0,closed=0,last=start,missing=false,boundary=false;
 const trades=[];
 const close=(o,b,px,why)=>{
  const ex=why==='STOP'?px*(1-d*SLIP):why==='TIME'?px*(1-d*.0003):px;
  const f=o.qty*(o.ep*MAKER+ex*(why==='TAKE'?MAKER:TAKER)),gross=o.qty*d*(ex-o.ep);
  o.state='CLOSED';o.exitAt=b.t+M;net+=gross-f;fees+=f;closed++;stress+=o.qty*(o.ep+ex)*.0005;
  trades.push({entryAt:o.entryAt,exitAt:o.exitAt,entry:o.ep,exit:ex,qty:o.qty,reason:why,gross,fees:f});
 };
 for(let t=start;t<end;t+=M){
  const b=data.map.get(t);if(!b){missing=true;break;}last=t+M;
  if(t>=start+120*M)for(const o of orders)if(o.state==='PENDING')o.state='CANCELED';
  const gap=d*(b.o-stop)<=0,sl=d*((d===1?b.l:b.h)-stop)<=0;
  if(gap){
   for(const o of orders){if(o.state==='FILLED')close(o,b,b.o,'STOP');else if(o.state==='PENDING')o.state='CANCELED';}
  }else{
   for(const o of orders){
    const wasOpen=o.state==='FILLED';
    if(o.state==='PENDING'&&d*((d===1?b.l:b.h)-o.ep)<-o.ep*.0001){o.state='FILLED';o.entryAt=t;filled++;}
    if(o.state==='FILLED'){
     if(sl)close(o,b,stop,'STOP');
     else if(d*((wasOpen?(d===1?b.h:b.l):b.c)-o.tp)>=0)close(o,b,o.tp,'TAKE');
     else if(t+M===end)close(o,b,b.c,'TIME');
    }else if(o.state==='PENDING'&&(sl||d*((d===1?b.h:b.l)-o.tp)>=0))o.state='CANCELED';
   }
  }
  if(orders.every(o=>o.state==='CLOSED'||o.state==='CANCELED'))break;
 }
 if(missing||orders.some(o=>o.state==='FILLED'))return {state:'UNMEASURED',start,end:last};
 for(const tr of trades){
  const w=data.windows.filter(w=>w.start<=tr.exitAt&&w.end>tr.entryAt).sort((a,b)=>a.start-b.start);
  let covered=tr.entryAt;for(const x of w){if(x.start>covered||!x.querySucceeded||x.rejected!==0||x.possiblyTruncated)break;covered=Math.max(covered,x.end);}
  if(covered<=tr.exitAt){missing=true;break;}
  for(const f of data.funding){if(f.at<tr.entryAt||f.at>tr.exitAt)continue;if(f.at<tr.entryAt+M||f.at>=tr.exitAt-M){boundary=true;continue;}funding-=d*tr.qty*f.markPrice*f.rate;}
 }
 if(missing||boundary)return {state:'FUNDING_UNCERTAIN',start,end:last};
 return {state:filled?'MEASURED':'NO_FILL',start,end:last,filled,net:net+funding,stress:net+funding-stress,fees,funding,closed,trades};
}
function portfolio(rows,from,to,dir,stress=false){
 let capital=CAP,peak=CAP,dd=0,gp=0,gl=0,busy=from,n=0,orders=0,unknown=0,overlap=0;const curve=[[from,CAP]],journal=[];
 for(const a of rows){if(a.start<from||a.start+240*M>to||a.d!==dir)continue;if(a.start<busy){overlap++;continue;}if(a.state==='UNMEASURED'||a.state==='FUNDING_UNCERTAIN'){unknown++;busy=a.end;continue;}busy=a.end;if(a.state!=='MEASURED')continue;
  const pnl=capital*(stress?a.stress:a.net);capital+=pnl;n++;orders+=a.filled;gp+=Math.max(0,pnl);gl+=Math.max(0,-pnl);peak=Math.max(peak,capital);dd=Math.max(dd,(peak-capital)/peak);
  journal.push({symbol:a.symbol,start:a.start,end:a.end,pnl,capital});curve.push([a.end,capital]);
 }
 return {n,orders,netPct:(capital/CAP-1)*100,maxRealizedDDPct:dd*100,pf:gl>0?gp/gl:null,gp,gl,unknown,overlap,curve,journal};
}
const files=await walk(process.argv[2]??'history'),byArm=Object.fromEntries(ARMS.map(a=>[a.id,[]]));let min=Infinity,max=-Infinity,anchors=0;
const groups=new Map();
for(const file of files){const raw=JSON.parse(await fs.readFile(file,'utf8'));if(!Array.isArray(raw.bars)||!raw.bars.length||!raw.symbol)continue;
 const g=groups.get(raw.symbol)??{symbol:raw.symbol,bars:new Map(),funding:new Map(),windows:[]};
 for(const bar of raw.bars){const prev=g.bars.get(bar.t);if(prev&&JSON.stringify(prev)!==JSON.stringify(bar))throw Error('CONFLICTING_BAR '+raw.symbol);g.bars.set(bar.t,bar);}
 for(const fr of raw.funding??[]){const prev=g.funding.get(fr.at);if(prev&&JSON.stringify(prev)!==JSON.stringify(fr))throw Error('CONFLICTING_FUNDING '+raw.symbol);g.funding.set(fr.at,fr);}
 g.windows.push(...(raw.fundingWindows??[]));groups.set(raw.symbol,g);
}
for(const raw of groups.values()){
 const rows=[...raw.bars.values()].sort((a,b)=>a.t-b.t),windows=raw.windows.sort((a,b)=>a.start-b.start),data={map:raw.bars,funding:[...raw.funding.values()].sort((a,b)=>a.at-b.at),windows};min=Math.min(min,rows[0].t);max=Math.max(max,rows.at(-1).t+M);
 const det=new ATRZigZagClimax();for(const b of aggregates(rows,15)){const q=det.update(b);if(!q)continue;anchors++;
  for(const arm of ARMS){const r=simulate(q,arm,data);if(r)byArm[arm.id].push({...r,symbol:raw.symbol,d:q.d});}
 }
}
if(!Number.isFinite(min)||!Number.isFinite(max))throw Error('NO_HISTORY');
for(const a of Object.values(byArm))a.sort((x,y)=>x.start-y.start||x.symbol.localeCompare(y.symbol));
const summarize=r=>{const {curve,journal,...rest}=r;return rest;};
const folds=[];
for(let start=Math.ceil(min/DAY)*DAY;start+28*DAY<=max;start+=7*DAY){
 const split=start+21*DAY,end=split+7*DAY;
 for(const d of [1,-1]){
  const train=ARMS.map(a=>({arm:a.id,base:portfolio(byArm[a.id],start,split,d),stress:portfolio(byArm[a.id],start,split,d,true)}));
  const eligible=train.filter(a=>a.base.n>=20&&a.base.netPct>0&&a.stress.netPct>0&&a.base.pf!==null&&a.base.pf>1);
  // No valid candidate => cash. Never pick an all-negative strategy.
  eligible.sort((a,b)=>b.stress.netPct/Math.max(1,b.stress.maxRealizedDDPct)-a.stress.netPct/Math.max(1,a.stress.maxRealizedDDPct)||a.arm.localeCompare(b.arm));
  const chosen=eligible[0];folds.push({d,start,split,end,selected:chosen?.arm??'NO_VALID_STRATEGY',train:train.map(a=>({arm:a.arm,base:summarize(a.base),stress:summarize(a.stress)})),oos:chosen?portfolio(byArm[chosen.arm],split,end,d):null,oosStress:chosen?portfolio(byArm[chosen.arm],split,end,d,true):null});
 }
}
const split=Date.parse('2026-11-20T00:00:00Z'),seen=Date.parse('2026-12-13T00:00:00Z');
const holdout=ARMS.flatMap(a=>[1,-1].map(d=>({arm:a.id,d,train:summarize(portfolio(byArm[a.id],min,split,d)),holdout:summarize(portfolio(byArm[a.id],split,seen,d)),stress:summarize(portfolio(byArm[a.id],split,seen,d,true))})));
const report={policy:'GRID-WFA-341-EXPLORATORY',symbols:groups.size,sourceFiles:files.length,anchors,arms:ARMS,from:min,to:max,notTrade:true,automaticPromotion:false,limitations:'Already seen history, M15 only; 1m OHLC hypothetical maker fill on strict penetration, stop first, gap stop at open, conditional public funding coverage; max drawdown is realized only, no claim of mark-to-market DD. One grid concurrent per direction, separate LONG/SHORT experiments, not combined portfolio; no actual orderbook or account fees. H4 WFA unavailable: insufficient history.',folds,holdout};
await fs.writeFile(process.argv[3]??'WEEX341-grid-wfa.json',JSON.stringify(report));
console.log('GRID341_SUMMARY '+JSON.stringify({symbols:report.symbols,sourceFiles:files.length,anchors,arms:ARMS.length,folds:folds.map(f=>({d:f.d,start:f.start,selected:f.selected,oos:f.oos?summarize(f.oos):null,stress:f.oosStress?summarize(f.oosStress):null})),holdout}));
