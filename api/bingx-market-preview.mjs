// Preview-only public market adapter. No private API, orders, push, cron or storage.
import {MEMORY_SYMBOLS,memoryGroup} from '../memory-universe.mjs';
import {_test as radar} from './signals.mjs';
import {buildStandaloneForecast} from '../lib/standalone-forecast.mjs';
import {evaluateMarketEntry} from '../lib/mega-market-entry.mjs';
import {stepFibZones} from '../lib/fib-context.mjs';
import {dynamicEntryPlan} from '../lib/dynamic-entry-plan.mjs';
import {isolatedE2E,TEST_RUN} from '../lib/bingx-e2e-preview.mjs';
import {assessNetCosts} from '../lib/net-costs.mjs';
import {adviseSymbol} from '../lib/advisor.mjs';
import {phoneGate} from '../lib/directional-notification-policy.mjs';
import {cycle,cycleDecision,cycleStatus,cycleLatest} from '../lib/bingx-cycle-preview.mjs';
import {buildLiveRest,liveRestSupports} from '../bingx-live-rest.mjs';
import {liveContract} from '../bingx-live-symbols.mjs';
import {matchEarlyRadar} from '../lib/bingx-early-lead.mjs';
import {DESKTOP_TRADFI} from '../bingx-desktop-markets.mjs';
import {historicalTest,historyRead,tradfiSave,tradfiRead,tradfiDesktopRead,tradfiOverviewRead,authorizedResearch} from '../lib/bingx-additional-research.mjs';
import {ORIGINAL_PILOT_END,restartWindow,acceptsRestartSlot} from '../lib/bingx-radar-window.mjs';
const HOST='https://open-api.bingx.com';
const M=60000,intervals={'1m':1,'5m':5,'15m':15,'1h':60,'4h':240,'1d':1440,'1w':10080};
const number=x=>typeof x==='number'||typeof x==='string'&&x.trim()?Number(x):NaN;
const pos=x=>Number.isFinite(x)&&x>0;
const finite=x=>Number.isFinite(x)?x:null;
export const toBingX=s=>MEMORY_SYMBOLS.includes(s)?s.replace(/USDT$/,'-USDT'):null;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
// Retry only known transient overload responses. No infinite retries or fallback exchange.
async function get(path,params={},fetchImpl=fetch,{scheduled=false,wait=sleep,random=Math.random}={}){
 const url=new URL('/openApi/swap/'+path,HOST);
 for(const [k,v] of Object.entries(params))url.searchParams.set(k,String(v));
 const attempts=scheduled?3:2;
 for(let attempt=0;attempt<attempts;attempt++){
  if(scheduled)await wait(250+Math.floor(random()*250));
  let reason;
  try{
   const r=await fetchImpl(url,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(4500),headers:{Accept:'application/json'}});
   if(!r.ok)reason='HTTP_'+r.status;
   else{const v=await r.json();if(v?.code===0&&v.data!=null)return v.data;reason='BINGX_'+String(v?.code??'BAD_RESPONSE');}
  }catch(e){reason=e?.name==='TimeoutError'||e?.name==='AbortError'?'BINGX_TIMEOUT':'BINGX_NETWORK_OR_PARSE';}
  const retry=/^(BINGX_100410|BINGX_TIMEOUT|BINGX_NETWORK_OR_PARSE|HTTP_429|HTTP_5[0-9][0-9])$/.test(reason);
  console.warn('BINGX_FETCH '+JSON.stringify({path,symbol:params.symbol??null,interval:params.interval??null,reason,attempt:attempt+1,retry:retry&&attempt+1<attempts}));
  if(!retry||attempt+1===attempts){const e=Error(reason);e.detail={path,symbol:params.symbol??null,interval:params.interval??null,attempts:attempt+1};throw e}
  await wait(scheduled?1500*(attempt+1)+Math.floor(random()*700):900);
 }
 throw Error('BINGX_RETRY_EXHAUSTED');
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
async function loadBars(s,frames,at,fetchPublic=get){
 const out={};for(const [i,limit] of frames){out[i]=normalizeCandles(await fetchPublic('v3/quote/klines',{symbol:s,interval:i,limit}),i,at);}
 return out;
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
export function priceContext(bars,n,at,right=2){
 const h=tailAt(bars,n,at).slice(-100);if(h.length<12)return null;
 const p=pricePivots(h,n,at,right),high=p.filter(x=>x.kind==='H').slice(-2),low=p.filter(x=>x.kind==='L').slice(-2);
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
 return {reason:'BREAK_OBSERVED',hit:{at,level:pivot.price,pivotTime:pivot.t,pivotKnownAt:pivot.confirmedAt,pressure:null}};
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

// Price-only research context: same direction threshold as existing MTF describe.
// Unknown taker buy volume remains null and never qualifies a flow gate.
export function priceAggregate(bars,source,target,at,count=4){
 if(target%source||!Number.isSafeInteger(at))return null;
 const d=target*M,s=source*M,end=Math.floor(at/d)*d,map=new Map();
 for(const b of bars??[]){if(map.has(b.t)){map.set(b.t,null);continue}map.set(b.t,b);}
 const result=[];
 for(let t=end-count*d;t<end;t+=d){
  const a=[];for(let u=t;u<t+d;u+=s){const b=map.get(u);if(!b||![b.o,b.h,b.l,b.c].every(pos)||b.h<Math.max(b.o,b.c,b.l)||b.l>Math.min(b.o,b.c)||!Number.isFinite(b.v)||b.v<0)return null;a.push(b);}
  result.push({t,o:a[0].o,h:Math.max(...a.map(b=>b.h)),l:Math.min(...a.map(b=>b.l)),c:a.at(-1).c,v:a.reduce((z,b)=>z+b.v,0),b:null});
 }
 return result;
}
const priceFrame=(bars,n,at)=>{
 const a=priceAggregate(bars,n,n,at,4);if(!a)return null;
 const move=10000*(a.at(-1).c/a[0].o-1),scale=a.slice(0,-1).reduce((s,b)=>s+10000*(b.h/b.l-1),0)/3,threshold=Math.max(5,scale*.35);
 return {end:a.at(-1).t+n*M,dir:move>=threshold?1:move<=-threshold?-1:0,buyShare:null};
};
// Display-only context: aggregate complete closed bars already fetched by brain.
export function bingxDisplayFrames(data,at){
 const out={};
 for(const n of [1,3,5,15,30,60,240]){
  const source=n<=3?1:n===5?5:15;
  const bars=priceAggregate(data[source+'m']?.bars,source,n,at,4);
  out[n]=bars?priceFrame(bars,n,at):null;
 }
 return out;
}
export function bingxTimer(data,at,now){
 const slot=data['1m'].bars.at(-1)?.t+M,frames={5:priceFrame(data['5m'].bars,5,slot),15:priceFrame(data['15m'].bars,15,slot)};
 const row={at:now,live:{time:slot},mtf:{frames},closedBars:data['1m'].bars,sessionPreference:'UNKNOWN'};
 // 26 bps retained solely for comparisons against previous research. Not actual BingX fees.
 return {...dynamicEntryPlan(row,now,{aggregate:priceAggregate,costBps:26}),exchange:'BingX',priceOnly:true,flowUsed:false,costModel:'COMMON_26BPS_RESEARCH_PROXY',signalPermission:false};
}
const UNIVERSE=MEMORY_SYMBOLS.filter(s=>memoryGroup(s)==='CRYPTO'||s==='XAUTUSDT');
const SHARD_SIZE=3;
async function scanShard(shard,{journalRead=true,scheduledAt=null}={}){
 if(!Number.isInteger(shard)||shard<0||shard>=Math.ceil(UNIVERSE.length/SHARD_SIZE))throw Error('INVALID_SHARD');
 const startedAt=Date.now(),rows=[];
 for(const symbol of UNIVERSE.slice(shard*SHARD_SIZE,(shard+1)*SHARD_SIZE)){
  if(Date.now()-startedAt>22000){rows.push({symbol,status:'UNAVAILABLE',error:'SHARD_BUDGET'});continue;}
  try{const b=await brainRetry(toBingX(symbol),symbol,{scheduled:scheduledAt!==null});const preview=cycleDecision(b,symbol);const journal=journalRead?await cycleStatus(symbol,preview.candleCloseTime).catch(()=>null):null;rows.push({symbol,status:'OK',...b,display:journal??{...preview,journalVerified:false},journalAvailable:!!journal});}
  catch(e){rows.push({symbol,status:'UNAVAILABLE',phase:'ACQUIRE',error:String(e.message).slice(0,100),errorDetail:e.detail??null});}
 }
 return {startedAt,finishedAt:Date.now(),shard,shards:Math.ceil(UNIVERSE.length/SHARD_SIZE),maxConcurrentSymbols:1,rows,covered:rows.filter(x=>x.status==='OK').length,notTrade:true,readyForPromotion:false};
}


function confirmAnalysis(symbol,a,book,now){
 const s={...a,symbol,exchange:'BingX',status:'ok'};
 s.costReview=a.direction&&book&&Number.isFinite(a.livePrice)?assessNetCosts({exchange:'BingX',allowBingX:true,feeBpsEachSide:5,direction:a.direction,entryMid:a.livePrice,stop:a.stop,take:a.take,bid:book.bid,ask:book.ask}):null;
 s.advisor=adviseSymbol(s,now,'BingX');
 return {direction:a.direction,gate:phoneGate(s,now,'BingX'),candleCloseTime:a.candleCloseTime,costReview:s.costReview,advisor:s.advisor.status,advisorReason:s.advisor.reason};
}
// Same closed bars and identical price proxy for both arms; never use future candles for selection.
// Candidate omits only WICK filter, fixed before running; no live settings change.
function pairedSettings(data,symbol,at){
 const first=Date.parse('2026-12-08T18:35:00Z'),one=data['1m'].bars,five=data['5m'].bars,fifteen=data['15m'].bars,map=new Map(one.map(b=>[b.t,b]));
 const end=Math.min(at,one.at(-1)?.t+M),events=[],reasons={A:{},B:{}},arms={A:{checks:0,entered:0,positive:0,nonPositive:0,late:0,missed:0,pending:0,sumNetBps:0},B:{checks:0,entered:0,positive:0,nonPositive:0,late:0,missed:0,pending:0,sumNetBps:0}};
 let unknown=0;const moves=[];
 for(const bar of five){
  const t=bar.t+5*M;if(t<=first||t>end)continue;
  const f=toModel(tailAt(five,5,t).slice(-124),5),h=toModel(tailAt(fifteen,15,t).slice(-124),15);
  if(f.length<60||h.length<60||map.get(t-M)?.c!==bar.c){unknown++;continue;}
  const entry=t+M,exit=entry+15*M,path=Array.from({length:15},(_,j)=>map.get(entry+j*M));
  const measured=exit<=end&&path.every(Boolean),price=bar.c,book={bid:price*(1-.0002),ask:price*(1+.0002)};
  const gross=measured?10000*(path.at(-1).c/path[0].o-1):null;
  const priorMove=f.length>=3?10000*(bar.c/f.at(-3).open-1):0;
  const decisions={};
  for(const [key,omit] of [['A',null],['B','WICK']]){
   const k=arms[key];k.checks++;
   const a=radar.getAnalysis(f,h,price,t+1000,omit),q=confirmAnalysis(symbol,a,book,t+1000);
   decisions[key]=q.gate==='PHONE_LONG_SHORT'?q.direction:null;
   const why=q.gate==='NOT_DIRECTIONAL'?a.filterDiagnostic?.stage??q.gate:q.gate;reasons[key][why]=(reasons[key][why]??0)+1;
   if(!decisions[key])continue;
   if(!measured){if(exit>end)k.pending++;else unknown++;continue;}
   const d=q.direction==='LONG'?1:-1,net=d*gross-20;k.entered++;k.sumNetBps+=net;if(net>0)k.positive++;else k.nonPositive++;
   const late=d*priorMove>=50;if(late)k.late++;
   events.push({arm:key,t,direction:q.direction,entry,exit,netBps:net,late,priorMoveBps:priorMove*d});
  }
  if(measured&&Math.abs(gross)-20>=50){const direction=gross>0?'LONG':'SHORT';moves.push({t,direction,grossBps:Math.abs(gross),A:decisions.A,B:decisions.B});for(const key of ['A','B'])if(decisions[key]!==direction)arms[key].missed++;}
 }
 for(const k of Object.values(arms))k.meanNetBps=k.entered?k.sumNetBps/k.entered:null;
 return {protocol:'bingx-5m-wick-ab-v1',firstExclusive:first,end,quoteProxy:'signal candle close; assumed 4bps spread',entryModel:'next minute open after 1 minute delay; 15m fixed exit',costBps:20,feeBps:10,slippageBps:6,spreadBps:4,lateDefinition:'preceding 15m directional move >=50bps',missedDefinition:'forward 15m net move >=50bps without same-direction qualification at anchor; overlapping windows',unknown,arms,reasons,events,moves,settingsChanged:false,readyForPromotion:false};
}

// Desktop migration: reuse original pure chart/overlay calculations, never the WEEX handler.
async function desktopBingxChart(symbol,s,interval){
 if(!(UNIVERSE.includes(symbol)&&toBingX(symbol)===s||Object.hasOwn(DESKTOP_TRADFI,symbol)&&DESKTOP_TRADFI[symbol]===s)||!['1m','3m','5m','15m','30m','1h','4h'].includes(interval))throw Error('CORE_DESKTOP_PREVIEW_ONLY');
 const {desktopCandles,INTERVALS}=await import('./desktop-chart.mjs');
 const native=interval==='3m'?'1m':interval==='30m'?'15m':interval;
 const n=intervals[native],d=INTERVALS[interval],at=Date.now()-1000;
 const raw=await get('v3/quote/klines',{symbol:s,interval:native,limit:interval==='3m'?900:interval==='30m'?1000:500});
 const parsed=normalizeCandles(raw,native,at),tail=tailAt(parsed.bars,n,at);
 let bars=tail;
 if(native!==interval){
  const count=Math.floor(tail.length*n*M/d)-1;
  bars=count>0?priceAggregate(tail,n,d/M,at,Math.min(300,count)):null;
 }
 if(!bars?.length)throw Error('BINGX_CLOSED_HISTORY_UNAVAILABLE');
 const rows=bars.map(b=>[b.t,b.o,b.h,b.l,b.c,b.v,b.t+d-1,null,null,b.b]);
 const chart=desktopCandles(rows,interval,Date.now(),true);
 if(!chart)throw Error('BINGX_CHART_STALE_OR_GAPPED');
 chart.structure.flowSource='BINGX_TAKER_VOLUME_UNKNOWN';
 return {symbol,exchange:'BingX',available:true,notTrade:true,ordersSent:0,...chart,live:null,liveAvailable:false,sourceInterval:native,source:'BINGX_PUBLIC_CLOSED_KLINES',flow:'UNKNOWN'};
}

async function brain(s,symbol,at,fetchPublic=get,{desktop=false}={}){
 const data=await loadBars(s,[['1m',125],['5m',125],['15m',125]],at,fetchPublic);
 const book=await fetchPublic('v2/quote/depth',{symbol:s,limit:20}).then(normalizeDepth).catch(()=>null);
 const now=Date.now(),one=toModel(tailAt(data['1m'].bars,1,at),1),five=toModel(tailAt(data['5m'].bars,5,at),5),fifteen=toModel(tailAt(data['15m'].bars,15,at),15);
 if(one.length<65||five.length<101||fifteen.length<60||now-one.at(-1).closeTime>90000||Math.floor(at/M)*M!==one.at(-1).closeTime)throw Error('INCOMPLETE_OR_STALE_CLOSED_CONTEXT');
 for(const a of [five,fifteen]){
  const close=one.find(x=>x.closeTime===a.at(-1).closeTime);
  if(!close||Math.abs(close.close-a.at(-1).close)>Math.max(1e-10,close.close*1e-7))throw Error('TIMEFRAME_MISMATCH');
 }
 const mid=book&&book.exchangeTime!==null&&now-book.exchangeTime>=0&&now-book.exchangeTime<10000?(book.bid+book.ask)/2:null;
 const a=radar.getAnalysis(five,fifteen,mid,now);
 const f=buildStandaloneForecast(one,five,now,symbol);
 const e=evaluateMarketEntry(symbol,one,five,fifteen,now);
 return {symbol,policy:'bingx-existing-brain-preview-v1',observedAt:now,closedAt:one.at(-1).closeTime,quoteFresh:mid!==null,book,
 evidence:{source:'BingX public swap v3/quote/klines',oneCount:one.length,fiveCount:five.length,fifteenCount:fifteen.length,five:{...five.at(-1),takerBuyVolume:null},sameExchangeTimeframeCloseMatched:true,closedOnly:true},
 confirmation:confirmAnalysis(symbol,a,mid===null?null:book,now),observationDirection:a.direction??(f.combinedDirection==='LONG_BIAS'?'LONG':f.combinedDirection==='SHORT_BIAS'?'SHORT':null),
 radar:{direction:a.direction,level:a.level,stage:a.filterDiagnostic?.stage,reason:a.reason,indicators:a.indicators,expiresAt:a.expiresAt,...(a.direction&&mid!==null?{entrySnapshot:{direction:a.direction,candleCloseTime:a.candleCloseTime,entry:a.livePrice,stop:a.stop,target:a.take,bid:book.bid,ask:book.ask,quoteAt:book.exchangeTime}}:{})},
 forecast:{available:f.available,reason:f.reason??null,direction:f.combinedDirection??null,alignment:f.alignment??null,timeframes:f.timeframes?.map(x=>({minutes:x.intervalMinutes,direction:x.direction,closedAt:x.closedAt}))??[],v5:f.forecastV5??null},
 early:{state:e.state,reason:e.reason??null,direction:e.direction??null,method:e.method??null,flowConfirmation:null},
 ...(desktop?{paperClosedMinutes:{exchange:'BingX',symbol,through:one.at(-1).closeTime,bars:tailAt(data['1m'].bars,1,at).slice(-45).map(({t,o,h,l,c,v})=>({t,o,h,l,c,v}))},displayFrames:bingxDisplayFrames(data,one.at(-1).closeTime),displayFrameSource:'BINGX_CLOSED_PRICE_ONLY',minuteReference:{symbol,bars:one.slice(-18).map(b=>({at:b.closeTime,close:b.close}))}}:{}),
 timer:bingxTimer(data,at,now),flow:{closedTakerVolume:'UNAVAILABLE',usedForEntry:false},notTrade:true,readyForPromotion:false,ordersSent:0};
}

async function brainRetry(s,symbol,{scheduled=false,desktop=false}={}){
 const fetchPublic=scheduled?(p,q)=>get(p,q,fetch,{scheduled:true}):get;
 for(let attempt=0;attempt<2;attempt++){
  try{return await brain(s,symbol,Date.now()-1000,fetchPublic,{desktop});}
  catch(e){const reason=String(e.message).slice(0,100);console.warn('BINGX_BRAIN '+JSON.stringify({symbol,reason,attempt:attempt+1}));if(attempt||!['INCOMPLETE_OR_STALE_CLOSED_CONTEXT','TIMEFRAME_MISMATCH'].includes(reason))throw e;await sleep(1200);}
 }
}

const TRADFI_EXACT=Object.freeze({"XAU":"NCCOGOLD2USD-USDT","XAG":"NCCOXAG2USD-USDT","AUD":"NCFXAUD2USD-USDT","JPY":"NCFXUSD2JPY-USDT","GBP":"NCFXGBP2USD-USDT","CHF":"NCFXUSD2CHF-USDT","EUR":"NCFXEUR2USD-USDT","GOOGL":"NCSKGOOGL2USD-USDT","MRNA":"NCSKMRNA2USD-USDT","NVDA":"NCSKNVDA2USD-USDT","AMD":"NCSKAMD2USD-USDT","MSFT":"NCSKMSFT2USD-USDT","CSCO":"NCSKCISCO2USD-USDT"});
const TRADFI_MATCH=Object.freeze({XAU:/(XAU|GOLD)/i,XAG:/(XAG|SILVER)/i,AUD:/AUDUSD/i,JPY:/USDJPY/i,GBP:/GBPUSD/i,CHF:/USDCHF/i,EUR:/EURUSD/i,GOOGL:/GOOGL|ALPHABET/i,MRNA:/MRNA|MODERNA/i,NVDA:/NVDA|NVIDIA/i,AMD:/AMD|ADVANCED MICRO/i,MSFT:/MSFT|MICROSOFT/i,CSCO:/CSCO|CISCO/i,KO:/(?:^|SK|STOCK)KO(?:[0-9]|USD|-|$)|COCA.?COLA|COCACOLA|NCSKCOCA|NCSKKO|COKE/i});
const metadata=x=>[x.symbol,x.displayName,x.name,x.assetName,x.contractType,x.currency,x.underlyingAsset,x.baseAsset].filter(v=>typeof v==='string').join(' ');
async function tradfiCatalog(){
 const contracts=await get('v2/quote/contracts');
 const schedule=await get('v1/quote/tradingSchedule');
 if(!Array.isArray(contracts)||!Array.isArray(schedule))throw Error('BAD_TRADFI_CATALOG');
 const sm=new Map(schedule.map(x=>[x.symbol,x])),cm=new Map(contracts.map(x=>[x.symbol,x]));
 const union=[...new Set([...sm.keys(),...contracts.filter(x=>/noncrypto|stock|forex|commodity/i.test(metadata(x))).map(x=>x.symbol)])];
 const now=Date.now();
 return {observedAt:now,contractCount:contracts.length,scheduleCount:schedule.length,markets:Object.fromEntries(Object.entries(TRADFI_MATCH).map(([k,rx])=>[k,union.filter(s=>(rx.test(metadata(cm.get(s)??{symbol:s}))||TRADFI_EXACT[k]===s)&&!/XAUT|PAXG/i.test(s)).map(s=>{const c=cm.get(s),q=sm.get(s);return {symbol:s,metadata:c?metadata(c):null,contractType:q?.contractType??c?.contractType??null,status:c?.status??null,marketStatus:q?.marketStatus??null,session:q?.sessions?.find(z=>z.startTime<=now&&now<z.endTime)?.type??null,takerFee:c?.takerFeeRate??null};})]))};
}
// Journal-only direction uses the same price-only 5M/15M rule as the selected instrument.
 // The existing 125 closed 5M bars supply four complete 15M bars without another HTTP call.
 export function tradfiJournalDirection(bars,slot){
  if(!Number.isSafeInteger(slot)||slot%300000)return null;
  const f=priceFrame(bars,5,slot),h=priceFrame(priceAggregate(bars,5,15,slot,4),15,slot);
  if(!f||!h||f.end!==slot||h.end!==Math.floor(slot/900000)*900000)return null;
  return f.dir===h.dir&&f.dir===1?'LONG':f.dir===h.dir&&f.dir===-1?'SHORT':'NEUTRAL';
 }
 async function tradfiCandles(s,{journalDirection=false}={}){
 if(typeof s!=='string'||!/^[A-Z0-9]+-[A-Z]+$/.test(s)||s.length>30||!(Object.values(TRADFI_EXACT).includes(s)||/^(NCSK(?:KO|COCA|COKE)[A-Z0-9]*-USDT)$/.test(s))||/XAUT|PAXG/.test(s))throw Error('INVALID_TRADFI_SYMBOL');
 const schedule=await get('v1/quote/tradingSchedule',{symbol:s});
 const q=Array.isArray(schedule)?schedule.find(x=>x.symbol===s):null;
 if(!q)throw Error('NO_TRADFI_SCHEDULE');
 const raw=await get('v3/quote/klines',{symbol:s,interval:'5m',limit:125});
 const now=Date.now(),a=normalizeCandles(raw,'5m',now),last=a.bars.at(-1),slot=Math.floor(now/300000)*300000;
 const session=q.sessions?.find(x=>x.startTime<=now&&now<x.endTime)?.type??null;
 const eligibleForReadOnlyPreview=a.latestClose===slot&&q.marketStatus==='open'&&session==='REGULAR'&&a.bars.length>=2&&a.bars.at(-2).t+300000===last.t;
  return {symbol:s,contractType:q.contractType,marketStatus:q.marketStatus,session,observedAt:now,apiCode:0,count:a.bars.length,latestClose:a.latestClose,ageMs:a.latestClose===null?null:now-a.latestClose,gaps:a.gaps,rejected:a.rejected,last:last??null,fresh:a.latestClose===slot,eligibleForReadOnlyPreview,notTrade:true,...(journalDirection?{direction:eligibleForReadOnlyPreview?tradfiJournalDirection(a.bars,slot):null,directionRule:'PRICE_ONLY_5M_15M_ALIGNMENT_FROM_CLOSED_5M'}:{})};
}

 
// Selected TradFi only; no scheduler/confirmation/notification invocation.
export async function tradfiObservation(symbol,contract,{fetchPublic=get,clock=Date.now}={}){
 const at=clock()-1000,data={};
 await Promise.all([['1m',125],['5m',125],['15m',125]].map(async([tf,limit])=>{try{data[tf]=normalizeCandles(await fetchPublic('v3/quote/klines',{symbol:contract,interval:tf,limit}),tf,at)}catch{data[tf]={bars:[]}}}));
 const now=clock(),one=toModel(tailAt(data['1m'].bars,1,at),1),five=toModel(tailAt(data['5m'].bars,5,at),5),fifteen=toModel(tailAt(data['15m'].bars,15,at),15);
 const aligned=one.length>0&&[five,fifteen].every(a=>a.length&&one.some(b=>b.closeTime===a.at(-1).closeTime&&Math.abs(b.close-a.at(-1).close)<=Math.max(1e-10,b.close*1e-7)));
 const frames=bingxDisplayFrames(data,at),f=frames[5]?.dir,h=frames[15]?.dir,dir=f===h&&[1,-1].includes(f)?f:0;
 const plan=aligned&&one.length>=20?bingxTimer(data,at,now):null;
 const forecast=aligned?buildStandaloneForecast(one,five,now,symbol):null;
 const early=aligned&&one.length>=65&&five.length>=101&&fifteen.length>=60?evaluateMarketEntry(symbol,one,five,fifteen,now):null;
 return {available:one.length>0&&now-one.at(-1).closeTime<=90000,observedAt:now,closedAt:one.at(-1)?.closeTime??null,minuteReference:{symbol,bars:one.slice(-18).map(b=>({at:b.closeTime,close:b.close}))},frames,watch:dir===1?'LONG':dir===-1?'SHORT':null,watchRule:'PRICE_ONLY_5M_15M_ALIGNMENT',aligned,plan,forecast:forecast?{available:forecast.available,reason:forecast.reason??null,direction:forecast.combinedDirection??null,alignment:forecast.alignment??null,timeframes:forecast.timeframes?.map(x=>({minutes:x.intervalMinutes,direction:x.direction,closedAt:x.closedAt}))??[]}:null,early:early?{state:early.state,reason:early.reason,direction:early.direction}:null,notTrade:true,signalPermission:false};
}
// Read-only desktop route; no writes, trade or push. Independent of pinned collector.
export async function desktopTradfi(symbol,interval,{fetchPublic=get,chartRead=desktopBingxChart,journalRead=tradfiDesktopRead,clock=Date.now,observationRead=null}={}){
 if(!Object.hasOwn(DESKTOP_TRADFI,symbol)||!['1m','3m','5m','15m','30m','1h','4h'].includes(interval))throw Error('UNSUPPORTED_DESKTOP_TRADFI');
 const contract=DESKTOP_TRADFI[symbol],base={exchange:'BingX',scope:'DESKTOP_TRADFI_OBSERVATION',symbol,contract,interval,notTrade:true,signalPermission:false,marketPush:false,ordersSent:0};
 const fail=reason=>({available:false,reason});
 const safe=async fn=>{try{return await fn()}catch(e){return fail(String(e.message).slice(0,100))}};
 const start=clock(),slot=Math.floor(start/300000)*300000;
 const [schedule,journal]=await Promise.all([safe(()=>fetchPublic('v1/quote/tradingSchedule',{symbol:contract})),safe(()=>journalRead({key:symbol,contract,shard:Math.floor(Object.keys(TRADFI_EXACT).indexOf(symbol)/3),slot}))]);
 const q=Array.isArray(schedule)?schedule.find(x=>x.symbol===contract):null,session=q?.sessions?.find(x=>x.startTime<=start&&start<x.endTime);
 const sessionEnd=Number.isSafeInteger(session?.endTime)?session.endTime:null;
 const state=!q?'NO_SCHEDULE':q.marketStatus!=='open'||session?.type!=='REGULAR'?'MARKET_CLOSED':!sessionEnd?'NO_SCHEDULE':'OPEN';
 let reason=state==='OPEN'?null:state==='NO_SCHEDULE'?(schedule?.reason??'NO_TRADFI_SCHEDULE'):'MARKET_CLOSED';
 let chart=fail(reason),five=fail(reason),observation=null;
 if(state==='OPEN'){
  [chart,five,observation]=await Promise.all([safe(()=>chartRead(symbol,contract,interval)),interval==='5m'?Promise.resolve(null):safe(()=>chartRead(symbol,contract,'5m')),observationRead?safe(()=>observationRead(symbol,contract,{fetchPublic,clock})):Promise.resolve(null)]);
  if(interval==='5m')five=chart;
 }
 const now=clock(),active=state==='OPEN'&&now<sessionEnd;
 const duration=tf=>(tf==='3m'?3:tf==='30m'?30:intervals[tf])*M;
 const valid=(c,tf)=>active&&c?.available===true&&c.symbol===symbol&&c.exchange==='BingX'&&c.interval===tf&&c.candleCloseTime===Math.floor((now-1000)/duration(tf))*duration(tf)&&Array.isArray(c.chart)&&c.chart.length>=10&&c.chart.at(-1)?.time+duration(tf)===c.candleCloseTime;
 if(!active&&state==='OPEN')reason='MARKET_CLOSED';
 if(!valid(chart,interval))chart=fail(reason??chart?.reason??'STALE_OR_GAPPED_CHART');
 if(!valid(five,'5m'))five=fail(reason??five?.reason??'STALE_OR_GAPPED_5M');
 const bar=five.available?five.chart.at(-1):null;
 const sameSlot=Math.floor(now/300000)*300000===slot;
 const saved=journal?.row,verified=sameSlot&&journal?.verified===true&&saved?.key===symbol&&saved?.symbol===contract;
 const matched=verified&&bar&&saved.status==='OBSERVATION'&&saved.latestClose===five.candleCloseTime&&saved.latestClose===slot&&Number.isFinite(saved.last?.c)&&Math.abs(saved.last.c-bar.close)<=Math.max(1e-10,Math.abs(bar.close)*1e-7);
 return {...base,observedAt:now,slot,marketState:active?'OPEN':state==='NO_SCHEDULE'?'NO_SCHEDULE':'MARKET_CLOSED',session:session?.type??null,sessionEnd,reason,chart,observation:active?observation:null,
 panel:bar?{available:true,close:bar.close,candleCloseTime:five.candleCloseTime,ema20:bar.ema20??null,ema50:bar.ema50??null,structure:five.structure?.market?.bias??null,mode:'OBSERVATION_ONLY'}:fail(five.reason),
 journal:{verified:!!verified,matched:!!matched,slot,record:verified?{id:saved.id,status:saved.status,latestClose:saved.latestClose??null,price:saved.last?.c??null,error:saved.error??null}:null,reason:!sameSlot?'CYCLE_CHANGED':!verified?(journal?.reason??'NO_CURRENT_JOURNAL'):matched?'MATCHED':saved.status==='MARKET_CLOSED'?'MARKET_CLOSED':saved.status==='UNAVAILABLE'?(saved.error??'JOURNAL_NO_DATA'):'NOT_MATCHED'}};
}

async function earlyLeadReplay(symbol,s,end){
 if(!['BTCUSDT','ETHUSDT','ALGOUSDT'].includes(symbol)||!Number.isSafeInteger(end)||end%M||end>Date.now()-1000)throw Error('INVALID_EARLY_REPLAY');
 const data={};for(const [i,limit] of [['1m',1000],['5m',250],['15m',250]])data[i]=normalizeCandles(await get('v3/quote/klines',{symbol:s,interval:i,limit,endTime:end}),i,end);
 const start=end-720*M,early=[],entries=[],reasons={};let covered=0,radarChecks=0,unknown=0;
 const model=(i,n,t)=>toModel(tailAt(data[i].bars,n,t).slice(-125),n);
 for(let t=start;t<=end;t+=M){
  const o=model('1m',1,t),f=model('5m',5,t),h=model('15m',15,t);
  if(o.length<124||f.length<124||h.length<124||[f,h].some(a=>{const x=o.find(b=>b.closeTime===a.at(-1).closeTime);return !x||Math.abs(x.close-a.at(-1).close)>Math.max(1e-10,x.close*1e-7)})){unknown++;continue}
  covered++;const e=evaluateMarketEntry(symbol,o,f,h,t+1000);
  reasons[e.reason??e.state]=(reasons[e.reason??e.state]??0)+1;
  if(e.state==='SETUP')early.push({at:t,direction:e.direction,method:e.method});
  if(t%(5*M))continue;radarChecks++;
  const price=f.at(-1).close,a=radar.getAnalysis(f,h,price,t+1000),q=confirmAnalysis(symbol,a,{bid:price*.9998,ask:price*1.0002},t+1000);
  if(q.gate==='PHONE_LONG_SHORT')entries.push({at:t,direction:q.direction});
 }
 const result=matchEarlyRadar(early,entries,start,end);
 return {symbol,start,end,covered,unknown,radarChecks,reasons,...result,method:'EARLY existing SETUP at closed 1m; RADAR existing PHONE gate at closed 5m with historical close and assumed 4bps spread, no actual historic book; one-to-one same direction within 1–15m, no shared structural scenario ID; right-censored warnings pending; no trading changes',input:{one:data['1m'].bars,five:data['5m'].bars,fifteen:data['15m'].bars},ordersSent:0,marketPush:false};
}
async function historicalCandidate(symbol,s,at,exact=null){
 if(!UNIVERSE.includes(symbol))throw Error('NOT_CORE_MARKET');
 const data=await loadBars(s,[['5m',1000],['15m',500]],at),five=data['5m'].bars,fifteen=data['15m'].bars;
 let checks=0;const reasons={},matches=[];
 for(const bar of five.slice(-600)){
  const t=bar.t+5*M;if(t>at-30*M||(exact!==null&&t!==exact))continue;
  const f=toModel(tailAt(five,5,t).slice(-124),5),h=toModel(tailAt(fifteen,15,t).slice(-124),15);
  if(f.length<124||h.length<124)continue;
  checks++;const price=bar.c,book={bid:price*.9998,ask:price*1.0002},a=radar.getAnalysis(f,h,price,t+1000),q=confirmAnalysis(symbol,a,book,t+1000);
  const k=q.gate==='NOT_DIRECTIONAL'?a.filterDiagnostic?.stage??q.gate:q.gate;reasons[k]=(reasons[k]??0)+1;
  if(q.gate==='PHONE_LONG_SHORT')matches.push({symbol,direction:q.direction,candleCloseTime:t,simulatedAt:t+1000,gate:q.gate,price,book,quoteModel:'HISTORICAL_CLOSE_AND_ASSUMED_4BPS_SPREAD',actualHistoricalBookVerified:false,candle:f.at(-1),indicators:a.indicators,shadowIndicators:a.shadowIndicators,entryQuality:a.entryQuality,costReview:q.costReview,advisor:q.advisor,closedFiveMinuteMoveBps:a.closedFiveMinuteMoveBps,counts:{five:f.length,fifteen:h.length}});
 }
 return {symbol,checks,reasons,matchCount:matches.length,candidate:matches.at(-1)??null,quoteModel:'Historical close, assumed 4bps spread, no actual historic bid/ask',actualHistoricalBookVerified:false,marketAlert:false,settingsChanged:false};
}

export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');
 const symbol=req.query?.symbol,mode=req.query?.mode??'inventory';
 if(mode==='scenario-collect'){
  if(req.method!=='POST'||!authorizedResearch(req.headers?.authorization))return res.status(401).json({error:'UNAUTHORIZED'});
  if(!UNIVERSE.includes(symbol))return res.status(400).json({error:'NOT_CORE_MARKET'});
  try{const {collectScenarioMinute}=await import('../lib/bingx-scenario-lineage.mjs');const x=await collectScenarioMinute({symbol,shard:Math.floor(UNIVERSE.indexOf(symbol)/SHARD_SIZE),calculate:async t=>{
   const at=t+1000,s=toBingX(symbol),data=await loadBars(s,[['1m',125],['5m',125],['15m',125]],at);
   const one=toModel(tailAt(data['1m'].bars,1,at),1),five=toModel(tailAt(data['5m'].bars,5,at),5),fifteen=toModel(tailAt(data['15m'].bars,15,at),15);
   if(one.length<65||five.length<101||fifteen.length<60||one.at(-1)?.closeTime!==t)throw Error('INCOMPLETE_OR_STALE_CLOSED_CONTEXT');
   for(const a of [five,fifteen]){const c=one.find(b=>b.closeTime===a.at(-1).closeTime);if(!c||Math.abs(c.close-a.at(-1).close)>Math.max(1e-10,c.close*1e-7))throw Error('TIMEFRAME_MISMATCH');}
   return {closedAt:t,five,early:evaluateMarketEntry(symbol,one,five,fifteen,Date.now())};
  }});return res.status(200).json(x);}catch(e){return res.status(503).json({error:String(e.message).slice(0,100)});}
 }
 if(mode==='retest-cycle'){
  if(req.method!=='POST'||!authorizedResearch(req.headers?.authorization))return res.status(401).json({error:'UNAUTHORIZED'});
  try{const {retestCycle}=await import('../lib/bingx-pc-retest-journal.mjs');return res.status(200).json(await retestCycle({slot:Number(req.query.slot),fetchPublic:get,normalizeCandles}));}catch(e){return res.status(503).json({error:String(e.message).slice(0,100)});}
 }
 if(mode==='micro-collect'){
  if(req.method!=='POST')return res.status(405).json({error:'POST only'});
  try{const {collectMicro}=await import('../lib/bingx-micro-snapshots.mjs');const x=await collectMicro({authorization:req.headers?.authorization,slot:Number(req.query.slot),shard:Number(req.query.shard),fetchPublic:get});return res.status(x.state==='UNAUTHORIZED'?401:x.journalVerified?200:400).json({state:x.state??'SNAPSHOT_SAVED',anchor:x.anchor,shard:x.shard,journalVerified:x.journalVerified===true,bookCount:x.rows?.filter(r=>r.book).length??0,tradeSampleCount:x.rows?.filter(r=>r.trades).length??0,reused:x.reused===true});}catch(e){return res.status(503).json({error:String(e.message).slice(0,100)});}
 }
 if(mode==='history-test'||mode==='tradfi-cycle'){
  if(req.method!=='POST'||!authorizedResearch(req.headers?.authorization))return res.status(401).json({error:'UNAUTHORIZED'});
  try{
   if(mode==='history-test'){const r=await historicalTest({calculate:()=>historicalCandidate('ALGOUSDT','ALGO-USDT',Date.now()-1000,1796740200000)});return res.status(r.state==='RELAY_ACCEPTED'?200:503).json(r);}
   const shard=Number(req.query?.shard),slot=Number(req.query?.slot);
   if(!Number.isInteger(shard)||shard<0||shard>=5||!Number.isSafeInteger(slot)||slot%300000||Math.floor(Date.now()/300000)*300000!==slot)return res.status(400).json({error:'INVALID_SLOT'});
   if(slot>=ORIGINAL_PILOT_END&&!acceptsRestartSlot(slot,Date.now(),restartWindow()))return res.status(403).json({state:'RADAR_WINDOW_CLOSED'});
   const r=await tradfiSave({shard,slot,calculate:async()=>{
     const rows=[];for(const [key,ticker] of Object.entries(TRADFI_EXACT).slice(shard*3,shard*3+3)){
       const display=Object.hasOwn(DESKTOP_TRADFI,key);
       if(slot>=ORIGINAL_PILOT_END&&!display)continue;
       try{
         const e=await tradfiCandles(ticker,{journalDirection:display});
         const closed=slot>=ORIGINAL_PILOT_END?(['close','closed'].includes(e.marketStatus)&&e.session!=='REGULAR'):(e.marketStatus==='close'||(display&&e.session!==null&&e.session!=='REGULAR'));
         const status=e.eligibleForReadOnlyPreview&&e.latestClose===slot?'OBSERVATION':closed?'MARKET_CLOSED':'UNAVAILABLE';
         rows.push({key,...e,status,direction:display&&status==='OBSERVATION'?e.direction??null:null,signalPermission:false});
       }catch(e){rows.push({key,symbol:ticker,status:'UNAVAILABLE',error:String(e.message).slice(0,100),signalPermission:false});}
     }return rows;
   }});return res.status(r.journalVerified?200:503).json(r);
  }catch(e){return res.status(503).json({error:String(e.message).slice(0,100)});}
 }
 if(mode==='cycle'){
  if(req.method!=='POST')return res.status(405).json({error:'POST only'});
  const shard=Number(req.query?.shard??'0');
  if(!Number.isInteger(shard)||shard<0||shard>=6)return res.status(400).json({error:'Invalid shard'});
  const scheduledAt=req.query?.slot===undefined?null:Number(req.query.slot);
  if(scheduledAt!==null&&scheduledAt>=ORIGINAL_PILOT_END&&!acceptsRestartSlot(scheduledAt,Date.now(),restartWindow()))return res.status(403).json({state:'RADAR_WINDOW_CLOSED'});
  const allowPhone=process.env.BINGX_RADAR_SEND_CONFIRMED==='1'&&acceptsRestartSlot(scheduledAt,Date.now(),restartWindow());
  try{const result=await cycle({authorization:req.headers?.authorization,shard,scheduledAt,env:{...process.env,BINGX_SHADOW_MARKET_ENABLED:allowPhone?'1':'0'},fullCardOnly:true,verifyBeforePush:allowPhone?s=>brainRetry(toBingX(s),s):null,calculate:async()=>(await scanShard(shard,{journalRead:false,scheduledAt})).rows});
  console.info('BINGX_CYCLE '+JSON.stringify({state:result.state,scheduledAt,shard,source:result.source,manifestVerified:result.manifestVerified,covered:result.results?.filter(x=>x.journalVerified).length}));
  return res.status(result.state==='BLOCKED_AUTH_OR_ENV'?401:result.state==='INVALID_SCHEDULE_SLOT'?400:result.state==='MANIFEST_FAILED'?503:200).json(result);
  }catch(e){console.warn('BINGX_CYCLE_ERROR '+String(e.message).slice(0,80));return res.status(503).json({state:'CYCLE_ERROR'});}
 }
 if(mode==='e2e-phone'){
  if(req.method!=='POST')return res.status(405).json({error:'POST only'});
  const x=await isolatedE2E({kind:'phone',authorization:req.headers?.authorization,calculate:()=>brainRetry('BTC-USDT','BTCUSDT')});
  return res.status(x.state==='BLOCKED_AUTH'?401:x.state==='RELAY_ACCEPTED'&&x.receiptVerified?200:503).json(x);
 }
 if(req.method!=='GET')return res.status(405).json({error:'GET only'});
 const base={exchange:'BingX',policy:'bingx-public-preview-v1',notTrade:true,readyForPromotion:false};
 try{
  if(mode==='desktop-live'){
   const tf=req.query.interval??'5m';if(!liveRestSupports(symbol)||!['1m','3m','5m','15m','30m','1h','4h'].includes(tf))return res.status(400).json({...base,error:'UNSUPPORTED_LIVE'});
   const contract=liveContract(symbol),native=tf==='3m'?'1m':tf==='30m'?'15m':tf;
   let sessionEnd=null;
   if(Object.hasOwn(DESKTOP_TRADFI,symbol)){
    const schedule=await get('v1/quote/tradingSchedule',{symbol:contract}),now=Date.now(),q=Array.isArray(schedule)?schedule.find(x=>x.symbol===contract):null,session=q?.sessions?.find(x=>x.startTime<=now&&now<x.endTime&&x.type==='REGULAR');
    if(q?.marketStatus!=='open'||!Number.isSafeInteger(session?.endTime))return res.status(409).json({...base,error:'MARKET_CLOSED_OR_NO_SCHEDULE'});sessionEnd=session.endTime;
   }
   const [raw,quote]=await Promise.all([get('v3/quote/klines',{symbol:contract,interval:native,limit:5}),get('v1/ticker/price',{symbol:contract})]);
   const observedAt=Date.now();if(sessionEnd!==null&&observedAt>=sessionEnd)return res.status(409).json({...base,error:'MARKET_CLOSED'});
   return res.status(200).json(buildLiveRest({symbol,interval:tf,raw,quote,observedAt}));
  }
  if(mode==='collector-entry-replay'){const {replayCollectorArchive}=await import('../lib/bingx-collector-entry-replay.mjs');return res.status(200).json(await replayCollectorArchive());}
  if(mode==='scenario-journal'){if(!UNIVERSE.includes(symbol))return res.status(400).json({...base,error:'NOT_CORE_MARKET'});const {scenarioJournal}=await import('../lib/bingx-scenario-lineage.mjs');return res.status(200).json(await scenarioJournal({symbol,target:req.query.slot===undefined?null:Number(req.query.slot)}));}
  if(mode==='desktop-tradfi')return res.status(200).json(await desktopTradfi(symbol,req.query.interval??'5m',{observationRead:tradfiObservation}));
  if(mode==='pc-status'){const {pcStatus}=await import('../lib/bingx-pc-retest-journal.mjs');const core=await pcStatus({slot:req.query.slot===undefined?null:Number(req.query.slot)});if(req.query.overview!=='1')return res.status(200).json(core);const tradfi=await tradfiOverviewRead(core.slot).catch(()=>null);return res.status(200).json({...core,tradfi});}
  if(mode==='retest-journal'){const {retestJournal}=await import('../lib/bingx-pc-retest-journal.mjs');return res.status(200).json(await retestJournal({start:Number(req.query.start),count:Number(req.query.count??1)}));}
  if(mode==='micro-journal'){const {microRead}=await import('../lib/bingx-micro-snapshots.mjs');return res.status(200).json(await microRead());}
  if(mode==='history-result')return res.status(200).json(await historyRead());
  if(mode==='tradfi-journal')return res.status(200).json(await tradfiRead());
  if(mode==='journal-latest')return res.status(200).json({...base,...await cycleLatest()});
  if(mode==='tradfi-catalog')return res.status(200).json({...base,...await tradfiCatalog()});
  if(mode==='tradfi-candles')return res.status(200).json({...base,...await tradfiCandles(symbol)});
  if(mode==='tradfi-scan'){
   const shard=Number(req.query?.shard);
   if(!Number.isInteger(shard)||shard<0||shard>=5)return res.status(400).json({...base,error:'Invalid TradFi shard'});
   const rows=[];
   for(const [key,ticker] of Object.entries(TRADFI_EXACT).slice(shard*3,shard*3+3)){
    try{
     const evidence=await tradfiCandles(ticker);
     rows.push({key,...evidence,status:evidence.eligibleForReadOnlyPreview?'OBSERVATION':'UNAVAILABLE',direction:null,signalPermission:false});
    }catch(e){rows.push({key,symbol:ticker,status:'UNAVAILABLE',error:String(e.message).slice(0,100),signalPermission:false});}
   }
   return res.status(200).json({...base,shard,shards:5,rows,scope:'TRADFI_CLOSED_5M_OBSERVATION_ONLY',marketPush:false,ordersSent:0});
  }
  if(mode==='inventory'){
   const raw=await get('v2/quote/contracts');if(!Array.isArray(raw)||!raw.length)throw Error('EMPTY_CONTRACTS');
   const map=new Map(raw.map(x=>[x.symbol,x]));
   const markets=MEMORY_SYMBOLS.map(s=>{const c=map.get(toBingX(s));return {symbol:s,group:memoryGroup(s),bingxSymbol:toBingX(s),listed:!!c,active:c?number(c.status)===1:null,makerFee:finite(number(c?.makerFeeRate)),takerFee:finite(number(c?.takerFeeRate)),apiOpen:c?.apiStateOpen??null};});
   return res.status(200).json({...base,observedAt:Date.now(),totalContracts:raw.length,markets,listed:markets.filter(x=>x.listed).length,active:markets.filter(x=>x.active).length});
  }
  if(mode==='e2e-isolated'){if(req.query?.run!==TEST_RUN)return res.status(400).json({...base,error:'Invalid test run'});const x=await isolatedE2E({calculate:()=>brain('BTC-USDT','BTCUSDT',Date.now()-1000)});return res.status(x.state==='RELAY_ACCEPTED'&&x.receiptVerified?200:503).json(x);}
  if(mode==='scan'){const shard=Number(req.query?.shard??'0');return res.status(200).json({...base,...await scanShard(shard)});}
  const s=mode==='microstructure'&&Object.hasOwn(DESKTOP_TRADFI,symbol)?DESKTOP_TRADFI[symbol]:toBingX(symbol);if(!s)return res.status(400).json({...base,error:'Choose a supported symbol'});
  const attempt=async(fn)=>{try{return {ok:true,...await fn()}}catch(e){return {ok:false,error:String(e.message).slice(0,100)}}};
  if(mode==='breakout-research'){const {runBreakout}=await import('../lib/bingx-breakout-research.mjs');return res.status(200).json(await runBreakout({symbol,s,end:Number(req.query.end),start:req.query.start===undefined?undefined:Number(req.query.start),get,normalizeCandles,toModel,tailAt,radar,confirmAnalysis}));}
  if(mode==='quality-seven'){const {runQualitySeven}=await import('../lib/bingx-quality-seven.mjs');return res.status(200).json(await runQualitySeven({symbol,s,get,normalizeCandles,toModel,tailAt,priceContext,priceChoch,stepFibZones,radar,confirmAnalysis}));}
  if(mode==='early-lead-replay')return res.status(200).json({...base,...await earlyLeadReplay(symbol,s,Number(req.query.end))});
  if(mode==='historical-replay')return res.status(200).json({...base,...await historicalCandidate(symbol,s,Date.now()-1000)});
  if(mode==='desktop-chart')return res.status(200).json(await desktopBingxChart(symbol,s,req.query.interval??'5m'));
  if(mode==='brain'){
   const b=await brainRetry(s,symbol,{desktop:true});
   const preview=cycleDecision(b,symbol),journal=await cycleStatus(symbol,preview.candleCloseTime).catch(()=>null);
   return res.status(200).json({...base,symbol,bingxSymbol:s,...b,display:journal??{...preview,journalVerified:false},journalAvailable:!!journal});
  }
  if(mode==='settings-ab'){const at=Date.now()-1000;const data=await loadBars(s,[['1m',1000],['5m',250],['15m',125]],at);return res.status(200).json({...base,symbol,bingxSymbol:s,...pairedSettings(data,symbol,at)});}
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
 }catch(e){const reason=String(e.message).split('http')[0].slice(0,100);console.warn('BINGX_API '+JSON.stringify({mode,symbol:symbol??null,reason}));return res.status(503).json({...base,error:reason});}
}
