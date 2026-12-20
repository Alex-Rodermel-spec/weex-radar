// Historical, closed-fill selected sample only. Same #404 profile helper.
// One bounded public status read + at most 48 historical 15m requests.
import {writeFile} from 'node:fs/promises';
import {profileDay404,previousDays404,dayRegime404,outsideValueMid404} from '../lib/volume-regime-404.mjs';
import {MEMORY_SYMBOLS} from '../memory-universe.mjs';
const DAY=86400000,Q=900000,MAX=48,deadline=Date.now()+100000;
const day=t=>Math.floor(t/DAY)*DAY,finite=Number.isFinite;
let requests=0,next=0,stopped=false;
const get=async(u,ms=6500)=>{const r=await fetch(u,{redirect:'error',signal:AbortSignal.timeout(ms)});if(!r.ok)throw Error('HTTP_'+r.status);const t=await r.text();if(t.length>15000000)throw Error('SIZE');return JSON.parse(t);};
async function readDay(symbol,d){
 if(stopped||requests>=MAX||Date.now()>=deadline)throw Error('BUDGET_REFUSED');
 const due=Math.max(Date.now(),next);next=due+400;if(due>deadline)throw Error('BUDGET_REFUSED');if(due>Date.now())await new Promise(r=>setTimeout(r,due-Date.now()));requests++;
 const u=new URL('https://api-contract.weex.com/capi/v3/market/historyKlines');
 for(const [k,v] of Object.entries({symbol,interval:'15m',startTime:d,endTime:d+DAY-Q,limit:100,priceType:'LAST'}))u.searchParams.set(k,String(v));
 const j=await get(u),arr=j.data??j;if(!Array.isArray(arr))throw Error('SCHEMA');
 return arr.filter(x=>Array.isArray(x)&&x.length>=6).map(a=>{const [t,o,h,l,c,v]=a.map(Number);return {t,o,h,l,c,v};}).filter(b=>b.t>=d&&b.t<d+DAY&&b.t%Q===0);
}
async function main(){
 const x=await get('https://weex-radar.vercel.app/api/signals?mode=evolution-status',12000),p=x.unifiedPilot;
 if(x.ordersSent!==0||p?.ordersSent!==0||!Array.isArray(p?.history))throw Error('LEDGER_UNAVAILABLE');
 const h=p.history.filter(t=>MEMORY_SYMBOLS.includes(t.symbol)&&['LONG','SHORT'].includes(t.direction)&&Number.isSafeInteger(t.observedAt)&&t.observedAt<t.entryAt&&[t.entryPrice,t.netBeforeFunding,t.notional].every(finite)&&t.notional>0).sort((a,b)=>a.entryAt-b.entryAt);
 if(h.length<20)throw Error('SMALL_SAMPLE');
 const cut=day(h[Math.floor(.65*h.length)].entryAt)+DAY;
 const cells=new Map();for(const t of h){
  const phase=t.exitAt<cut?'TRAIN':t.observedAt>=cut?'HOLDOUT':null;if(!phase)continue;
  const key=phase+'/'+t.symbol+'/'+day(t.observedAt);if(!cells.has(key))cells.set(key,[]);cells.get(key).push(t);
 }
 // Deterministic corpus selected before looking at profile or PnL. Cover
 // symbols first, then additional symbol-days, in each chronological phase.
 const jobs=[];
 for(const phase of ['TRAIN','HOLDOUT']){
  const pools=MEMORY_SYMBOLS.map(symbol=>[...cells.entries()].filter(([k])=>k.startsWith(phase+'/'+symbol+'/'))).filter(a=>a.length);
  for(let i=0;jobs.filter(j=>j.phase===phase).length<12&&pools.some(a=>a.length>i);i++)for(const a of pools)if(a[i]&&jobs.filter(j=>j.phase===phase).length<12)jobs.push({phase,key:a[i][0],trades:a[i][1]});
 }
 const reports=[],reasons={};let cursor=0;
 const inc=k=>reasons[k]=(reasons[k]??0)+1;
 await Promise.all(Array.from({length:3},async()=>{while(cursor<jobs.length){
  const {phase,trades}=jobs[cursor++],symbol=trades[0].symbol,asOf=day(trades[0].observedAt),dates=previousDays404(symbol,asOf);let a=null,b=null;
  try{
   if(dates.length){a=profileDay404(symbol,dates[0],await readDay(symbol,dates[0]),asOf);if(!a)inc('PROFILE_MISSING');}
   if(a&&dates.length>1){b=profileDay404(symbol,dates[1],await readDay(symbol,dates[1]),asOf);if(!b)inc('OLDER_PROFILE_MISSING');}
  }catch(e){if(/HTTP_(403|429|451)/.test(e.message))stopped=true;inc(String(e.message).slice(0,40));}
  const regime=dayRegime404(a,b);
  for(const t of trades)reports.push({phase,symbol,direction:t.direction,day:asOf,profile:!!a,regime,mid:outsideValueMid404(a,t.entryPrice),net:t.netBeforeFunding,stress:t.netBeforeFunding-t.notional*.001});
 }}));
 const report={policy:'volume-replay-404-v1',state:'CLOSED_FILL_FILTER_SCREEN_ONLY',cut,journal:p.history.length,eligible:h.length,symbolDays:jobs.length,sampled:reports.length,requests,reasons,reports,ordersSent:0,automaticPromotion:false,fundingVerified:false};
 await writeFile(process.argv[2],JSON.stringify(report));console.log('WEEX_VOLUME_404 '+JSON.stringify({...report,reports:undefined,profileCoverage:reports.filter(r=>r.profile).length,twoDayCoverage:reports.filter(r=>r.regime!=='UNKNOWN').length}));
}
main().catch(e=>{console.log('WEEX_VOLUME_404 '+JSON.stringify({state:'UNAVAILABLE',reason:String(e.message).slice(0,100)}));process.exitCode=1;});
