// Offline, read-only replay of production FORECAST per-symbol pre-ranking gates.
// No live fetches, notification publishing, private keys or orders.
// This is NOT a reconstruction of actual global dispatch, RADAR, or portfolio P&L.
import fs from 'node:fs/promises';
import path from 'node:path';
import {buildStandaloneForecast} from '../lib/standalone-forecast.mjs';
import {actualForecastGate} from '../lib/forecast-filter-replay.mjs';
import {forecastNotificationAllowed} from '../lib/forecast-notification-universe.mjs';
import {evaluateRealCost} from '../lib/real-cost-engine.mjs';
const M=60000,FIVE=5*M,TEN=10*M,H=[15,30,60,120,240],SPLIT=Date.parse('2026-11-20T00:00:00Z'),SEEN=Date.parse('2026-12-13T00:00:00Z');
const symbols=['BTCUSDT','ETHUSDT','SOLUSDT','BNBUSDT','XAUUSDT','DOGEUSDT','ALGOUSDT','ZECUSDT','ADAUSDT','HYPEUSDT','TRXUSDT','1000SHIBUSDT'];
const round=(n)=>Number(n.toFixed(5));
function normalize(b,dt){return {time:b.t,closeTime:b.t+dt,open:b.o,high:b.h,low:b.l,close:b.c,volume:b.v};}
function aggregate5(m){
 const r=new Map();
 if(!m.size)return r;
 const times=[...m.keys()].sort((a,b)=>a-b);
 for(let t=Math.ceil(times[0]/FIVE)*FIVE;t+FIVE<=times.at(-1)+M;t+=FIVE){
  const a=Array.from({length:5},(_,i)=>m.get(t+i*M));
  if(a.some(b=>!b))continue;
  r.set(t,{time:t,closeTime:t+FIVE,open:a[0].o,high:Math.max(...a.map(b=>b.h)),low:Math.min(...a.map(b=>b.l)),close:a[4].c,volume:a.reduce((s,b)=>s+b.v,0)});
 }return r;
}
function tail(map,t,dt,n,one=false){
 const a=[];for(let u=t-dt;u>=t-n*dt;u-=dt){const b=map.get(u);if(!b)break;a.unshift(one?normalize(b,dt):b);}return a;
}
function fundingCoverage(windows,from,to){
 let cursor=from;
 for(const w of windows){
  if(w.end<=cursor)continue;
  if(w.start>cursor||!w.querySucceeded||w.rejected!==0||w.possiblyTruncated||!Number.isFinite(w.accepted))return false;
  cursor=Math.max(cursor,w.end);if(cursor>to)return true;
 }return false;
}
function evaluate(d,fill,end,m,fs,windows){
 const ep=m.get(fill).o,xp=m.get(end-M).c;
 const gross=10000*d*(xp/ep-1);
 if(!fundingCoverage(windows,fill,end))return {gross,net:null,stress:null,reason:'FUNDING_QUERY_UNVERIFIED'};
 const v=evaluateRealCost({direction:d,entryReference:ep,exitReference:xp,entryAt:fill,exitAt:end,fillState:'HYPOTHETICAL',fees:{source:'PUBLIC_REFERENCE',makerBps:2,takerBps:8},entryRole:'TAKER',exitRole:'TAKER',execution:{entrySpreadBps:0,exitSpreadBps:0,entrySlippageBps:2,exitSlippageBps:2},funding:{complete:true,from:fill,to:end,events:fs.filter(f=>f.at>=fill&&f.at<=end).map(f=>({at:f.at,rateBps:f.rateBps,markPrice:f.markPrice}))}});
 return {gross,net:v.state==='MEASURED'?v.netBps:null,stress:v.state==='MEASURED'?v.stressBps:null,reason:v.state==='MEASURED'?'CONDITIONAL_PUBLIC_COST':v.reason};
}
const blank=()=>({eligible:0,measured:0,positive:0,gross:0,net:0,stress:0,unknown:0,days:{}});
function add(s,v,t){
 s.eligible++;s.gross+=v.gross;
 if(v.net===null){s.unknown++;return;}
 s.measured++;s.net+=v.net;s.stress+=v.stress;s.positive+=Number(v.net>0);
 const day=new Date(t).toISOString().slice(0,10),b=s.days[day]??={n:0,net:0,stress:0};b.n++;b.net+=v.net;b.stress+=v.stress;
}
function summarize(s){return {...s,grossMeanBps:s.eligible?round(s.gross/s.eligible):null,netMeanBps:s.measured?round(s.net/s.measured):null,stressMeanBps:s.measured?round(s.stress/s.measured):null,coverage:s.eligible?s.measured/s.eligible:0};}
async function run(root,out){
 const es=await fs.readdir(root,{withFileTypes:true}),dirs=es.some(e=>e.name==='manifest.json')?[root]:es.filter(e=>e.isDirectory()).map(e=>path.join(root,e.name));
 const result={policy:'339-exact-forecast-per-symbol-gate-v1',notTrade:true,ordersSent:0,actualDeliveryReconstructed:false,productionRadarReconstructed:false,actualFills:false,accountFeesVerified:false,fundingCoverageVerified:false,coverage:{},gateReasons:{},groups:{},receipts:[]};
 for(const symbol of symbols){
  const m=new Map(),fs0=[],windows=[];
  for(const dir of dirs){
   const f=JSON.parse(await fs.readFile(path.join(dir,symbol+'.json'),'utf8'));
   for(const b of f.bars){if(m.has(b.t))throw Error('DUPLICATE_BAR '+symbol);m.set(b.t,b);}
   fs0.push(...f.funding);windows.push(...f.fundingWindows);
  }
  fs0.sort((a,b)=>a.at-b.at);windows.sort((a,b)=>a.start-b.start);
  if(fs0.some((f,i)=>i>0&&f.at===fs0[i-1].at))throw Error('DUPLICATE_FUNDING '+symbol);
  const five=aggregate5(m),ts=[...m.keys()].sort((a,b)=>a-b);
  const c=result.coverage[symbol]={bars:m.size,scheduled:0,missingHistory:0,unavailable:0,mixed:0,aligned:0,precisionCandidates:0,missingCommonPath:0,scoredAligned:0,scoredPrecision:0,notificationAllowed:forecastNotificationAllowed(symbol)};
  for(let t=Math.ceil((ts[0]??0)/TEN)*TEN;t<=(ts.at(-1)??-1);t+=TEN){
   const fill=t+M,end=fill+240*M;
   const phase=t>=SEEN?'KNOWN_PILOT':t<SPLIT&&end<=SPLIT?'TRAIN':t>=SPLIT&&end<=SEEN?'HOLDOUT':'PURGE';
   if(phase==='PURGE')continue;
   c.scheduled++;
   const one=tail(m,t,M,125,true),f=tail(five,t,FIVE,125);
   if(one.length<60||f.length<101){c.missingHistory++;continue;}
   const q=buildStandaloneForecast(one,f,t+1500,symbol);
   if(!q.available){c.unavailable++;continue;}
   const reason=actualForecastGate({...q,symbol,exchange:'WEEX'},t+1500);
   const rk=phase+'/'+symbol+'/'+reason;result.gateReasons[rk]=(result.gateReasons[rk]??0)+1;
   const d=q.combinedDirection==='LONG_BIAS'?1:q.combinedDirection==='SHORT_BIAS'?-1:0;
   if(!d){c.mixed++;continue;}
   const passed=reason==='PRECISION_CANDIDATE';c.aligned++;c.precisionCandidates+=Number(passed);
   let complete=true;for(let u=fill;u<end;u+=M){if(!m.has(u)){complete=false;break;}}
   if(!complete){c.missingCommonPath++;continue;}
   c.scoredAligned++;c.scoredPrecision+=Number(passed);
   const vals={};
   for(const h of H){
    const v=evaluate(d,fill,fill+h*M,m,fs0,windows);vals[h]=v;
    for(const arm of ['ALIGNED',passed?'PRECISION_GATE':'GATE_REJECTED']){
     const key=phase+'/'+(d===1?'LONG':'SHORT')+'/'+arm+'/'+h;
     add(result.groups[key]??=blank(),v,t);
    }
   }
   if(phase==='KNOWN_PILOT')result.receipts.push({symbol,t,d,reason,passed,vals});
  }
 }
 result.groups=Object.fromEntries(Object.entries(result.groups).map(([k,s])=>[k,summarize(s)]));
 result.notes='Uses unchanged production forecast calculation and exact per-symbol eligibility/delivery/precision predicates from branch base. Every ten-minute UTC bucket, 125 closed bars, same complete 240-minute path, next minute open. Forecast direction only; no stops/TP, no global ranking/dedupe/actual alerts, no portfolio P&L. Conditional public fee/funding query assumption; unknown boundary exposure excluded. OHLC and spread proxy not execution. Overlapping observations are correlated. No parameter selection or promotion.';
 await fs.writeFile(out,JSON.stringify(result));console.log('FORECAST_AUDIT_SUMMARY '+JSON.stringify({coverage:result.coverage,groups:Object.fromEntries(Object.entries(result.groups).filter(([k])=>k.includes('/15')||k.includes('/120')).map(([k,s])=>[k,{eligible:s.eligible,measured:s.measured,netMeanBps:s.netMeanBps,stressMeanBps:s.stressMeanBps}]))}));
}
await run(process.argv[2],process.argv[3]);
