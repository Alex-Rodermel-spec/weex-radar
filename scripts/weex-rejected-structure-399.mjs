// One bounded public historical audit of recent original economics refusals.
// This cannot reconstruct historical spread, fills, account capital, or funding.
// Original and alternative arms use the SAME minute opens and 26/46bps cost
// references; 46bps is upper bound of the admitted observation spread model.
import {writeFile} from 'node:fs/promises';
import {entryRoom,replanStructure399} from '../lib/decision-desk-350.mjs';
import {researchRiskPlan} from '../lib/canonical-timing.mjs';
import {evaluateExitPath} from '../lib/scenario-timing-exit.mjs';
import {sessionForMarket} from '../lib/mega-market-entry.mjs';
import {MEMORY_SYMBOLS,memoryGroup} from '../memory-universe.mjs';
const M=60000,cap=12,deadline=Date.now()+125000,output=process.argv[2],finite=Number.isFinite;
const arms=['BASE_30','HOLD_BRACKET_120','STRUCTURE_TP_120','STRUCTURE_TPSL_120'];
const get=async(url)=>{const r=await fetch(url,{signal:AbortSignal.timeout(7000),redirect:'error'});if(!r.ok)throw Error('HTTP_'+r.status);const s=await r.text();if(s.length>15000000)throw Error('SIZE');return JSON.parse(s);};
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(x=>finite(x)&&x>0)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
function replay(p,map,slot,cost){
 const q={...p,cost},price=map.get(p.first)?.o;
 const room=entryRoom(q,{closedBars:[...map.values()].filter(Boolean)},p.checkFrom,{structure399:true});
 const source=Array.from({length:(p.first-p.checkFrom)/M},(_,i)=>map.get(p.checkFrom+i*M));
 if(!finite(price)||Math.abs(price-p.entryPrice)>1e-8*Math.max(1,price)||!source.every((b,i)=>valid(b,p.checkFrom+i*M)))return null;
 const result={};
 for(const k of arms){
  const horizon=k==='BASE_30'?30:120;
  const seed=k.startsWith('STRUCTURE')?replanStructure399(q,room,{tighten:k==='STRUCTURE_TPSL_120'}):q;
  if(!seed){result[k]=room.state==='UNKNOWN'?{state:'MISSING',reason:'STRUCTURE_PATH_MISSING'}:{state:'SKIP',reason:'NO_CAUSAL_STRUCTURE_PLAN',net:0,stress:0};continue;}
  const d=seed.d,skip=reason=>({state:'SKIP',reason,net:0,stress:0});
  if(!sessionForMarket(memoryGroup(seed.symbol),seed.first)||source.some(b=>d*((d===1?b.l:b.h)-seed.stop)<=0||d*((d===1?b.h:b.l)-seed.take1)>=0||d*(b.c-seed.level)<0)||d*(price-seed.level)<0||d*(seed.take1-price)<=0){result[k]=skip('ENTRY_INVALID');continue;}
  const risk=researchRiskPlan(d,price,seed.stop,seed.target,cost,250,20);
  if(!risk||risk.riskBps>250||risk.rewardBps<=0||risk.netRR<1){result[k]=skip('LOW_FILL_NET_RR_OR_RISK');continue;}
  const count=Math.min(horizon,(slot-p.first)/M),bars=Array.from({length:count},(_,i)=>map.get(p.first+i*M));
  if(!bars.length||!bars.every((b,i)=>valid(b,p.first+i*M))){result[k]={state:'MISSING'};continue;}
  const v=evaluateExitPath(seed,bars,0,'BRACKET',{horizon,costBps:cost});
  result[k]=v?{state:v.status,reason:v.reason,net:v.netBps,stress:v.netBps-10,stop:seed.stop,target:seed.target,netRR:risk.netRR,exit:v.exit,exitAt:v.exitAt}: {state:'MISSING'};
 }
 return {...result,room:{state:room.state,barrier:room.barrier,atr:room.structure399?.atr,oppositePivot:room.structure399?.oppositePivot}};
}
async function main(){
 const x=await get('https://weex-radar.vercel.app/api/signals?mode=evolution-status'),slot=x.slot;
 if(x.ordersSent!==0||!Number.isSafeInteger(slot))throw Error('JOURNAL_UNAVAILABLE');
 const audits=x.unifiedPilot?.audit??[],lives=x.canonicalLifecycle?.records??[],refused=new Set(audits.filter(v=>['LOW_FILL_NET_RR','TARGET_BELOW_COST'].includes(v.reason)).map(v=>v.id));
 // Fixed outcome-independent recent slice; only complete logged SMART levels
 // and actual scenario opening quote. Verify original symmetric 1R/2R layout.
 const a=lives.filter(v=>refused.has(v.id)&&v.scenarioLinked&&MEMORY_SYMBOLS.includes(v.symbol)&&[v.entryAt,v.firstSeenAt].every(Number.isSafeInteger)&&[v.entryPrice,v.stop,v.tp1,v.tp2].every(finite)).map(v=>({id:v.id,symbol:v.symbol,d:v.direction==='LONG'?1:-1,first:v.entryAt,checkFrom:Math.floor(v.firstSeenAt/M)*M,observedAt:v.firstSeenAt,level:2*v.tp1-v.tp2,stop:v.stop,take1:v.tp1,target:v.tp2,entryPrice:v.entryPrice})).filter(p=>Math.abs(p.level-(p.stop+p.take1)/2)<1e-8*Math.max(1,p.level)&&p.first>p.observedAt&&p.first-p.checkFrom<=3*M).sort((a,b)=>a.first-b.first);
 const mature=a.filter(p=>p.first+120*M<=slot).slice(-cap);
 const btc=a.find(v=>v.id==='3a0f382acae6139d0a546b38fc5c5850');
 // The current rejection ring may cover less than 120 minutes. Keep recent
 // examples as censored observations and separately test old journal entries,
 // without selecting profitable examples. Chronological evenly-spaced sample.
 const recent=a.filter(p=>p.first+30*M<=slot&&!mature.some(q=>q.id===p.id)).slice(-8);
 const full=(x.unifiedPilot.history??[]).filter(p=>p.arm==='DELAY_0'&&!p.executionPolicy397&&MEMORY_SYMBOLS.includes(p.symbol)&&[p.plannedLevel,p.stop,p.target,p.costBps,p.entryPrice,p.notional,p.netBeforeFunding].every(finite)&&Number.isSafeInteger(p.observedAt)&&p.entryAt===p.plannedEntryAt&&p.entryAt>=x.unifiedPilot.entryQuality?.at&&p.entryAt+120*M<=slot&&Math.abs((p.target-p.plannedLevel)+2*(p.stop-p.plannedLevel))<1e-8*Math.max(1,p.plannedLevel)).sort((a,b)=>a.entryAt-b.entryAt);
 const old=[];
 for(const direction of ['LONG','SHORT']){
  const rows=full.filter(p=>p.direction===direction),n=Math.min(12,rows.length);
  for(let i=0;i<n;i++){
   const h=rows[Math.floor(i*rows.length/n)],d=direction==='LONG'?1:-1;
   old.push({id:h.id,symbol:h.symbol,d,first:h.entryAt,checkFrom:Math.floor(h.observedAt/M)*M,observedAt:h.observedAt,level:h.plannedLevel,stop:h.stop,take1:(h.plannedLevel+h.target)/2,target:h.target,entryPrice:h.entryPrice,recorded:{cost:h.costBps,net:h.netBeforeFunding,notional:h.notional,reason:h.reason,exitAt:h.exitAt,exitPrice:h.exitPrice}});
  }
 }
 const rejected=[...mature,...recent,...(btc&&![...mature,...recent].some(v=>v.id===btc.id)?[btc]:[])];
 const jobs=[...rejected,...old];let requests=0,nextAt=0,stopped=false,index=0;const results=[];
 async function run(p){
  if(stopped||Date.now()>deadline)return;
  const start=Math.floor(p.checkFrom/(5*M))*5*M-180*M,end=Math.min(slot,p.first+120*M);
  const map=new Map();
  try{
   for(let from=start;from<end;from+=100*M){
    if(stopped||Date.now()>deadline||requests>=180)throw Error('BUDGET');
    const due=Math.max(Date.now(),nextAt);nextAt=due+400;if(due>Date.now())await new Promise(r=>setTimeout(r,due-Date.now()));requests++;
    const u=new URL('https://api-contract.weex.com/capi/v3/market/historyKlines');
    for(const [k,v] of Object.entries({symbol:p.symbol,interval:'1m',startTime:from,endTime:Math.min(end-M,from+99*M),limit:100,priceType:'LAST'}))u.searchParams.set(k,String(v));
    const j=await get(u),arr=j.data??j;if(!Array.isArray(arr))throw Error('SCHEMA');
    for(const v of arr){const [t,o,h,l,c]=v.map(Number);if(t>=from&&t<Math.min(end,from+100*M)&&Number.isSafeInteger(t)&&t%M===0)map.set(t,map.has(t)?null:{t,o,h,l,c});}
   }
   const lo=replay(p,map,slot,p.recorded?.cost??26),hi=p.recorded?lo:replay(p,map,slot,46);
   const b=lo?.BASE_30,h=p.recorded;
   const parity=!!h&&b?.state==='MEASURED'&&b.exitAt===h.exitAt&&b.reason===h.reason&&Math.abs(b.exit-h.exitPrice)<=1e-8*Math.max(1,h.exitPrice)&&Math.abs(b.net*h.notional/10000-h.net)<1e-8;
   results.push({id:p.id,symbol:p.symbol,direction:p.d===1?'LONG':'SHORT',at:p.first,mature:p.first+120*M<=slot,sample:h?'RECORDED':'REJECTED',parity,lo,hi});
  }catch(e){if(/HTTP_(429|403|451)/.test(e.message))stopped=true;results.push({id:p.id,symbol:p.symbol,at:p.first,error:e.message.slice(0,50)});}
 }
 await Promise.all(Array.from({length:3},async()=>{while(index<jobs.length)await run(jobs[index++]);}));
 const summary={state:'RECENT_REJECTED_SAMPLE_ONLY',slot,refused:refused.size,completeLevels:a.length,mature:mature.length,recent:recent.length,recordedEligible:full.length,recordedSample:old.length,requests,results,notTrade:true,ordersSent:0,promotion:false};
 await writeFile(output,JSON.stringify(summary));console.log('WEEX_REJECTED_STRUCTURE_399 '+JSON.stringify({...summary,results:results.map(r=>({id:r.id,symbol:r.symbol,direction:r.direction,mature:r.mature,sample:r.sample,parity:r.parity,error:r.error,matched:!!r.lo&&!!r.hi})),btc:results.find(r=>r.id==='3a0f382acae6139d0a546b38fc5c5850')??null}));
}
main().catch(e=>{console.log('WEEX_REJECTED_STRUCTURE_399 '+JSON.stringify({state:'UNAVAILABLE',reason:String(e.message).slice(0,100)}));});
