// One bounded public WEEX historical research run; no account access.
// Chronological split with 120m embargo, deterministic sample before prices.
import {writeFile} from 'node:fs/promises';
import {replayRecordedExit401,exitTotals401,replayJoint402,jointTotals402,JOINT_WINDOW402,replayQuality414,qualityTotals414} from '../lib/closed-exit-replay-375.mjs';
import {MEMORY_SYMBOLS,memoryGroup} from '../memory-universe.mjs';
const quality=process.argv[3]==='--quality-414',expanded=process.argv[3]==='--joint-413',joint=quality||expanded||process.argv[3]==='--joint-402';
const M=60000,DAY=1440*M,deadline=Date.now()+(quality?190000:expanded?165000:140000),output=process.argv[2],cap=quality?20:expanded?32:24,MAX=quality?320:expanded?256:192;
const window=joint?JOINT_WINDOW402:120,totals=quality?qualityTotals414:joint?jointTotals402:exitTotals401;
const tag=quality?'WEEX_QUALITY_414':joint?'WEEX_JOINT_402':'WEEX_EXIT_401';
const startFor=t=>quality?Math.floor(t.observedAt/(5*M))*5*M-180*M:joint?Math.floor(t.observedAt/M)*M-28*M:t.entryAt;
const get=async(url,ms=6500)=>{const r=await fetch(url,{signal:AbortSignal.timeout(ms),redirect:'error'});if(!r.ok)throw Error('HTTP_'+r.status);const s=await r.text();if(s.length>15000000)throw Error('SIZE');return JSON.parse(s);};
async function main(){
 const x=await get('https://weex-radar.vercel.app/api/signals?mode=evolution-status',10000),p=x.unifiedPilot,slot=x.slot;
 if(x.ordersSent!==0||p?.ordersSent!==0||!Number.isSafeInteger(slot)||!Array.isArray(p?.history))throw Error('JOURNAL_UNAVAILABLE');
 const full=p.history.filter(t=>MEMORY_SYMBOLS.includes(t.symbol)&&['LONG','SHORT'].includes(t.direction)).sort((a,b)=>a.entryAt-b.entryAt||a.id.localeCompare(b.id));
 if(full.length<2)throw Error('JOURNAL_TOO_SMALL');
 const cut=Math.floor(full[Math.floor(full.length*.65)].entryAt/DAY)*DAY+DAY;
 const eligible=full.filter(t=>t.arm==='DELAY_0'&&!t.executionPolicy397&&t.entryAt===t.plannedEntryAt&&slot>=t.entryAt+window*M&&(!joint||(Number.isSafeInteger(t.observedAt)&&t.observedAt<t.entryAt&&t.entryAt-Math.floor(t.observedAt/M)*M<=2*M&&Number.isFinite(t.plannedRisk)&&t.plannedRisk>0)));
 const jobs=[];
 for(const direction of ['LONG','SHORT'])for(const phase of ['train','holdout']){
  const rows=eligible.filter(t=>t.direction===direction&&(phase==='train'?t.entryAt+window*M<=cut:(joint?startFor(t)>=cut:t.entryAt>=cut)));
  const n=Math.min(cap,rows.length);
  if(!joint){for(let i=0;i<n;i++)jobs.push({t:rows[Math.floor(i*rows.length/n)],phase});continue;}
  // Outcome-independent round robin: cover instruments before repeating one.
  // Choose evenly spaced records within each instrument, not winning trades.
  const pools=MEMORY_SYMBOLS.map(symbol=>rows.filter(t=>t.symbol===symbol)).filter(a=>a.length),counts=pools.map(()=>0);
  let picked=0;
  while(picked<n)for(let j=0;j<pools.length&&picked<n;j++)if(counts[j]<pools[j].length){counts[j]++;picked++;}
  for(let j=0;j<pools.length;j++)for(let i=0;i<counts[j];i++)jobs.push({t:pools[j][Math.floor(i*pools[j].length/counts[j])],phase});
 }
 let next=0,stopped=false,requests=0,idx=0;const reports=[];
 async function run({t,phase}){
  let r;const bars=new Map();
  try{
   for(let from=startFor(t);from<t.entryAt+window*M;from+=100*M){
    if(stopped||Date.now()>=deadline||requests>=MAX)throw Error('BUDGET_REFUSED');
    const due=Math.max(Date.now(),next);next=due+400;if(due>deadline)throw Error('BUDGET_REFUSED');if(due>Date.now())await new Promise(r=>setTimeout(r,due-Date.now()));requests++;
    const u=new URL('https://api-contract.weex.com/capi/v3/market/historyKlines');
    const end=Math.min(t.entryAt+window*M,from+100*M);
    for(const [k,v] of Object.entries({symbol:t.symbol,interval:'1m',startTime:from,endTime:end-M,limit:100,priceType:'LAST'}))u.searchParams.set(k,String(v));
    const j=await get(u),arr=j.data??j;if(!Array.isArray(arr))throw Error('SCHEMA');
    for(const v of arr){if(!Array.isArray(v)||v.length<5)continue;const [stamp,o,h,l,c]=v.map(Number);if(Number.isSafeInteger(stamp)&&stamp%M===0&&stamp>=from&&stamp<end)bars.set(stamp,bars.has(stamp)?null:{t:stamp,o,h,l,c});}
   }
   r=quality?replayQuality414(t,bars):joint?replayJoint402(t,bars):replayRecordedExit401(t,Array.from({length:120},(_,i)=>bars.get(t.entryAt+i*M)));
  }catch(e){if(/HTTP_(429|403|451)/.test(e.message))stopped=true;r={state:String(e.message).slice(0,60)};}
  reports.push({symbol:t.symbol,direction:t.direction,phase,...r});
 }
 await Promise.all(Array.from({length:3},async()=>{while(idx<jobs.length)await run(jobs[idx++]);}));
 const reasons={},groups={},byMarket={};
 for(const r of reports)reasons[r.state]=(reasons[r.state]??0)+1;
 for(const d of ['LONG','SHORT']){
  const a=reports.filter(t=>t.direction===d),train=a.filter(t=>t.phase==='train'),holdout=a.filter(t=>t.phase==='holdout');
  groups[d]={train:totals(train),holdout:totals(holdout),trainExpected:train.length,holdoutExpected:holdout.length,trainMeasured:train.filter(t=>t.state==='MEASURED').length,holdoutMeasured:holdout.filter(t=>t.state==='MEASURED').length};
 }
 for(const g of ['CRYPTO','METALS','FX','EQUITY'])for(const d of ['LONG','SHORT']){const a=reports.filter(t=>memoryGroup(t.symbol)===g&&t.direction===d);byMarket[g+'/'+d]={expected:a.length,measured:a.filter(t=>t.state==='MEASURED').length,results:totals(a)};}
 const byInstrumentDirection={};
 if(joint)for(const symbol of MEMORY_SYMBOLS)for(const direction of ['LONG','SHORT']){
  const a=reports.filter(t=>t.symbol===symbol&&t.direction===direction),train=a.filter(t=>t.phase==='train'),holdout=a.filter(t=>t.phase==='holdout');
  byInstrumentDirection[symbol+'/'+direction]={ledgerTrades:full.filter(t=>t.symbol===symbol&&t.direction===direction).length,eligible:eligible.filter(t=>t.symbol===symbol&&t.direction===direction).length,
   trainExpected:train.length,holdoutExpected:holdout.length,trainMeasured:train.filter(t=>t.state==='MEASURED').length,holdoutMeasured:holdout.filter(t=>t.state==='MEASURED').length,
   train:totals(train),holdout:totals(holdout)};
 }
 const result={state:'HISTORICAL_ONLY',...(joint?{policy:quality?'quality-replay-414-v1':'joint-replay-402-v1',...(quality?{receiptVerified:false}:{}),byInstrumentDirection,fundingVerified:false,actualFillsVerified:false,changesPortfolio:false}:{}),slot,cut,journal:full.length,eligible:eligible.length,sampled:jobs.length,requests,reasons,groups,byMarket,notTrade:true,ordersSent:0,automaticPromotion:false};
 await writeFile(output,JSON.stringify(result));console.log(tag+' '+JSON.stringify({slot,cut,journal:full.length,eligible:eligible.length,sampled:jobs.length,requests,reasons,groups,...(joint?{coverage:Object.fromEntries(Object.entries(byInstrumentDirection).map(([k,v])=>[k,[v.ledgerTrades,v.eligible,v.trainMeasured,v.holdoutMeasured]]))}:{})}));
}
main().catch(e=>{console.log(tag+' '+JSON.stringify({state:'UNAVAILABLE',reason:String(e.message).slice(0,100)}));process.exitCode=0;});

