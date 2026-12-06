// Independent WEEX pressure research. No trade gates, orders, ntfy or scheduled tasks.
import {buildStandaloneForecast,completedForecastBars} from './standalone-forecast.mjs';
import {_test as radar} from '../api/signals.mjs';
import {assessNetCosts} from './net-costs.mjs';
import {adviseSymbol} from './advisor.mjs';
import {phoneGate} from './directional-notification-policy.mjs';
const M=60000,COST=26,HOST='https://api-contract.weex.com';
const num=x=>typeof x==='number'||typeof x==='string'&&x.trim()!==''?Number(x):NaN;
const finite=Number.isFinite,positive=x=>finite(x)&&x>0;
const rnd=x=>Math.round(x*100)/100;
export function pressureBars(raw,now){
 if(!Array.isArray(raw)||raw.length>1000)return [];
 const map=new Map(),seen=new Set();
 for(const r of raw){
  if(!Array.isArray(r)||r.length<10)continue;
  const [t,o,h,l,c,v,e,,,b]=r.map(num);
  if(!Number.isSafeInteger(t)||t%M||t<=0||t+M>now-1000)continue;
  if(seen.has(t)){map.delete(t);continue;}seen.add(t);
  if(![t+M,t+M-1].includes(e)||![o,h,l,c].every(positive)||h<Math.max(o,c)||l>Math.min(o,c)||h<l||!finite(v)||!finite(b)||v<0||b<0||b>v)continue;
  map.set(t,{t,o,h,l,c,v,b});
 }
 return [...map.values()].sort((a,b)=>a.t-b.t);
}
function windowShare(bars,n){
 const s=bars.slice(-n);if(s.length!==n)return null;
 const v=s.reduce((a,b)=>a+b.v,0),buy=s.reduce((a,b)=>a+b.b,0);
 return positive(v)&&finite(buy)?buy/v:null;
}
export function pressureSnapshot(bars){
 if(!Array.isArray(bars)||bars.length<10)return null;
 const s=bars.slice(-10);
 if(!s.every((b,i)=>!i||b.t===s[i-1].t+M))return null;
 const one=windowShare(s,1),three=windowShare(s,3),five=windowShare(s,5),prev=windowShare(s.slice(0,5),5);
 if([one,three,five,prev].some(x=>x===null))return null;
 const move=10000*(s.at(-1).c/s[4].c-1),delta=(five-prev)*100;
 const sign=five>=.55?1:five<=.45?-1:0;
 const aligned=sign*move;
 const state=!sign?'BALANCED':aligned>=10?'PRICE_RESPONDS':aligned<=-10?'PRICE_OPPOSES':'WEAK_PRICE_RESPONSE';
 const acceleration=sign!==0&&sign*delta>=10;
 return {at:s.at(-1).t+M,price:s.at(-1).c,buy1:rnd(one*100),buy3:rnd(three*100),buy5:rnd(five*100),previousBuy5:rnd(prev*100),deltaPp:rnd(delta),priceMove5Bps:rnd(move),direction:sign===1?'BUY':sign===-1?'SELL':'BALANCED',state,accelerating:acceleration,sign,
  // Fixed comparison candidates. Weak response is NOT proven accumulation;
  // it may instead be absorption by passive opposite-side liquidity.
  candidates:{flow:sign,accelerating:acceleration?sign:0,
   responds:sign&&aligned>=10?sign:0,weakResponse:sign&&Math.abs(move)<10?sign:0,
   opposed:sign&&aligned<=-10?sign:0}};
}
export function normalizeOpenInterest(x,symbol,now){
 if(x?.symbol!==symbol||!Number.isSafeInteger(x.time)||x.time>now+2000||now-x.time>120000||!positive(num(x.openInterest)))return null;
 return {contracts:num(x.openInterest),at:x.time};
}
export function pressureReplay(bars){
 const rows=[];
 for(let i=9;i+16<bars.length;i++){
  const at=bars[i].t+M;
  if(at%(20*M)!==0)continue;
  const s=pressureSnapshot(bars.slice(i-9,i+1));
  if(!s||!bars.slice(i+1,i+17).every((b,j)=>b.t===at+j*M))continue;
  const outcomes={};
  // One full minute delay before hypothetical next-open execution.
  for(const [k,sign] of Object.entries(s.candidates))if(sign)outcomes[k]=Object.fromEntries([5,10,15].map(h=>[h,10000*sign*(bars[i+1+h].c/bars[i+2].o-1)]));
  rows.push({at,outcomes});
 }
 const cutoff=bars[Math.floor(bars.length*.6)]?.t??Infinity;
 const panel=rs=>({anchors:rs.length,models:Object.fromEntries(['flow','accelerating','responds','weakResponse','opposed'].map(k=>{
  const selected=rs.filter(r=>r.outcomes[k]),n=selected.length;
  return [k,{n,horizons:Object.fromEntries([5,10,15].map(h=>{
   const a=selected.map(r=>r.outcomes[k][h]);return [h,{n,positive:a.filter(v=>v>COST).length,meanNetProxyBps:n?rnd(a.reduce((s,v)=>s+v,0)/n-COST):null}];
  }))}];
 }))});
 return {policy:'pressure-reaction-fixed-v1',all:panel(rows),training:panel(rows.filter(r=>r.at+16*M<=cutoff)),holdout:panel(rows.filter(r=>r.at>=cutoff)),costProxyBps:COST,delayMinutes:1,ordersSent:0,readyForPromotion:false};
}
// Research only: pre-breakout pressure with fixed 1m price response.
// The weak-response state may be absorption, not accumulation.
const EARLY_MODELS=['LEGACY_RADAR','PRESSURE_ONLY','PRESSURE_FORECAST_5M','PRESSURE_FORECAST_ALIGNED'];
export function earlyRadarVote(p,last,previous,forecast){
 const sign=p?.sign;
 if(![1,-1].includes(sign)||!p.accelerating||!last||!Array.isArray(previous)||previous.length!==3||
  ![last.o,last.c,p.priceMove5Bps,...previous.flatMap(b=>[b.h,b.l])].every(finite)||last.o<=0)return {};
 // An early release of the three-minute range, not a mandatory 5m breakout.
 // Do not chase an impulse that has already moved more than 25 bps in 5m.
 const move=sign*p.priceMove5Bps,body=10000*sign*(last.c/last.o-1);
 const level=sign===1?Math.max(...previous.map(b=>b.h)):Math.min(...previous.map(b=>b.l));
 if(move<0||move>25||body<3||body>20||sign*(last.c-level)<=0)return {};
 const direction=sign===1?'LONG_BIAS':'SHORT_BIAS';
 return {PRESSURE_ONLY:sign,
  ...(forecast?.available&&forecast.timeframes?.[1]?.direction===direction?{PRESSURE_FORECAST_5M:sign}:{}),
  ...(forecast?.available&&forecast.combinedDirection===direction?{PRESSURE_FORECAST_ALIGNED:sign}:{})};
}
export function replayEarlyRadar(bars,five,fifteen,symbol){
 const unavailable={available:false,readyForPromotion:false,ordersSent:0,liveChanges:0};
 if(!Array.isArray(bars)||bars.length<200||!Array.isArray(five)||!Array.isArray(fifteen)||
  five.length<101||fifteen.length<60)return unavailable;
 const rows=[],lastAt={},cutoff=bars[Math.floor(bars.length*.6)].t;
 let anchors=0;
 for(let i=64;i+16<bars.length;i++){
  const at=bars[i].t+M,context=bars.slice(Math.max(0,i-124),i+1);
  if(!context.every((b,j)=>!j||b.t===context[j-1].t+M)||
   !bars.slice(i+1,i+17).every((b,j)=>b.t===at+j*M))continue;
  const f=five.filter(b=>b.closeTime<=at).slice(-125),t=fifteen.filter(b=>b.closeTime<=at).slice(-125);
  if(f.length<101||t.length<60||f.at(-1).closeTime!==Math.floor(at/(5*M))*5*M||
   t.at(-1).closeTime!==Math.floor(at/(15*M))*15*M||
   !f.every((b,j)=>!j||b.time===f[j-1].closeTime)||!t.every((b,j)=>!j||b.time===t[j-1].closeTime))continue;
  const matching=context.find(b=>b.t+M===f.at(-1).closeTime);
  if(!matching||Math.abs(matching.c-f.at(-1).close)>Math.max(1e-10,matching.c*1e-7))continue;
  anchors++;
  const stamp=at+1000,last=bars[i],p=pressureSnapshot(context);
  const one=context.map(b=>({time:b.t,closeTime:b.t+M,open:b.o,high:b.h,low:b.l,close:b.c,volume:b.v}));
  const forecast=buildStandaloneForecast(one,f,stamp,symbol);
  const votes=earlyRadarVote(p,last,context.slice(-4,-1),forecast);
  // Same original RADAR technical/Advisor/phone checks at the first scan
  // after the 5m candle closed, using the last close as synthetic quote.
  if(at%(5*M)===0){
   const a=radar.getAnalysis(f,t,last.c,stamp);
   if(a.direction){
    const row={...a,symbol,exchange:'WEEX',status:'ok',
     costReview:assessNetCosts({direction:a.direction,entryMid:last.c,stop:a.stop,take:a.take,
      bid:last.c*.9998,ask:last.c*1.0002,feeBpsEachSide:8,slippageBpsEachSide:3})};
    row.advisor=adviseSymbol(row,stamp);
    if(phoneGate(row,stamp)==='PHONE_LONG_SHORT')votes.LEGACY_RADAR=a.direction==='LONG'?1:-1;
   }
  }
  // Each model gets its own fixed cooldown; no repeated five-minute votes.
  // Entry at next open after a full minute latency, same hold for all.
  for(const name of EARLY_MODELS){
   const sign=votes[name];
   if(!sign||at-(lastAt[name]??-Infinity)<20*M)continue;
   lastAt[name]=at;
   const entry=bars[i+2].o;
   const net=Object.fromEntries([5,10,15].map(h=>[h,10000*sign*(bars[i+1+h].c/entry-1)-COST]));
   rows.push({name,at,sign,net});
  }
 }
 const panel=rs=>Object.fromEntries(EARLY_MODELS.map(name=>{
  const selected=rs.filter(r=>r.name===name);
  return [name,{n:selected.length,long:selected.filter(r=>r.sign===1).length,
   short:selected.filter(r=>r.sign===-1).length,horizons:Object.fromEntries([5,10,15].map(h=>{
    const v=selected.map(r=>r.net[h]),n=v.length;
    return [h,{n,positive:v.filter(x=>x>0).length,meanNetProxyBps:n?rnd(v.reduce((a,b)=>a+b,0)/n):null}];
   }))}];
 }));
 return {...unavailable,available:anchors>0,version:'early-radar-pressure-forecast-v1',anchors,cutoff,
  all:panel(rows),training:panel(rows.filter(r=>r.at+16*M<=cutoff)),holdout:panel(rows.filter(r=>r.at>=cutoff)),
  costProxyBps:COST,delayMinutes:1,cooldownMinutes:20,
  limitations:'Historical fixed-time exits, not TP/SL or executable trades. Same closed data, separate model cooldowns; legacy is approximated at 5m close with synthetic quote, no actual delivery. No OI history, order book, funding, fill or prospective validation. Pressure response may be absorption. No live promotion.'};
}
async function publicJson(path,fetchImpl){
 const r=await fetchImpl(HOST+path,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(7000),headers:{Accept:'application/json'}});
 if(!r.ok||Number(r.headers?.get?.('content-length')||0)>240000)throw Error('PUBLIC_FEED_UNAVAILABLE');
 const raw=await r.text();if(raw.length>240000)throw Error('RESPONSE_LIMIT');return JSON.parse(raw);
}
export async function handlePressure(req,res,allowed,{fetchImpl=fetch,clock=Date.now}={}){
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
 const symbol=req.query?.symbol;if(typeof symbol!=='string'||!allowed.includes(symbol))return res.status(400).json({error:'Unsupported symbol'});
 const earlyRadar=req.query?.radar==='1',research=earlyRadar||req.query?.replay==='1',s=encodeURIComponent(symbol);
 const [k,oi]=await Promise.allSettled([publicJson('/capi/v3/market/klines?symbol='+s+'&interval=1m&limit='+(research?1000:30),fetchImpl),research?Promise.resolve(null):publicJson('/capi/v3/market/openInterest?symbol='+s,fetchImpl)]);
 const now=clock(),raw=k.status==='fulfilled'?k.value:null,bars=pressureBars(Array.isArray(raw)?raw:raw?.data,now),snapshot=pressureSnapshot(bars);
 if(!snapshot||now-snapshot.at>92000)return res.status(503).json({available:false,symbol,ordersSent:0});
 let radarReplay=null;
 if(earlyRadar){
  try{
   const [f,t]=await Promise.all([publicJson('/capi/v3/market/klines?symbol='+s+'&interval=5m&limit=500',fetchImpl),
    publicJson('/capi/v3/market/klines?symbol='+s+'&interval=15m&limit=260',fetchImpl)]);
   radarReplay=replayEarlyRadar(bars,completedForecastBars(Array.isArray(f)?f:f?.data,5*M,now),
    completedForecastBars(Array.isArray(t)?t:t?.data,15*M,now),symbol);
  }catch{radarReplay={available:false,reason:'HISTORICAL_CONTEXT_UNAVAILABLE',ordersSent:0,readyForPromotion:false};}
 }
 return res.status(200).json({available:true,symbol,exchange:'WEEX',generatedAt:now,snapshot,
  openInterest:oi.status==='fulfilled'?normalizeOpenInterest(oi.value?.data??oi.value,symbol,now):null,
  liquidations:null,notTrade:true,ordersSent:0,readyForPromotion:false,
  ...(research?{historyBars:bars.length,replay:pressureReplay(bars)}:{}),...(earlyRadar?{radarReplay}:{})});
}
