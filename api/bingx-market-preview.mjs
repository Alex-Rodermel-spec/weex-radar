// Preview-only public market adapter. No private API, orders, push, cron or storage.
import {MEMORY_SYMBOLS,memoryGroup} from '../memory-universe.mjs';
import {_test as radar} from './signals.mjs';
import {buildStandaloneForecast} from '../lib/standalone-forecast.mjs';
import {evaluateMarketEntry} from '../lib/mega-market-entry.mjs';
import {stepFibZones} from '../lib/fib-context.mjs';
const HOST='https://open-api.bingx.com';
const M=60000,intervals={'1m':1,'5m':5,'15m':15,'1h':60,'4h':240,'1d':1440,'1w':10080};
const number=x=>typeof x==='number'||typeof x==='string'&&x.trim()?Number(x):NaN;
const pos=x=>Number.isFinite(x)&&x>0;
const finite=x=>Number.isFinite(x)?x:null;
export const toBingX=s=>MEMORY_SYMBOLS.includes(s)?s.replace(/USDT$/,'-USDT'):null;
async function get(path,params={},fetchImpl=fetch){
 const url=new URL('/openApi/swap/'+path,HOST);
 for(const [k,v] of Object.entries(params))url.searchParams.set(k,String(v));
 const r=await fetchImpl(url,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000),headers:{Accept:'application/json'}});
 if(!r.ok)throw Error('HTTP_'+r.status);
 const v=await r.json();if(v?.code!==0||v.data==null)throw Error('BINGX_'+String(v?.code??'BAD_RESPONSE'));
 return v.data;
}
export function normalizeCandles(raw,interval,now){
 const dt=intervals[interval]*M;if(!dt||!Array.isArray(raw))throw Error('BAD_CANDLES');
 const map=new Map(),seen=new Set();let rejected=0,open=0;
 for(const x of raw){
  const a=Array.isArray(x),t=number(a?x[0]:x.time??x.openTime);
  const [o,h,l,c,v]= (a?x.slice(1,6):[x.open,x.high,x.low,x.close,x.volume]).map(number);
  const b=number(a?x[9]:x.takerBuyVolume??x.takerBuyBaseAssetVolume);
  if(!Number.isSafeInteger(t)||t<=0||![o,h,l,c].every(pos)||h<Math.max(o,l,c)||l>Math.min(o,h,c)||!Number.isFinite(v)||v<0){rejected++;continue;}
  if(t+dt>now){open++;continue;}
  if(seen.has(t)){map.delete(t);rejected++;continue;}seen.add(t);
  const reported=number(a?x[6]:x.closeTime);
  if(Number.isFinite(reported)&&![t+dt,t+dt-1].includes(reported)){rejected++;continue;}
  map.set(t,{t,o,h,l,c,v,b:Number.isFinite(b)&&b>=0&&b<=v?b:null});
 }
 const bars=[...map.values()].sort((a,b)=>a.t-b.t);
 let gaps=0;for(let i=1;i<bars.length;i++)if(bars[i].t-bars[i-1].t!==dt)gaps++;
 return {interval,bars,rejected,open,gaps,latestClose:bars.length?bars.at(-1).t+dt:null,flowBars:bars.filter(x=>x.b!==null).length};
}
export function normalizeDepth(raw){
 const side=(a,desc)=>{if(!Array.isArray(a)||!a.length)return null;const p=a.map(x=>[number(x[0]),number(x[1])]);if(p.some(x=>!pos(x[0])||!pos(x[1])))return null;return p.sort((a,b)=>desc?b[0]-a[0]:a[0]-b[0]);};
 const bids=side(raw?.bids,true),asks=side(raw?.asks,false);
 if(!bids||!asks||asks[0][0]<=bids[0][0])throw Error('INVALID_BOOK');
 const bid=bids[0][0],ask=asks[0][0];return {bid,ask,spreadBps:10000*(ask-bid)/((bid+ask)/2),bidLevels:bids.length,askLevels:asks.length,exchangeTime:finite(number(raw.T??raw.time))};
}
export function summarizeTrades(raw){
 if(!Array.isArray(raw))throw Error('BAD_TRADES');
 const a=raw.filter(t=>typeof t.isBuyerMaker==='boolean'&&pos(number(t.price))&&pos(number(t.qty))&&Number.isSafeInteger(number(t.time??t.ts)));
 const buy=a.filter(t=>!t.isBuyerMaker).reduce((s,t)=>s+number(t.qty),0),sell=a.filter(t=>t.isBuyerMaker).reduce((s,t)=>s+number(t.qty),0);
 return {received:raw.length,valid:a.length,buyVolume:buy,sellVolume:sell,buyShare:buy+sell?buy/(buy+sell):null,oldest:a.length?Math.min(...a.map(t=>number(t.time??t.ts))):null,newest:a.length?Math.max(...a.map(t=>number(t.time??t.ts))):null,completeHistory:false};
}

