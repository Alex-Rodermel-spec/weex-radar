// Isolated preview-only historical replay. No production imports, writes, orders or notification calls.
import {scenarioNative,scenarioAggregate,freezeScenario,localStructureDiagnosis} from '../lib/video-scenario-study.mjs';
import {fibContexts,stepFibZones} from '../lib/fib-context.mjs';
import {closedNative} from '../lib/memory-mtf.mjs';
import {MEMORY_SYMBOLS,contiguousTail,memoryGroup} from '../memory-universe.mjs';
const M=60000, COST=26, START=Date.parse('2026-12-08T16:10:00Z');
const BASE='https://api-contract.weex.com/capi/v3/market/klines';
async function candles(symbol,interval,limit){
 const res=await fetch(BASE+'?symbol='+encodeURIComponent(symbol)+'&interval='+interval+'&limit='+limit,{cache:'no-store',signal:AbortSignal.timeout(10000)});
 if(!res.ok)throw Error('WEEX_HTTP_'+res.status);
 const raw=await res.json(),a=Array.isArray(raw)?raw:raw?.data;
 if(!Array.isArray(a))throw Error('BAD_CANDLES');return a;
}
export function replay(symbol,raw1,raw15,raw240,now){
 const one=scenarioNative(raw1,1,now),fifteen=closedNative(raw15,15,now),four=scenarioNative(raw240,240,now);
 if(!one.length||!fifteen.length||!four.length||now-one.at(-1).t-M>3*M)throw Error('STALE_OR_MISSING');
 const map=new Map(one.map(b=>[b.t,b])),events=[];let fib=null,lastEnd=0,unknown=0,checks=0,pending=0,covered=0,skippedOverlap=0,prevAt=null;
 for(let i=0;i<one.length;i++){
  const b=one[i],at=b.t+M,tail=one.slice(Math.max(0,i-219),i+1);
  if(prevAt!==null&&at!==prevAt+M)fib=null;prevAt=at;
  const h=four.filter(x=>x.t+240*M<=at).slice(-80);
  const c=freezeScenario(memoryGroup(symbol)==='CRYPTO'?h:contiguousTail(h,240*M),at);
  const f=fifteen.filter(x=>x.t+15*M<=at).slice(-100);
  fib=stepFibZones(fib,fibContexts(f,at,c),{live:{time:at},closedBars:tail});
  if(at<START||at% (5*M))continue;
  checks++;
  // Both arms share the same directional context and origin validity. Unknown is not no-touch.
  const zones=[60,240].map(n=>({tf:n,...fib[n]})).filter(z=>z.slot===at&&[1,-1].includes(z.d)&&['WAIT_PULLBACK','TOUCHED','EXPIRED'].includes(z.state));
  const dirs=[...new Set(zones.map(z=>z.d))];
  if(dirs.length!==1){unknown++;continue;}
  const d=dirs[0],bars=scenarioAggregate(tail,1,5,at);
  const q=localStructureDiagnosis(bars,5,at,d,1);
  if(q.reason==='HISTORY_MISSING'||q.reason==='PIVOTS_MISSING'){unknown++;continue;}
  covered++;
  if(!q.hit)continue;
  const entryAt=at+2*M,end=entryAt+60*M;
  if(entryAt<lastEnd){skippedOverlap++;continue;}
  lastEnd=end;
  const touch=zones.some(z=>z.state==='TOUCHED'&&Number.isSafeInteger(z.touchAt)&&z.touchAt<at&&at-z.touchAt<=15*M);
  if(end>now){pending++;continue;}
  const path=Array.from({length:60},(_,j)=>map.get(entryAt+j*M));
  if(!path.every(Boolean)){unknown++;continue;}
  const e=path[0].o,net=10000*d*(path.at(-1).c/e-1)-COST;
  events.push({at,entryAt,end,d,touch,netBps:net,stressBps:net-10});
 }
 const stats=a=>({entered:a.length,positive:a.filter(x=>x.netBps>0).length,nonPositive:a.filter(x=>x.netBps<=0).length,meanNetBps:a.length?a.reduce((s,x)=>s+x.netBps,0)/a.length:null,sumNetBps:a.reduce((s,x)=>s+x.netBps,0)});
 const A=events.filter(x=>x.touch),extra=events.filter(x=>!x.touch);
 return {symbol,exchange:'WEEX',policy:'fib-touch-ab-preview-v1',from:START,lastClosed:one.at(-1).t+M,checks,covered,unknown,pending,skippedOverlap,A:stats(A),B:stats(events),added:stats(extra),missedProfitableA:extra.filter(x=>x.netBps>0).length,events,notTrade:true,readyForPromotion:false};
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 if(req.method!=='GET'||!MEMORY_SYMBOLS.includes(req.query?.symbol))return res.status(400).json({error:'Choose a single supported symbol'});
 try{const s=req.query.symbol;const a=await Promise.all([candles(s,'1m',1000),candles(s,'15m',150),candles(s,'4h',80)]);return res.status(200).json(replay(s,...a,Date.now()));}
 catch(e){return res.status(503).json({error:String(e.message).slice(0,100),notTrade:true});}
}
