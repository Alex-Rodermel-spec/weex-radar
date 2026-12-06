import {synchronizedReactionReplay} from './synced-reaction-study.mjs';
import {intrabarReplay} from './intrabar-timing-study.mjs';
import {smartRecoveryReplay,replayObservedRecovery} from './smart-recovery-study.mjs';
// Independent WEEX pressure research. No trade gates, orders, ntfy or scheduled tasks.
import {matchedPressureReplay} from './matched-horizon-study.mjs';
import {timingExitReplay} from './timing-exit-risk-study.mjs';
import {sequenceReplay} from './sequence-ablation-study.mjs';
import {independentStructureReplay} from './independent-structure-study.mjs';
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
// Preserve actual executed taker volume only on the internal shared copy.
export function attachClosedTakerVolume(candles,raw,now){
 const byTime=new Map(pressureBars(raw,now).map(b=>[b.t,b]));
 return candles.map(c=>{
  const b=byTime.get(c.time);
  if(!b||c.closeTime!==b.t+M||c.open!==b.o||c.high!==b.h||c.low!==b.l||c.close!==b.c||c.volume!==b.v)return {...c};
  return {...c,takerBuyVolume:b.b};
 });
}
// The same pressure model, evaluated only on the ten minutes observable at at.
export function sharedClosedPressure(candles,at){
 if(!Array.isArray(candles)||!Number.isSafeInteger(at)||at%M)return null;
 const byTime=new Map(),bad=new Set();
 for(const c of candles){
  if(!Number.isSafeInteger(c?.time)||c.time<at-10*M||c.time>=at||c.time%M||c.closeTime!==c.time+M)continue;
  if(byTime.has(c.time)){bad.add(c.time);continue;}
  byTime.set(c.time,c);
 }
 const rows=[];
 for(let i=10;i>=1;i--){
  const t=at-i*M,c=byTime.get(t);
  if(bad.has(t)||!c||![c.open,c.high,c.low,c.close].every(positive)||
   c.high<Math.max(c.open,c.close)||c.low>Math.min(c.open,c.close)||
   !finite(c.volume)||!finite(c.takerBuyVolume)||c.volume<0||c.takerBuyVolume<0||c.takerBuyVolume>c.volume)return null;
  rows.push({t,o:c.open,h:c.high,l:c.low,c:c.close,v:c.volume,b:c.takerBuyVolume});
 }
 return pressureSnapshot(rows);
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
async function publicJson(path,fetchImpl){
 const r=await fetchImpl(HOST+path,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(7000),headers:{Accept:'application/json'}});
 if(!r.ok||Number(r.headers?.get?.('content-length')||0)>240000)throw Error('PUBLIC_FEED_UNAVAILABLE');
 const raw=await r.text();if(raw.length>240000)throw Error('RESPONSE_LIMIT');return JSON.parse(raw);
}
export async function handlePressure(req,res,allowed,{fetchImpl=fetch,clock=Date.now}={}){
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
 const symbol=req.query?.symbol;if(typeof symbol!=='string'||!allowed.includes(symbol))return res.status(400).json({error:'Unsupported symbol'});
 const research=req.query?.replay==='1',s=encodeURIComponent(symbol);
 const [k,oi]=await Promise.allSettled([publicJson('/capi/v3/market/klines?symbol='+s+'&interval=1m&limit='+(research?1000:30),fetchImpl),research?Promise.resolve(null):publicJson('/capi/v3/market/openInterest?symbol='+s,fetchImpl)]);
 const now=clock(),raw=k.status==='fulfilled'?k.value:null,bars=pressureBars(Array.isArray(raw)?raw:raw?.data,now),snapshot=pressureSnapshot(bars);
 if(!snapshot||now-snapshot.at>92000)return res.status(503).json({available:false,symbol,ordersSent:0});
 return res.status(200).json({available:true,symbol,exchange:'WEEX',generatedAt:now,snapshot,
  openInterest:oi.status==='fulfilled'?normalizeOpenInterest(oi.value?.data??oi.value,symbol,now):null,
  liquidations:null,notTrade:true,ordersSent:0,readyForPromotion:false,
  ...(research?{historyBars:bars.length,replay:pressureReplay(bars),matchedHorizons:matchedPressureReplay(bars,pressureSnapshot),...(req.query?.syncedReaction==='1'?{syncedReaction:synchronizedReactionReplay(bars)}:{}),...(req.query?.intrabar==='1'?{intrabarStudy:intrabarReplay(bars)}:{}),...(req.query?.recovery==='1'?{smartRecovery:smartRecoveryReplay(bars,pressureSnapshot)}:{}),...(req.query?.observedRecovery==='1'?{observedRecovery:replayObservedRecovery(bars,{at:Number(req.query.receiptAt),observedAt:Number(req.query.receiptObservedAt),price:Number(req.query.receiptPrice),direction:req.query.receiptDirection},pressureSnapshot)}:{}),...(req.query?.timingExit==='1'?{timingExitStudy:timingExitReplay(bars,pressureSnapshot)}:{}),...(req.query?.sequence==='1'?{sequenceStudy:sequenceReplay(bars,pressureSnapshot)}:{}),...(req.query?.structure==='1'?{independentStructure:independentStructureReplay(bars,pressureSnapshot)}:{})}:{})});
}