const toModel=(bars,n)=>bars.map(x=>({time:x.t,closeTime:x.t+n*M,open:x.o,high:x.h,low:x.l,close:x.c,volume:x.v,takerBuyVolume:x.b}));
const tailAt=(a,n,at)=>{const end=Math.floor(at/(n*M))*n*M;let b=a.filter(x=>x.t+n*M<=end);if(!b.length||b.at(-1).t+n*M!==end)return [];let i=b.length-1;while(i>0&&b[i].t-b[i-1].t===n*M)i--;return b.slice(i);};
async function loadBars(s,frames,at){
 const out=await Promise.all(frames.map(async ([i,limit])=>[i,normalizeCandles(await get('v3/quote/klines',{symbol:s,interval:i,limit}),i,at)]));
 return Object.fromEntries(out);
}
// Price-only version of #298 structural pivots. Never substitute zero taker volume.
export function pricePivots(bars,n,at,right=2){
 const dt=n*M,p=[];
 for(let i=2;i+right<bars.length;i++){
  const a=bars.slice(i-2,i+right+1),x=a[2],known=x.t+(right+1)*dt;
  if(known>at||a.some((b,j)=>b.t!==x.t+(j-2)*dt))continue;
  if(a.every((b,j)=>j===2||b.h<x.h))p.push({kind:'H',t:x.t,price:x.h,confirmedAt:known});
  if(a.every((b,j)=>j===2||b.l>x.l))p.push({kind:'L',t:x.t,price:x.l,confirmedAt:known});
 }return p;
}
export function priceContext(bars,n,at){
 const h=tailAt(bars,n,at).slice(-100);if(h.length<12)return null;
 const p=pricePivots(h,n,at),high=p.filter(x=>x.kind==='H').slice(-2),low=p.filter(x=>x.kind==='L').slice(-2);
 if(high.length!==2||low.length!==2)return null;
 const d=high[1].price>high[0].price&&low[1].price>low[0].price?1:high[1].price<high[0].price&&low[1].price<low[0].price?-1:0;
 if(!d)return null;
 const top=d===1?high[1]:low[1],origin=p.filter(x=>x.kind===(d===1?'L':'H')&&x.t<top.t).at(-1);
 if(!origin)return null;const span=d*(top.price-origin.price);if(!pos(span))return null;
 const a=top.price-d*.618*span,b=top.price-d*.382*span;
 return {at,d,origin:origin.price,extreme:top.price,fib:[Math.min(a,b),Math.max(a,b)],confirmedAt:Math.max(...high.map(x=>x.confirmedAt),...low.map(x=>x.confirmedAt),origin.confirmedAt)};
}
export function priceChoch(bars,n,at,d,right=1){
 const dt=n*M,a=tailAt(bars,n,at).slice(-60);
 if(at%dt)return {reason:'WAIT_CANDLE_CLOSE',hit:null};
 if(a.length<12)return {reason:'HISTORY_MISSING',hit:null};
 const p=pricePivots(a,n,at-dt,right),h=p.filter(x=>x.kind==='H').slice(-2),l=p.filter(x=>x.kind==='L').slice(-2);
 if(h.length!==2||l.length!==2)return {reason:'PIVOTS_MISSING',hit:null};
 if(d*(h[1].price-h[0].price)>=0||d*(l[1].price-l[0].price)>=0)return {reason:'NO_OPPOSITE_STRUCTURE',hit:null};
 const pivot=(d===1?h:l)[1],last=a.at(-1),prev=a.at(-2);
 if(d*(last.c-pivot.price)<=0||d*(prev.c-pivot.price)>0)return {reason:'NO_FRESH_CROSS',hit:null};
 return {reason:'BREAK_OBSERVED',hit:{at,level:pivot.price,pivotKnownAt:pivot.confirmedAt,pressure:null}};
}
export function pairedFibReplay(data,at){
 const one=data['1m'].bars,five=data['5m'].bars,h=data['1h'].bars,four=data['4h'].bars;
 const end=one.at(-1)?.t+M;if(!Number.isFinite(end)||at-end>2*M)throw Error('STALE_MINUTE');
 const first=Math.max(end-720*M,one[0].t+220*M),map=new Map(one.map(b=>[b.t,b]));
 let prior=null,lastEnd=0,previous=null,checks=0,covered=0,pending=0;const reasons={},events=[];
 const count=k=>reasons[k]=(reasons[k]??0)+1;
 for(const b of one){
  const t=b.t+M;if(previous!==null&&t!==previous+M)prior=null;previous=t;
  const c={60:priceContext(h,60,t),240:priceContext(four,240,t)};
  prior=stepFibZones(prior,c,{live:{time:t},closedBars:[b]});
  if(t<first||t%(5*M))continue;checks++;
  const zones=[60,240].map(n=>prior[n]).filter(z=>z.slot===t&&[1,-1].includes(z.d)&&['WAIT_PULLBACK','TOUCHED','EXPIRED'].includes(z.state));
  const dirs=[...new Set(zones.map(z=>z.d))];
  if(!dirs.length){count('NO_VALID_CONTEXT');continue;}if(dirs.length!==1){count('DIRECTION_CONFLICT');continue;}
  const d=dirs[0],q=priceChoch(five,5,t,d);
  if(['HISTORY_MISSING','PIVOTS_MISSING'].includes(q.reason)){count(q.reason);continue;}
  covered++;count(q.reason);if(!q.hit)continue;
  const entry=t+2*M,exit=entry+60*M;
  if(entry<lastEnd){count('COMMON_OVERLAP');continue;}lastEnd=exit;
  const touch=zones.some(z=>z.state==='TOUCHED'&&Number.isSafeInteger(z.touchAt)&&z.touchAt<t&&t-z.touchAt<=15*M);
  if(exit>end){pending++;continue;}
  const path=Array.from({length:60},(_,j)=>map.get(entry+j*M));
  if(!path.every(Boolean)){count('MISSING_OUTCOME');continue;}
  const e=path[0].o,gross=10000*d*(path.at(-1).c/e-1);
  events.push({t,d,touch,entry,exit,grossBps:gross,netBps:gross-26,stressBps:gross-36});
 }
 const stats=a=>({entered:a.length,positive:a.filter(x=>x.netBps>0).length,nonPositive:a.filter(x=>x.netBps<=0).length,meanNetBps:a.length?a.reduce((s,x)=>s+x.netBps,0)/a.length:null,sumNetBps:a.reduce((s,x)=>s+x.netBps,0)});
 return {policy:'bingx-price-only-fib-ab-v1',first,end,checks,covered,pending,reasons,A:stats(events.filter(x=>x.touch)),B:stats(events),added:stats(events.filter(x=>!x.touch)),events,flowUsed:false,costBps:26,stressBps:36,readyForPromotion:false};
}
async function brain(s,symbol,at){
 const [data,book]=await Promise.all([loadBars(s,[['1m',125],['5m',125],['15m',125]],at),get('v2/quote/depth',{symbol:s,limit:20}).then(normalizeDepth).catch(()=>null)]);
 const now=Date.now(),one=toModel(tailAt(data['1m'].bars,1,at),1),five=toModel(tailAt(data['5m'].bars,5,at),5),fifteen=toModel(tailAt(data['15m'].bars,15,at),15);
 if(one.length<65||five.length<101||fifteen.length<60||now-one.at(-1).closeTime>90000||Math.floor((now-1000)/M)*M!==one.at(-1).closeTime)throw Error('INCOMPLETE_OR_STALE_CLOSED_CONTEXT');
 for(const a of [five,fifteen]){
  const close=one.find(x=>x.closeTime===a.at(-1).closeTime);
  if(!close||Math.abs(close.close-a.at(-1).close)>Math.max(1e-10,close.close*1e-7))throw Error('TIMEFRAME_MISMATCH');
 }
 const mid=book&&book.exchangeTime!==null&&now-book.exchangeTime>=0&&now-book.exchangeTime<10000?(book.bid+book.ask)/2:null;
 const a=radar.getAnalysis(five,fifteen,mid,now);
 const f=buildStandaloneForecast(one,five,now,symbol);
 const e=evaluateMarketEntry(symbol,one,five,fifteen,now);
 return {policy:'bingx-existing-brain-preview-v1',observedAt:now,closedAt:one.at(-1).closeTime,quoteFresh:mid!==null,book,
 radar:{direction:a.direction,level:a.level,stage:a.filterDiagnostic?.stage,reason:a.reason,indicators:a.indicators,expiresAt:a.expiresAt},
 forecast:{available:f.available,reason:f.reason??null,direction:f.combinedDirection??null,alignment:f.alignment??null,timeframes:f.timeframes?.map(x=>({minutes:x.intervalMinutes,direction:x.direction,closedAt:x.closedAt}))??[],v5:f.forecastV5??null},
 early:{state:e.state,reason:e.reason??null,direction:e.direction??null,method:e.method??null,flowConfirmation:null},
 flow:{closedTakerVolume:'UNAVAILABLE',usedForEntry:false},notTrade:true,readyForPromotion:false,ordersSent:0};
}

