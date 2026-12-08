// Preview-only public market adapter. No private API, orders, push, cron or storage.
import {MEMORY_SYMBOLS,memoryGroup} from '../memory-universe.mjs';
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
