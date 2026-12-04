// Read-only economic replay of fixed, independent direction hypotheses.
// This is an experiment, not a live entry gate, a fitted model or a trade.
// Uses public WEEX closed 5m candles; no account or order API.
import {marketClass,marketHoldMinutes,sessionForMarket} from './mega-market-entry.mjs';
import {assessNetCosts} from './net-costs.mjs';
const STEP=300000, finite=Number.isFinite, pos=x=>finite(x)&&x>0;
const round=n=>Math.round(n*100)/100;
export const EDGE_POLICY=Object.freeze({
 version:'pro-edge-fixed-direction-v1',interval:'5m',limit:1000,
 methods:['SQUEEZE_BREAK','EXHAUSTION_RECLAIM','TREND_PULLBACK'],
 splitFraction:.6,spreadBps:4,takerBpsPerSide:8,slippageBpsPerSide:3,
 stressBps:10,stopATR:1,takeATR:2.5,passive:Object.freeze({makerFeeBps:2,offsetATR:.3,expiryBars:2,tradeThroughBps:2}),ordersSent:0,changesLive:false
});
export function edgeBars(raw,now){
 if(!Array.isArray(raw)||raw.length>1000)throw Error('BAD_WEEX_HISTORY');
 const map=new Map();
 for(const r of raw){
  if(!Array.isArray(r)||r.length<6)continue;
  const [time,open,high,low,close,volume]=r.slice(0,6).map(Number);
  if(!Number.isSafeInteger(time)||time<=0||time%STEP!==0||time+STEP>now-1000||
    time<now-8*86400000||![open,high,low,close].every(pos)||
    high<Math.max(open,close)||low>Math.min(open,close)||!finite(volume)||volume<0)continue;
  map.set(time,{time,closeTime:time+STEP,open,high,low,close,volume});
 }
 return [...map.values()].sort((a,b)=>a.time-b.time);
}
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const ema=(a,n)=>a.slice(n).reduce((v,x)=>v+2/(n+1)*(x-v),mean(a.slice(0,n)));
const contiguous=a=>a.every((b,i)=>!i||b.time===a[i-1].closeTime);
const atr=(a,n=14)=>mean(a.slice(-n).map((b,i)=>{const prev=a[a.length-n+i-1];return Math.max(b.high-b.low,Math.abs(b.high-prev.close),Math.abs(b.low-prev.close));}));
const bounds=Object.freeze({
 CRYPTO:{compression:.8,expansion:1.05,volume:1.15,exhaustion:2.1},
 METALS:{compression:.85,expansion:1,volume:0,exhaustion:1.8},
 FX:{compression:.85,expansion:1,volume:0,exhaustion:1.8},
 EQUITY:{compression:.85,expansion:1.05,volume:1.15,exhaustion:2.0}
});
export function edgeCandidates(symbol,history){
 const g=marketClass(symbol),p=bounds[g];
 if(!p||!Array.isArray(history)||history.length<61)return [];
 const rows=history.slice(-61),b=rows.at(-1),prev=rows.at(-2);
 if(!contiguous(rows)||!sessionForMarket(g,b.closeTime))return [];
 const old=rows.slice(0,-1),close=old.map(x=>x.close),a=atr(old),r=b.high-b.low;
 if(!pos(a)||!pos(r))return [];
 const last=rows.slice(-13,-1),recent=rows.slice(-7,-1),reference=rows.slice(-49,-13);
 const hi=Math.max(...last.map(x=>x.high)),lo=Math.min(...last.map(x=>x.low));
 const volumeAvg=mean(old.slice(-20).map(x=>x.volume));
 const volOk=p.volume===0||volumeAvg>0&&b.volume/volumeAvg>=p.volume;
 const body=Math.abs(b.close-b.open)/r;
 const fast=ema(close,20),slow=ema(close,50);
 const nowFast=ema([...close,b.close],20);
 const side=b.close>b.open?'LONG':b.close<b.open?'SHORT':null;
 const sign=side==='LONG'?1:-1;
 if(!side)return [];
 const reject=side==='LONG'?(b.high-b.close)/r:(b.close-b.low)/r;
 if(reject>.45||body<.25||r>3.5*a)return [];
 const candidates=[];
 const add=method=>candidates.push({method,symbol,group:g,direction:side,
  at:b.closeTime,reference:b.close,atr:a,holdMinutes:marketHoldMinutes(symbol)});
 const level=side==='LONG'?hi:lo;
 const compressed=mean(recent.map(x=>x.high-x.low))<=p.compression*mean(reference.map(x=>x.high-x.low));
 if(compressed&&r>=p.expansion*a&&sign*(b.close-level)>.05*a&&sign*(b.close-level)<=.75*a&&volOk)
  add('SQUEEZE_BREAK');
 // Fade a prior six-bar impulse, only after a directional reclaim candle.
 const priorMove=prev.close-rows.at(-8).close;
 const extreme=side==='LONG'?Math.min(...recent.map(x=>x.low)):Math.max(...recent.map(x=>x.high));
 if(sign*priorMove<=-p.exhaustion*a&&sign*(b.close-prev.close)>=.35*a&&
    sign*(b.close-extreme)>.3*a&&sign*(b.close-extreme)<=1.8*a)
  add('EXHAUSTION_RECLAIM');
 // Pullback in pre-existing 5m trend; not the identical 1m trigger in #256.
 if(sign*(fast-slow)>.15*a&&sign*(prev.close-fast)<=0&&sign*(b.close-nowFast)>0&&
   Math.abs(b.close-nowFast)<=.75*a&&sign*(b.close-prev.close)>0&&volOk)
  add('TREND_PULLBACK');
 return candidates;
}
export function edgeOutcome(s,future){
 const n=s?.holdMinutes/5;
 if(!s||!Number.isInteger(n)||!Array.isArray(future)||future.length!==n||
   !contiguous(future)||future[0]?.time!==s.at||!pos(s.atr)||!['LONG','SHORT'].includes(s.direction))
  return {status:'MISSING'};
 const mid=future[0].open,side=s.direction==='LONG'?1:-1;
 if(!pos(mid)||Math.abs(mid-s.reference)>.5*s.atr)return {status:'GAP'};
 const stop=mid-side*s.atr,take=mid+side*2.5*s.atr;
 if(!pos(stop)||!pos(take))return {status:'BAD_BRACKET'};
 const half=.0002;
 const cost=assessNetCosts({exchange:'WEEX',direction:s.direction,entryMid:mid,
  stop,take,bid:mid*(1-half),ask:mid*(1+half)});
 let exit=future.at(-1).close,status='TIMEOUT';
 for(const b of future){
  if(side*(b.open-stop)<=0){exit=b.open;status='SL';break;}
  if(side*(b.open-take)>=0){exit=take;status='TP';break;}
  const sl=side===1?b.low<=stop:b.high>=stop;
  const tp=side===1?b.high>=take:b.low<=take;
  if(sl){exit=stop;status=tp?'AMBIGUOUS_AS_SL':'SL';break;}
  if(tp){exit=take;status='TP';break;}
 }
 const net=price=>{
  const entryFill=mid*(1+side*half)*(1+side*.0003);
  const outFill=price*(1-side*half)*(1-side*.0003);
  return round(10000*(side*(outFill-entryFill)-.0008*(entryFill+outFill))/mid);
 };
 return {status,costPass:cost?.status==='PASS_ESTIMATE',
  netBps:net(exit),markNetBps:net(future.at(-1).close),
  grossMarkBps:round(10000*side*(future.at(-1).close-mid)/mid)};
}
// Separate hypothetical post-only execution arm. A touch does not count
// as a fill. A trade-through is still only a proxy (queue/latency unknown).
export function passiveEdgeOutcome(s,future){
 const n=s?.holdMinutes/5;
 if(!s||!Number.isInteger(n)||!Array.isArray(future)||future.length!==n+2||
  !contiguous(future)||future[0]?.time!==s.at||!pos(s.atr)||!['LONG','SHORT'].includes(s.direction))
  return {status:'MISSING'};
 const side=s.direction==='LONG'?1:-1,limit=s.reference-side*.3*s.atr;
 if(!pos(limit)||!pos(future[0].open)||side*(future[0].open-limit)<=0)return {status:'NOT_POST_ONLY'};
 const stop=limit-side*s.atr,take=limit+side*2.5*s.atr;
 if(!pos(stop)||!pos(take))return {status:'BAD_BRACKET'};
 let fill=-1;
 for(let i=0;i<2;i++){
  const b=future[i],extreme=side===1?b.low:b.high;
  if(side*(extreme-limit)<=-limit*.0002){fill=i;break;}
 }
 if(fill===-1)return {status:'UNFILLED'};
 // Fee and spread hurdle for adverse taker stop versus maker target.
 const stopFill=stop*(1-side*.0002)*(1-side*.0003);
 const loss=side*(limit-stopFill)+.0002*limit+.0008*stopFill;
 const reward=side*(take-limit)-.0002*(limit+take);
 const costPass=loss>0&&reward/loss>=1.3;
 let exit=future[fill+n-1].close,status='TIMEOUT',makerExit=false;
 for(let i=fill;i<fill+n;i++){
  const b=future[i];
  if(side*(b.open-stop)<=0){exit=b.open;status='SL';break;}
  if(side*(side===1?b.low-stop:b.high-stop)<=0){exit=stop;status='SL';break;}
  // Cannot know whether target occurred AFTER the entry within the fill candle.
  if(i===fill)continue;
  const ext=side===1?b.high:b.low;
  if(side*(ext-take)>=take*.0002){exit=take;status='TP';makerExit=true;break;}
 }
 const actualExit=makerExit?exit:exit*(1-side*.0002)*(1-side*.0003);
 const netBps=round(10000*(side*(actualExit-limit)-limit*.0002-actualExit*(makerExit?.0002:.0008))/limit);
 const mark=future[fill+n-1].close*(1-side*.0002)*(1-side*.0003);
 const markNetBps=round(10000*(side*(mark-limit)-limit*.0002-mark*.0008)/limit);
 return {status,costPass,netBps,markNetBps,filled:true,fillDelayBars:fill+1};
}
function stats(rows){
 const a=rows.filter(x=>finite(x.netBps)),n=a.length,net=a.map(x=>x.netBps);
 const daily=new Map();
 for(const x of a){const d=Math.floor(x.at/86400000);const v=daily.get(d)??[];v.push(x.netBps);daily.set(d,v);}
 return {candidates:rows.length,n,missing:rows.length-n,positive:a.filter(x=>x.netBps>0).length,
  days:daily.size,netSumBps:n?round(net.reduce((s,x)=>s+x,0)):0,
  meanNetBps:n?round(mean(net)):null,meanStressBps:n?round(mean(net)-EDGE_POLICY.stressBps):null,
  meanMarkNetBps:n?round(mean(a.map(x=>x.markNetBps))):null,
  positiveStressDays:[...daily.values()].filter(x=>mean(x)>EDGE_POLICY.stressBps).length};
}
export function replayProEdge(symbol,bars){
 if(!marketClass(symbol)||!Array.isArray(bars)||bars.length<120)throw Error('INSUFFICIENT_HISTORY');
 const cut=bars[Math.floor(bars.length*EDGE_POLICY.splitFraction)].time,hold=marketHoldMinutes(symbol);
 const by=Object.fromEntries(EDGE_POLICY.methods.map(k=>[k,[]])),passive=Object.fromEntries(EDGE_POLICY.methods.map(k=>[k,[]])),last=new Map();
 for(let i=60;i+hold/5+2<bars.length;i++){
  for(const s of edgeCandidates(symbol,bars.slice(i-60,i+1))){
   if(s.at-(last.get(s.method)??-Infinity)<(hold+10)*60000)continue;
   last.set(s.method,s.at);
   const r=edgeOutcome(s,bars.slice(i+1,i+1+hold/5));
   by[s.method].push({...r,direction:s.direction,at:s.at});
   passive[s.method].push({...passiveEdgeOutcome(s,bars.slice(i+1,i+1+hold/5+2)),direction:s.direction,at:s.at});
  }
 }
 const summarize=a=>({all:stats(a),train:stats(a.filter(r=>r.at+(hold+10)*60000<=cut)),
  holdout:stats(a.filter(r=>r.at>=cut))});
 return {policy:EDGE_POLICY,symbol,group:marketClass(symbol),holdMinutes:hold,bars:bars.length,
  oldest:bars[0].time,newest:bars.at(-1).closeTime,splitAt:cut,
  methods:Object.fromEntries(Object.entries(by).map(([m,rows])=>[m,{
   directionOnly:summarize(rows),economic:summarize(rows.filter(r=>r.costPass===true)),
   byDirection:Object.fromEntries(['LONG','SHORT'].map(d=>[d,summarize(rows.filter(r=>r.costPass&&r.direction===d))])),
   passive:{all:summarize(passive[m]),economic:summarize(passive[m].filter(r=>r.costPass)),unfilled:passive[m].filter(r=>r.status==='UNFILLED'||r.status==='NOT_POST_ONLY').length}
  }])),
  warning:'Historical next 5m open proxy, assumed 4bps spread, 8bps fees + 3bps slippage each side; adverse same-bar ordering, funding and fills unknown. No production authorization. Passive arm assumes maker entry 2bps only after price trades strictly through the limit by 2bps, cancels after 10m, maker TP only after later trade-through; actual fills, fees and queue priority unknown. Same short history may overlap earlier studies.'};
}
export async function handleProEdge(req,res,symbols,{fetchImpl=fetch,now=Date.now()}={}){
 res.setHeader('Cache-Control','public, s-maxage=120, stale-while-revalidate=120');
 res.setHeader('X-Content-Type-Options','nosniff');
 const symbol=req.query?.symbol;
 if(req.method!=='GET'||typeof symbol!=='string'||!symbols.includes(symbol))
  return res.status(400).json({error:'Choose a supported WEEX symbol'});
 try{
  const r=await fetchImpl('https://api-contract.weex.com/capi/v3/market/klines?symbol='+encodeURIComponent(symbol)+'&interval=5m&limit=1000',
   {cache:'no-store',signal:AbortSignal.timeout(10000),headers:{Accept:'application/json'}});
  if(!r.ok)throw Error('WEEX_HTTP_'+r.status);
  const body=await r.text();if(body.length>650000)throw Error('OVERSIZE');
  const raw=JSON.parse(body),bars=edgeBars(Array.isArray(raw)?raw:raw?.data,now);
  if(!bars.length||now-bars.at(-1).closeTime>15*60000)throw Error('STALE_WEEX_HISTORY');
  return res.status(200).json(replayProEdge(symbol,bars));
 }catch(e){return res.status(503).json({error:'WEEX history unavailable',symbol,reason:String(e.message??e).slice(0,80)});}
}
