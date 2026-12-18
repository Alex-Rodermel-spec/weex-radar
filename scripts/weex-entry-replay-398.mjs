// One-shot public WEEX historical audit. Only prices and already-public model
// journal; no secrets, real account access, orders, or paid Vercel batch reads.
import {writeFile} from 'node:fs/promises';
import {replayRecordedEntry398,entryTotals398} from '../lib/closed-exit-replay-375.mjs';
import {MEMORY_SYMBOLS} from '../memory-universe.mjs';
const M=60000,DAY=1440*M,MAX=275,deadline=Date.now()+175000;
const finite=Number.isFinite,output=process.argv[2];
const get=async(url,ms=6000)=>{
 const r=await fetch(url,{signal:AbortSignal.timeout(ms),redirect:'error',headers:{Accept:'application/json'}});
 if(!r.ok)throw Error('HTTP_'+r.status);const s=await r.text();if(s.length>15000000)throw Error('SIZE');return JSON.parse(s);
};
async function main(){
 const source=await get('https://weex-radar.vercel.app/api/signals?mode=evolution-status',10000);
 const p=source.unifiedPilot,slot=source.slot;
 if(p?.ordersSent!==0||!Array.isArray(p?.history)||!Number.isSafeInteger(slot))throw Error('JOURNAL_UNAVAILABLE');
 const full=p.history.filter(t=>MEMORY_SYMBOLS.includes(t.symbol)&&['LONG','SHORT'].includes(t.direction)).sort((a,b)=>a.entryAt-b.entryAt);
 // Fixed chronological boundary before pricing any strategy. Holdout is
 // selected exactly once in Python, not used to optimize the grid.
 const cut=Math.floor(full[Math.floor(full.length*.65)].entryAt/DAY)*DAY+DAY;
 const eligible=full.filter(t=>t.arm==='DELAY_0'&&!t.executionPolicy397&&finite(t.plannedLevel)&&finite(t.observedAt)&&t.plannedEntryAt===t.entryAt&&slot>=t.entryAt+68*M);
 const jobs=eligible.map(t=>({t,from:Math.floor(t.observedAt/M)*M-28*M}));
 const cache=new Map(),reports=[],reasons={};let requests=0,stopped=false,nextAt=0;
 const schedule=async()=>{
  const at=Math.max(Date.now(),nextAt);nextAt=at+400;
  if(at>=deadline)throw Error('TIME_BUDGET');
  if(at>Date.now())await new Promise(r=>setTimeout(r,at-Date.now()));
 };
 const record=(t,r)=>{reasons[r.state]=(reasons[r.state]??0)+1;reports.push({direction:t.direction,entryAt:t.entryAt,exitAt:t.exitAt,...r});};
 async function run({t,from}){
  if(stopped||Date.now()>=deadline||requests>=MAX){record(t,{state:'BUDGET_REFUSED'});return;}
  const key=t.symbol+'/'+from;
  let task=cache.get(key);
  if(!task){
   requests++;
   task=(async()=>{
    await schedule();
    const url=new URL('https://api-contract.weex.com/capi/v3/market/historyKlines');
    for(const [k,v] of Object.entries({symbol:t.symbol,interval:'1m',startTime:from,endTime:Math.min(slot-M,from+99*M),limit:100,priceType:'LAST'}))url.searchParams.set(k,String(v));
    const j=await get(url),a=j?.data??j;if(!Array.isArray(a))throw Error('SCHEMA');
    const map=new Map();
    for(const v of a){if(!Array.isArray(v)||v.length<5)continue;const [stamp,o,h,l,c]=v.map(Number);if(!Number.isSafeInteger(stamp)||stamp%M||stamp>=slot)continue;map.set(stamp,map.has(stamp)?null:{t:stamp,o,h,l,c});}
    return map;
   })();cache.set(key,task);
  }
  try{record(t,replayRecordedEntry398(t,await task));}
  catch(e){if(/HTTP_(429|403|451)/.test(e.message))stopped=true;record(t,{state:'PRICE_SOURCE_'+(e.message.match(/^HTTP_\d+$/)?.[0]??'UNAVAILABLE')});}
 }
 // Three workers, no retries, globally spaced requests and hard deadline.
 let i=0;await Promise.all(Array.from({length:3},async()=>{while(i<jobs.length)await run(jobs[i++]);}));
 const groups={};
 for(const dir of ['LONG','SHORT']){
  const rows=reports.filter(t=>t.direction===dir);
  const train=rows.filter(t=>t.exitAt<cut),holdout=rows.filter(t=>t.entryAt>=cut);
  groups[dir]={train:entryTotals398(train),holdout:entryTotals398(holdout),
   trainExpected:train.length,holdoutExpected:holdout.length,trainMeasured:train.filter(t=>t.state==='MEASURED').length,holdoutMeasured:holdout.filter(t=>t.state==='MEASURED').length};
 }
 // Even if historical REST coverage is unavailable, perform the exact
 // closed-ledger admission screen; it cannot measure unfilled alternatives.
 const ledgerChase={};
 for(const dir of ['LONG','SHORT']){
  const a=full.filter(t=>t.direction===dir&&finite(t.plannedLevel)&&t.plannedLevel>0&&finite(t.entryPrice)&&finite(t.netBeforeFunding)&&finite(t.stressBeforeFunding));
  const d=dir==='LONG'?1:-1;
  const stats=(rows,cap)=>{const keep=rows.filter(t=>10000*d*(t.entryPrice/t.plannedLevel-1)<=cap);return {opportunities:rows.length,admitted:keep.length,net:keep.reduce((n,t)=>n+t.netBeforeFunding,0),stress:keep.reduce((n,t)=>n+t.stressBeforeFunding,0),baseline:rows.reduce((n,t)=>n+t.netBeforeFunding,0),baselineStress:rows.reduce((n,t)=>n+t.stressBeforeFunding,0)};};
  ledgerChase[dir]={train:Object.fromEntries([3,5,8,10,15,20].map(c=>['CHASE_'+c,stats(a.filter(t=>t.exitAt<cut),c)])),holdout:Object.fromEntries([3,5,8,10,15,20].map(c=>['CHASE_'+c,stats(a.filter(t=>t.entryAt>=cut),c)]))};
 }
 const result={state:'HISTORICAL_ONLY',ledgerChase,slot,cut,journal:full.length,eligible:eligible.length,requests,reasons,groups,notTrade:true,ordersSent:0,automaticPromotion:false};
 await writeFile(output,JSON.stringify(result));console.log('WEEX_ENTRY_REPLAY_398 '+JSON.stringify({slot,cut,journal:full.length,eligible:eligible.length,requests,reasons}));
}
main().catch(e=>{console.log('WEEX_ENTRY_REPLAY_398 '+JSON.stringify({state:'UNAVAILABLE',reason:String(e.message).slice(0,100)}));process.exitCode=0;});
