// One bounded public WEEX historical research run; no account access.
// Chronological split with 120m embargo, deterministic sample before prices.
import {writeFile} from 'node:fs/promises';
import {replayRecordedExit401,exitTotals401} from '../lib/closed-exit-replay-375.mjs';
import {MEMORY_SYMBOLS,memoryGroup} from '../memory-universe.mjs';
const M=60000,DAY=1440*M,deadline=Date.now()+140000,output=process.argv[2],cap=24,MAX=192;
const get=async(url,ms=6500)=>{const r=await fetch(url,{signal:AbortSignal.timeout(ms),redirect:'error'});if(!r.ok)throw Error('HTTP_'+r.status);const s=await r.text();if(s.length>15000000)throw Error('SIZE');return JSON.parse(s);};
async function main(){
 const x=await get('https://weex-radar.vercel.app/api/signals?mode=evolution-status',10000),p=x.unifiedPilot,slot=x.slot;
 if(x.ordersSent!==0||p?.ordersSent!==0||!Number.isSafeInteger(slot)||!Array.isArray(p?.history))throw Error('JOURNAL_UNAVAILABLE');
 const full=p.history.filter(t=>MEMORY_SYMBOLS.includes(t.symbol)&&['LONG','SHORT'].includes(t.direction)).sort((a,b)=>a.entryAt-b.entryAt||a.id.localeCompare(b.id));
 if(full.length<2)throw Error('JOURNAL_TOO_SMALL');
 const cut=Math.floor(full[Math.floor(full.length*.65)].entryAt/DAY)*DAY+DAY;
 const eligible=full.filter(t=>t.arm==='DELAY_0'&&!t.executionPolicy397&&t.entryAt===t.plannedEntryAt&&slot>=t.entryAt+120*M);
 const jobs=[];
 for(const direction of ['LONG','SHORT'])for(const phase of ['train','holdout']){
  const rows=eligible.filter(t=>t.direction===direction&&(phase==='train'?t.entryAt+120*M<=cut:t.entryAt>=cut));
  const n=Math.min(cap,rows.length);
  for(let i=0;i<n;i++)jobs.push({t:rows[Math.floor(i*rows.length/n)],phase});
 }
 let next=0,stopped=false,requests=0,idx=0;const reports=[];
 async function run({t,phase}){
  let r;const bars=new Map();
  try{
   for(let from=t.entryAt;from<t.entryAt+120*M;from+=100*M){
    if(stopped||Date.now()>=deadline||requests>=MAX)throw Error('BUDGET_REFUSED');
    const due=Math.max(Date.now(),next);next=due+400;if(due>deadline)throw Error('BUDGET_REFUSED');if(due>Date.now())await new Promise(r=>setTimeout(r,due-Date.now()));requests++;
    const u=new URL('https://api-contract.weex.com/capi/v3/market/historyKlines');
    const end=Math.min(t.entryAt+120*M,from+100*M);
    for(const [k,v] of Object.entries({symbol:t.symbol,interval:'1m',startTime:from,endTime:end-M,limit:100,priceType:'LAST'}))u.searchParams.set(k,String(v));
    const j=await get(u),arr=j.data??j;if(!Array.isArray(arr))throw Error('SCHEMA');
    for(const v of arr){if(!Array.isArray(v)||v.length<5)continue;const [stamp,o,h,l,c]=v.map(Number);if(Number.isSafeInteger(stamp)&&stamp%M===0&&stamp>=from&&stamp<end)bars.set(stamp,bars.has(stamp)?null:{t:stamp,o,h,l,c});}
   }
   r=replayRecordedExit401(t,Array.from({length:120},(_,i)=>bars.get(t.entryAt+i*M)));
  }catch(e){if(/HTTP_(429|403|451)/.test(e.message))stopped=true;r={state:String(e.message).slice(0,60)};}
  reports.push({symbol:t.symbol,direction:t.direction,phase,...r});
 }
 await Promise.all(Array.from({length:3},async()=>{while(idx<jobs.length)await run(jobs[idx++]);}));
 const reasons={},groups={},byMarket={};
 for(const r of reports)reasons[r.state]=(reasons[r.state]??0)+1;
 for(const d of ['LONG','SHORT']){
  const a=reports.filter(t=>t.direction===d),train=a.filter(t=>t.phase==='train'),holdout=a.filter(t=>t.phase==='holdout');
  groups[d]={train:exitTotals401(train),holdout:exitTotals401(holdout),trainExpected:train.length,holdoutExpected:holdout.length,trainMeasured:train.filter(t=>t.state==='MEASURED').length,holdoutMeasured:holdout.filter(t=>t.state==='MEASURED').length};
 }
 for(const g of ['CRYPTO','METALS','FX','EQUITY'])for(const d of ['LONG','SHORT']){const a=reports.filter(t=>memoryGroup(t.symbol)===g&&t.direction===d);byMarket[g+'/'+d]={expected:a.length,measured:a.filter(t=>t.state==='MEASURED').length,results:exitTotals401(a)};}
 const result={state:'HISTORICAL_ONLY',slot,cut,journal:full.length,eligible:eligible.length,sampled:jobs.length,requests,reasons,groups,byMarket,notTrade:true,ordersSent:0,automaticPromotion:false};
 await writeFile(output,JSON.stringify(result));console.log('WEEX_EXIT_401 '+JSON.stringify({slot,cut,journal:full.length,eligible:eligible.length,sampled:jobs.length,requests,reasons,groups}));
}
main().catch(e=>{console.log('WEEX_EXIT_401 '+JSON.stringify({state:'UNAVAILABLE',reason:String(e.message).slice(0,100)}));process.exitCode=0;});