export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='GET')return res.status(405).json({error:'GET only'});
 const symbol=req.query?.symbol,mode=req.query?.mode??'inventory';
 const base={exchange:'BingX',policy:'bingx-public-preview-v1',notTrade:true,readyForPromotion:false};
 try{
  if(mode==='inventory'){
   const raw=await get('v2/quote/contracts');if(!Array.isArray(raw)||!raw.length)throw Error('EMPTY_CONTRACTS');
   const map=new Map(raw.map(x=>[x.symbol,x]));
   const markets=MEMORY_SYMBOLS.map(s=>{const c=map.get(toBingX(s));return {symbol:s,group:memoryGroup(s),bingxSymbol:toBingX(s),listed:!!c,active:c?number(c.status)===1:null,makerFee:finite(number(c?.makerFeeRate)),takerFee:finite(number(c?.takerFeeRate)),apiOpen:c?.apiStateOpen??null};});
   return res.status(200).json({...base,observedAt:Date.now(),totalContracts:raw.length,markets,listed:markets.filter(x=>x.listed).length,active:markets.filter(x=>x.active).length});
  }
  const s=toBingX(symbol);if(!s)return res.status(400).json({...base,error:'Choose a supported symbol'});
  const attempt=async(fn)=>{try{return {ok:true,...await fn()}}catch(e){return {ok:false,error:String(e.message).slice(0,100)}}};
  if(mode==='brain')return res.status(200).json({...base,symbol,bingxSymbol:s,...await brain(s,symbol,Date.now()-1000)});
  if(mode==='fib-ab'){const at=Date.now()-1000;const data=await loadBars(s,[['1m',1000],['5m',250],['1h',100],['4h',80]],at);return res.status(200).json({...base,symbol,bingxSymbol:s,...pairedFibReplay(data,at)});}
  if(mode==='candles'){
   const interval=req.query?.interval??'5m';if(!intervals[interval])return res.status(400).json({...base,error:'Unsupported interval'});
   const raw=await get('v3/quote/klines',{symbol:s,interval,limit:125});
   const now=Date.now(),q=normalizeCandles(raw,interval,now);
   return res.status(200).json({...base,symbol,bingxSymbol:s,observedAt:now,interval,count:q.bars.length,latestClose:q.latestClose,ageMs:q.latestClose===null?null:now-q.latestClose,gaps:q.gaps,rejected:q.rejected,open:q.open,flowBars:q.flowBars,last:q.bars.at(-1)??null});
  }
  if(mode==='microstructure'){
   const depth=await attempt(async()=>normalizeDepth(await get('v2/quote/depth',{symbol:s,limit:20})));
   const trades=await attempt(async()=>summarizeTrades(await get('v2/quote/trades',{symbol:s,limit:100})));
   return res.status(200).json({...base,symbol,bingxSymbol:s,observedAt:Date.now(),depth,trades});
  }
  return res.status(400).json({...base,error:'Unsupported mode'});
 }catch(e){return res.status(503).json({...base,error:String(e.message).slice(0,100)});}
}
