// Extension of existing Binance Spot context and WEEX pressure research.
// Public completed bars only, no trading API or portfolio changes.
import {compareCanonicalTiming} from './canonical-timing.mjs';
const M=60000,H=30,POLICY='spot-absorption-349-v1';
const num=x=>typeof x==='number'||typeof x==='string'&&x.trim()!==''?Number(x):NaN;
const finite=Number.isFinite,pos=x=>finite(x)&&x>0,int=Number.isSafeInteger;
const sum=(a,f)=>a.reduce((n,x)=>n+f(x),0);
const mean=a=>sum(a,x=>x)/a.length;
const z=(x,a)=>{const m=mean(a),s=Math.sqrt(sum(a,y=>(y-m)**2)/(a.length-1));return s>0?(x-m)/s:null;};
export function spotClosedBars(raw,minutes,at){
 const d=minutes*M,end=Math.floor(at/d)*d,map=new Map();
 if(!Array.isArray(raw)||!int(at)||![5,15,240].includes(minutes))return [];
 for(const r of raw){
  if(!Array.isArray(r)||r.length<11)continue;
  const [t,o,h,l,c,v,e,q,n,b,bq]=r.map(num);
  if(!int(t)||t%d||t+d>end||e!==t+d-1||![o,h,l,c].every(pos)||h<Math.max(o,c,l)||l>Math.min(o,c)||![v,q,b,bq].every(x=>finite(x)&&x>=0)||b>v||bq>q||!int(n)||n<0)continue;
  map.set(t,map.has(t)?null:{t,end:t+d,o,h,l,c,v,q,n,b,bq,delta:2*bq-q,baseDelta:2*b-v});
 }
 const out=[];for(let t=end-d;map.get(t);t-=d)out.unshift(map.get(t));
 return out;
}
export function spotAbsorption(bars){
 const x=bars.at(-1),a=bars.slice(-49,-1);
 if(!x||a.length!==48)return null;
 const vz=z(x.q,a.map(b=>b.q)),dz=z(Math.abs(x.delta),a.map(b=>Math.abs(b.delta))),range=x.h-x.l,body=Math.abs(x.c-x.o);
 if(!pos(range)||vz===null||dz===null||!pos(x.q))return {d:0,at:x.end,volumeZ:vz,deltaZ:dz,state:'NO_VALID_PROXY'};
 const upper=x.h-Math.max(x.o,x.c),lower=Math.min(x.o,x.c)-x.l,loc=(x.c-x.l)/range;
 // More conservative than small-body alone: require rejection toward opposite side.
 const d=vz>=1.8&&dz>=2?x.delta>0&&loc<=.45&&upper>=.3*range&&(body/range<=.35||upper>body)?-1:x.delta<0&&loc>=.55&&lower>=.3*range&&(body/range<=.35||lower>body)?1:0:0;
 return {d,at:x.end,level:d===1?x.l:d===-1?x.h:null,volumeZ:vz,deltaZ:dz,state:d?'ABSORPTION_PROXY':'NO_PROXY',zeroDeltaBattle:vz>=2.16&&Math.abs(x.delta)<=x.q*.05};
}
export function spotRetest(fifteen,five){
 const x=five.at(-1),prev=five.at(-2);
 if(!x||!prev||five.length<14||fifteen.length<49)return {state:'UNAVAILABLE',d:0};
 for(let i=fifteen.length-1;i>=Math.max(48,fifteen.length-5);i--){
  const w=spotAbsorption(fifteen.slice(0,i+1));
  if(!w?.d||x.t<w.at||x.end-w.at>60*M)continue;
  const d=w.d,tol=w.level*.001,path=five.filter(b=>b.t>=w.at&&b.end<=x.end);
  if(!path.length||path[0].t!==w.at||path.some(b=>d*(b.c-w.level)<-tol))continue;
  const touched=x.l<=w.level+tol&&x.h>=w.level-tol;
  if(touched&&d*(x.c-w.level)>0&&d*x.delta>0&&d*(x.c-x.o)>0&&d*prev.delta<=0)return {state:'RETEST_DELTA_SHIFT',d,at:x.end,wall:w};
 }
 return {state:'NO_RETEST',d:0,at:x.end};
}
export function battleZone(bars){
 if(bars.length<31)return null;
 for(let i=bars.length-1;i>=30;i--){
  const a=bars.slice(i-30,i).map(x=>x.v).sort((a,b)=>a-b),k=.9*(a.length-1),lo=Math.floor(k),threshold=a[lo]+(a[Math.ceil(k)]-a[lo])*(k-lo),x=bars[i];
  if(pos(x.v)&&x.v>=threshold)return {...x,threshold};
 }
 return null;
}
// POC is the maximum executed base-quantity at an exact trade price.
// Never infer a price profile from a candle. Require raw trade count and
// base/quote volume reconciliation with the exact closed reference candle.
export function verifiedPoc(trades,bar){
 if(!bar||!Array.isArray(trades)||!trades.length||!pos(bar.v)||!pos(bar.q)||!int(bar.n))return {state:'UNAVAILABLE',poc:null};
 const bins=new Map();let v=0,q=0,n=0,last=null,lastTrade=null,lastTime=null;
 for(const x of trades){
  const p=num(x.p),qty=num(x.q);
  if(!pos(p)||!pos(qty)||!int(x.a)||!int(x.f)||!int(x.l)||x.l<x.f||!int(x.T)||x.T<bar.t||x.T>=bar.end||p<bar.l||p>bar.h||typeof x.m!=='boolean'||last!==null&&(x.a!==last+1||x.f!==lastTrade+1||x.T<lastTime))return {state:'TRADE_GAP_OR_INVALID',poc:null};
  last=x.a;lastTrade=x.l;lastTime=x.T;v+=qty;q+=p*qty;n+=x.l-x.f+1;bins.set(p,(bins.get(p)??0)+qty);
 }
 const close=(x,y)=>Math.abs(x-y)<=Math.max(1e-10,Math.abs(y)*1e-7);
 if(n!==bar.n||!close(v,bar.v)||!close(q,bar.q))return {state:'INCOMPLETE_TRADE_COVERAGE',poc:null,tradeCount:n,expectedTrades:bar.n,baseCoverage:v/bar.v};
 const levels=[...bins].sort((a,b)=>b[1]-a[1]||a[0]-b[0]),poc=levels[0];
 return {state:'VERIFIED',poc:poc[0],baseVolume:poc[1],tradeCount:n,levels:levels.length,from:bar.t,to:bar.end,tied:levels.length>1&&close(poc[1],levels[1][1])};
}
export function summarizeSpotStudy(raw,at,units=1){
 const five=spotClosedBars(raw.five,5,at),fifteen=spotClosedBars(raw.fifteen,15,at),four=spotClosedBars(raw.four,240,at),battle=battleZone(four);
 if(five.length<14||fifteen.length<53||four.length<31)return {state:'INCOMPLETE_CLOSED_HISTORY',coverage:{five:five.length,fifteen:fifteen.length,four:four.length}};
 const x=five.at(-1),a=fifteen.slice(-48),b=five.slice(-12),poc=raw.trades?verifiedPoc(raw.trades,battle):{state:'NOT_COLLECTED',poc:null};
 const latest=fifteen.at(-1),cvd=sum(a,y=>y.delta),cvd5=sum(b,y=>y.delta);
 return {state:'OBSERVED',asOf:at,spotPrice:x.c*units,delta5Quote:x.delta,delta15Quote:latest.delta,cvd12hQuote:cvd,cvd1hQuote:cvd5,deltaShare5:pos(x.q)?x.delta/x.q:null,deltaShare15:pos(latest.q)?latest.delta/latest.q:null,absorption:spotAbsorption(fifteen),retest:spotRetest(fifteen,five),battle:battle?{from:battle.t,to:battle.end,high:battle.h*units,low:battle.l*units,volume:battle.v,threshold:battle.threshold,poc:{...poc,poc:pos(poc.poc)?poc.poc*units:null},bias:poc.state==='VERIFIED'&&!poc.tied?Math.sign(four.at(-1).c-poc.poc):null}:null,coverage:{five:five.length,fifteen:fifteen.length,four:four.length}};
}
export async function collectSpotStudy(symbol,spotSymbol,units,at,feed,{includePoc=false}={}){
 const get=(interval,limit)=>feed('/api/v3/klines?'+new URLSearchParams({symbol:spotSymbol,interval,limit:String(limit),endTime:String(at-1)}));
 const [five,fifteen,four]=await Promise.all([get('5m',20),get('15m',60),get('4h',80)]);
 const raw={five:five.rows,fifteen:fifteen.rows,four:four.rows};
 const battle=battleZone(spotClosedBars(raw.four,240,at));
 if(includePoc&&battle){const r=await feed('/api/v3/aggTrades?'+new URLSearchParams({symbol:spotSymbol,startTime:String(battle.t),endTime:String(battle.end-1),limit:'1000'}));if(r.status==='FETCHED')raw.trades=r.rows;}
 return {symbol,spotSymbol,units,...summarizeSpotStudy(raw,at,units),feeds:{five:five.status,fifteen:fifteen.status,four:four.status},notTrade:true,ordersSent:0};
}
const inc=(x,k)=>x[k]=(x[k]??0)+1;
const blank=()=>({n:0,baseline:0,filtered:0,entered:0,stress:0,missedWinners:0,missing:0});
export function stepSpotStudy(prior,observation,timing,rows,slot,now){
 if(!int(slot)||slot%M||!int(now)||now<slot||now>=slot+M||prior?.slot>=slot)return prior??null;
 const s=prior?.policy===POLICY?structuredClone(prior):{policy:POLICY,since:slot,slot:slot-M,cycles:0,missingCycles:0,samples:{},pending:[],cohorts:{},reasons:{},recent:[]};
 s.cycles++;s.missingCycles+=Math.max(0,(slot-s.slot)/M-1);s.slot=slot;
 const pending=[];
 for(const p of s.pending){
  if(slot<p.first+H*M){pending.push(p);continue;}
  const row=rows.find(r=>r.symbol===p.symbol),map=new Map();for(const b of row?.closedBars??[])map.set(b.t,map.has(b.t)?null:b);
  const a=Array.from({length:(p.first-p.checkFrom)/M},(_,i)=>map.get(p.checkFrom+i*M)),b=Array.from({length:H},(_,i)=>map.get(p.first+i*M));
  const result=compareCanonicalTiming(p,a,b)?.DELAY_0;
  if(!result&&slot<p.first+(H+3)*M){pending.push(p);continue;}
  const g=s.cohorts[p.key]??={};
  for(const [arm,aligned] of Object.entries(p.arms)){
   const z=g[arm]??=blank();
   if(!result||aligned===null){z.missing++;continue;}
   const base=result.skipped?0:result.netBps,entered=aligned&&!result.skipped;
   z.n++;z.baseline+=base;z.entered+=Number(entered);z.filtered+=entered?base:0;z.stress+=entered?base-10:0;z.missedWinners+=Number(!entered&&base>0);
  }
  s.recent.push({id:p.id,symbol:p.symbol,key:p.key,arms:p.arms,result:result??null});s.recent=s.recent.slice(-12);
 }
 s.pending=pending;
 if(!observation){inc(s.reasons,'ROTATION_NOT_SAMPLED');return s;}
 s.samples[observation.symbol]={...observation,observedAt:now};
 if(observation.state!=='OBSERVED'){inc(s.reasons,observation.state);return s;}
 for(const p of timing?.pending??[]){
  if(p.symbol!==observation.symbol||p.checkFrom!==slot||p.observedAt>now||p.first<=now||s.pending.some(x=>x.id===p.id))continue;
  if(s.pending.length>=48){inc(s.reasons,'CAPACITY');continue;}
  const flow=observation.deltaShare5,cvd=observation.cvd1hQuote,ret=observation.retest,abs=observation.absorption,b=observation.battle;
  s.pending.push({...p,execution:undefined,arms:{SPOT_DELTA:finite(flow)?p.d*flow>0:null,SPOT_DELTA_CVD:finite(flow)&&finite(cvd)?p.d*flow>0&&p.d*cvd>0:null,ABSORPTION_RETEST:ret?.state==='UNAVAILABLE'||!ret?null:ret.d===p.d,ABSORPTION_15M:abs?abs.d===p.d:null,H4_POC:b?.poc?.state==='VERIFIED'&&finite(b.bias)?b.bias===p.d:null}});
 }
 return s;
}
export function spotStudyView(s,now){
 if(s?.policy!==POLICY)return null;
 return {...s,expectedMarkets:16,observedMarkets:Object.values(s.samples).filter(x=>x.state==='OBSERVED').length,notTrade:true,ordersSent:0,automaticPromotion:false,changesPortfolio:false,notes:'One rotating crypto market per eligible minute. Only matched prospective WEEX candidates are scored at identical entry/exit and costs. Missing is not rejection. CVD fixed rolling windows, quote USDT. Absorption proxy, not proven passive wall. H4 POC only from reconciled aggTrades; cron does not request POC. On-demand POC single bounded page may be incomplete.',cohorts:Object.entries(s.cohorts).map(([key,g])=>({key,arms:Object.entries(g).map(([arm,z])=>({arm,...z,meanLiftBps:z.n?(z.filtered-z.baseline)/z.n:null,meanNetPerAnchorBps:z.n?z.filtered/z.n:null}))}))};
}
