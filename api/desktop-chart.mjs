import {normalizeBook} from '../desktop-book-study.mjs';
import {restLiveBar} from '../desktop-live.mjs';
import {addDesktopEma,chartStructure,adaptiveMarketStructure} from '../desktop-overlays.mjs';
// Desktop-only public WEEX candles. No accounts, writes, orders, or cron.
const M=60000;
export const INTERVALS=Object.freeze({'1m':M,'5m':5*M,'15m':15*M,'30m':30*M,'1h':60*M,'4h':240*M});
const MARKETS=new Set('BTC ETH XRP ALGO SOL BNB DOGE HYPE 1000SHIB ZEC 1000PEPE ADA LINK SUI AVAX TRX XAUT XAU XAG AUD JPY GBP CHF EUR GOOGL MRNA NVDA AMD MSFT CSCO KO'.split(' ').map(s=>s+'USDT'));
const pos=x=>Number.isFinite(x)&&x>0;
export function desktopCandles(raw,interval,now,extended=false){
 if(!Object.hasOwn(INTERVALS,interval)||!Number.isSafeInteger(now)||!Array.isArray(raw)||raw.length>(extended?550:150))return null;
 const duration=INTERVALS[interval],map=new Map(),seen=new Set();
 for(const r of raw){
  if(!Array.isArray(r)||r.length<7)continue;
  const [time,open,high,low,close,volume,end]=r.slice(0,7).map(Number);
  if(!Number.isSafeInteger(time)||time<=0||time%duration||time+duration>now-1000)continue;
  if(seen.has(time)){map.delete(time);continue;}seen.add(time);
  if(![time+duration,time+duration-1].includes(end)||![open,high,low,close].every(pos)||high<Math.max(open,low,close)||low>Math.min(open,close)||!Number.isFinite(volume)||volume<0)continue;
  const buy=typeof r[9]==='number'||typeof r[9]==='string'&&r[9].trim()!==''?Number(r[9]):NaN;
  const takerBuyVolume=Number.isFinite(buy)&&buy>=0&&buy<=volume?buy:null;
  map.set(time,{time,open,high,low,close,volume,takerBuyVolume,takerSellVolume:takerBuyVolume===null?null:volume-takerBuyVolume});
 }
 const rows=[...map.values()].sort((a,b)=>a.time-b.time);
 if(rows.length<60||rows.some((r,i)=>i&&r.time!==rows[i-1].time+duration)||now-(rows.at(-1).time+duration)>duration+M)return null;
 addDesktopEma(rows,extended?[9,20,50,200]:[20,50]);
 const chart=rows.slice(-75);
 let structure;
 if(extended){
  structure=chartStructure(chart,duration);
  const a=adaptiveMarketStructure(rows,duration),start=chart[0].time;
  structure.adaptive={...a,pivots:a.pivots.filter(p=>p.time>=start),points:a.points.filter(p=>p.time>=start),breaks:a.breaks.filter(p=>p.time>=start)};
  structure.flowSource='WEEX_EXECUTED_TAKER_VOLUME';
 }
 return {interval,candleCloseTime:rows.at(-1).time+duration,chart,...(extended?{historyBars:rows.length,structure}:{})};
}
export default async function handler(req,res,{fetchImpl=fetch,now=Date.now()}={}){
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
 const {symbol,interval}=req.query??{},extended=req.query?.overlays==='1',liveOnly=req.query?.live==='1';
 if(typeof symbol!=='string'||!MARKETS.has(symbol)||typeof interval!=='string'||!Object.hasOwn(INTERVALS,interval))return res.status(400).json({error:'Unsupported market or interval'});
 if(req.query?.book==='1'){
  try{
   const started=Date.now(),r=await fetchImpl('https://api-contract.weex.com/capi/v3/market/depth?symbol='+encodeURIComponent(symbol)+'&limit=200',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(2500),headers:{Accept:'application/json'}});
   if(!r.ok||Number(r.headers?.get?.('content-length')||0)>100000)throw Error('FEED');
   const body=await r.text();if(body.length>100000)throw Error('SIZE');
   const raw=JSON.parse(body),at=Date.now(),book=normalizeBook(raw?.data??raw,at,at-started);
   if(!book)throw Error('BOOK');
   return res.status(200).json({symbol,exchange:'WEEX',available:true,book,notTrade:true,ordersSent:0});
  }catch{return res.status(503).json({symbol,exchange:'WEEX',available:false,notTrade:true,ordersSent:0,error:'Book unavailable'})}
 }
 try{
  const url='https://api-contract.weex.com/capi/v3/market/klines?symbol='+encodeURIComponent(symbol)+'&interval='+interval+'&limit='+(liveOnly?2:extended?500:125);
  const r=await fetchImpl(url,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(7000),headers:{Accept:'application/json'}});
  if(!r.ok||Number(r.headers?.get?.('content-length')||0)>220000)throw Error('FEED');
  const body=await r.text();if(body.length>220000)throw Error('SIZE');
  const data=JSON.parse(body),raw=Array.isArray(data)?data:data?.data,receivedAt=Date.now(),live=restLiveBar(raw,interval,receivedAt);
  if(liveOnly)return res.status(live?200:503).json({symbol,interval,exchange:'WEEX',available:!!live,live,notTrade:true,ordersSent:0});
  const chart=desktopCandles(raw,interval,now,extended);
  if(!chart)throw Error('STALE');
  return res.status(200).json({symbol,exchange:'WEEX',available:true,notTrade:true,ordersSent:0,...chart,live});
 }catch{return res.status(503).json({symbol,interval,available:false,notTrade:true,ordersSent:0,error:'Closed candles unavailable'});}
}
