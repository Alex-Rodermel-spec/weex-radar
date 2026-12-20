// One bounded public historical screen: exact recorded entry/exit parity plus
// separately logged recent direction conflicts. Never infer historic quotes.
import {writeFile} from 'node:fs/promises';
import {MEMORY_SYMBOLS} from '../memory-universe.mjs';
import {explainTiming,compareCanonicalTiming,earlyEntrySeed398} from '../lib/canonical-timing.mjs';
import {plans406,compare406,ARMS406} from '../lib/direction-entry-406.mjs';
import {replayProfitExit} from '../lib/scenario-profit-capture.mjs';
const M=60000,F=5*M,D=1440*M,MAX=144,deadline=Date.now()+135000;
const finite=Number.isFinite,close=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(a),Math.abs(b));
const get=async(u,ms=6500)=>{const r=await fetch(u,{signal:AbortSignal.timeout(ms),redirect:'error'});if(!r.ok)throw Error('HTTP_'+r.status);const s=await r.text();if(s.length>15000000)throw Error('SIZE');return JSON.parse(s);};
const helpers={compare:compareCanonicalTiming,early:earlyEntrySeed398};
const keys=ARMS406.map(x=>x==='CONTROL'?'BASE_30':x);
let requests=0,next=0,stopped=false;
async function candles(symbol,from,to){
 const map=new Map();
 for(let start=from;start<to;start+=100*M){
  if(stopped||requests>=MAX||Date.now()>=deadline)throw Error('BUDGET_REFUSED');
  const due=Math.max(Date.now(),next);next=due+400;if(due>deadline)throw Error('BUDGET_REFUSED');if(due>Date.now())await new Promise(r=>setTimeout(r,due-Date.now()));requests++;
  const end=Math.min(to,start+100*M),u=new URL('https://api-contract.weex.com/capi/v3/market/historyKlines');
  for(const [k,v] of Object.entries({symbol,interval:'1m',startTime:start,endTime:end-M,limit:100,priceType:'LAST'}))u.searchParams.set(k,String(v));
  const j=await get(u),arr=j.data??j;if(!Array.isArray(arr))throw Error('SCHEMA');
  for(const r of arr){if(!Array.isArray(r)||r.length<5)continue;const [t,o,h,l,c]=r.map(Number);if(Number.isSafeInteger(t)&&t%M===0&&t>=start&&t<end)map.set(t,map.has(t)?null:{t,o,h,l,c});}
 }
 return map;
}
const totals=(rows,arms=keys)=>{
 const o=Object.fromEntries(arms.map(k=>[k,{opportunities:0,admitted:0,net:0,stress:0,baseline:0,baselineStress:0}]));
 for(const r of rows.filter(r=>r.state==='MEASURED'))for(const k of arms){
  const v=r.out[k],b=r.out.BASE_30;if(!v||!b)continue;const a=o[k];a.opportunities++;a.admitted+=Number(v.admitted);a.net+=v.net;a.stress+=v.stress;a.baseline+=b.net;a.baselineStress+=b.stress;
 }
 return o;
};
function outcomes(v,scale){
 return Object.fromEntries(Object.entries(v).map(([k,a])=>[k==='CONTROL'?'BASE_30':k,!a?null:a.skipped?{admitted:false,net:0,stress:0}:{admitted:true,net:a.netBps*scale,stress:a.stressBps*scale}]));
}
async function main(){
 const x=await get('https://weex-radar.vercel.app/api/signals?mode=evolution-status',12000),p=x.unifiedPilot,slot=x.slot;
 if(x.ordersSent!==0||p?.ordersSent!==0||!Number.isSafeInteger(slot)||!Array.isArray(p?.history))throw Error('JOURNAL_UNAVAILABLE');
 const full=p.history.filter(t=>MEMORY_SYMBOLS.includes(t.symbol)&&['LONG','SHORT'].includes(t.direction)).sort((a,b)=>a.entryAt-b.entryAt);
 if(full.length<2)throw Error('SMALL_SAMPLE');
 const cut=Math.floor(full[Math.floor(.65*full.length)].entryAt/D)*D+D;
 const eligible=full.filter(t=>t.arm==='DELAY_0'&&!t.executionPolicy397&&t.entryAt===t.plannedEntryAt&&t.entryAt>=p.entryQuality?.at&&Number.isSafeInteger(t.observedAt)&&t.observedAt<t.entryAt&&slot>=t.entryAt+30*M&&[t.plannedLevel,t.stop,t.target,t.costBps,t.entryPrice,t.netBeforeFunding,t.notional].every(finite)&&t.notional>0&&close(t.target,t.plannedLevel+2*(t.plannedLevel-t.stop)));
 const jobs=[],reports=[],conflicts=[];
 for(const direction of ['LONG','SHORT'])for(const phase of ['train','holdout']){
  const rows=eligible.filter(t=>t.direction===direction&&(phase==='train'?t.entryAt+30*M<=cut:Math.floor(t.observedAt/M)*M>=cut)),n=Math.min(24,rows.length);
  const pools=MEMORY_SYMBOLS.map(s=>rows.filter(t=>t.symbol===s)).filter(a=>a.length),counts=pools.map(()=>0);
  let picked=0;while(picked<n)for(let j=0;j<pools.length&&picked<n;j++)if(counts[j]<pools[j].length){counts[j]++;picked++;}
  for(let j=0;j<pools.length;j++)for(let i=0;i<counts[j];i++)jobs.push({t:pools[j][Math.floor(i*pools[j].length/counts[j])],phase});
 }
 // Bounded recent mismatch ring, not every cumulative rejection. Actual
 // logged native direction; reconstruct price-only plan, no receipt/volume
 // reconstruction. Compare both using conservative 46bps and +10 stress.
 const mismatch=(x.canonicalTiming?.planRejections??[]).filter(t=>t.reason==='PLAN_DIRECTION_MISMATCH'&&t.commonState==='CANDIDATE_WATCH'&&!t.sources?.includes('SMART_SCENARIO')&&MEMORY_SYMBOLS.includes(t.symbol)&&['LONG','SHORT'].includes(t.direction)&&['LONG','SHORT'].includes(t.detail)&&t.detail!==t.direction&&Number.isSafeInteger(t.at)&&Number.isSafeInteger(t.entryAt)&&t.entryAt>t.at&&slot>=t.entryAt+30*M).slice(-24);
 let cursor=0;
 async function recorded({t,phase}){
  let r;try{
   const first=t.entryAt,checkFrom=Math.floor(t.observedAt/M)*M,d=t.direction==='LONG'?1:-1,q={id:t.id,symbol:t.symbol,d,first,checkFrom,observedAt:t.observedAt,level:t.plannedLevel,take1:(t.plannedLevel+t.target)/2,stop:t.stop,target:t.target,cost:t.costBps};
   const map=await candles(t.symbol,checkFrom,first+30*M),bars=Array.from({length:30},(_,i)=>map.get(first+i*M)),b=replayProfitExit(q,bars,'ORIGINAL');
   if(!b||!close(b.entry,t.entryPrice)||!close(b.exit,t.exitPrice)||b.exitAt!==t.exitAt||b.reason!==t.reason||!close(t.notional*b.netBps/10000,t.netBeforeFunding))throw Error('BASELINE_MISMATCH');
   const values=compare406({kind:'ALIGNED',signal:q,native:q},map,helpers),out=outcomes(values,t.notional/10000);
   if(!out.BASE_30?.admitted||!close(out.BASE_30.net,t.netBeforeFunding))throw Error('ADMISSION_MISMATCH');
   r={state:'MEASURED',out};
  }catch(e){if(/HTTP_(429|403|451)/.test(e.message))stopped=true;r={state:String(e.message).slice(0,60)};}
  reports.push({symbol:t.symbol,direction:t.direction,phase,...r});
 }
 async function conflict(t){
  let r;try{
   const at=Math.floor(t.at/M)*M,anchor=Math.floor(at/F)*F,map=await candles(t.symbol,anchor-20*M,t.entryAt+30*M),native=t.detail==='LONG'?1:-1;
   const row={symbol:t.symbol,at:t.at,live:{time:at},sessionPreference:'IN_MODEL_SESSION',book:{spreadBps:20},mtf:{frames:{5:{dir:native,end:anchor}}},closedBars:[...map.values()].filter(b=>b&&b.t<at).sort((a,b)=>a.t-b.t)};
   const p={id:t.id,symbol:t.symbol,direction:t.direction,entryAt:t.entryAt,firstSeenAt:t.at,state:'WAIT_ENTRY_CHECK',commonState:'CANDIDATE_WATCH'};
   const explain=(...a)=>explainTiming(...a.slice(0,4),{...a[4],priceOnly:true});
   const audit=explain(p,row,at,t.at);
   if(audit.reason!=='PLAN_DIRECTION_MISMATCH'||audit.detail!==t.detail)throw Error('LOGGED_PLAN_STATE_NOT_RECONSTRUCTED');
   const plans=plans406(p,row,audit,at,t.at,explain,true);
   if(!plans?.native)throw Error('NATIVE_PLAN_UNAVAILABLE');
   const out=outcomes(compare406(plans,map,helpers),1);
   r={state:'MEASURED',signalPlan:!!plans.signal,out};
  }catch(e){if(/HTTP_(429|403|451)/.test(e.message))stopped=true;r={state:String(e.message).slice(0,60)};}
  conflicts.push({symbol:t.symbol,direction:t.direction,...r});
 }
 // Prioritize logged conflicts, then fixed deterministic ledger sample.
 await Promise.all(Array.from({length:3},async()=>{while(cursor<mismatch.length+jobs.length){const i=cursor++;if(i<mismatch.length)await conflict(mismatch[i]);else await recorded(jobs[i-mismatch.length]);}}));
 const reasons={},conflictReasons={},groups={},byInstrumentDirection={};
 for(const r of reports)reasons[r.state]=(reasons[r.state]??0)+1;
 for(const r of conflicts)conflictReasons[r.state]=(conflictReasons[r.state]??0)+1;
 const group=rows=>{const a=rows.filter(t=>t.phase==='train'),b=rows.filter(t=>t.phase==='holdout');return {train:totals(a),holdout:totals(b),trainExpected:a.length,holdoutExpected:b.length,trainMeasured:a.filter(t=>t.state==='MEASURED').length,holdoutMeasured:b.filter(t=>t.state==='MEASURED').length};};
 for(const direction of ['LONG','SHORT']){
  groups[direction]=group(reports.filter(t=>t.direction===direction));
  for(const symbol of MEMORY_SYMBOLS)byInstrumentDirection[symbol+'/'+direction]={...group(reports.filter(t=>t.symbol===symbol&&t.direction===direction)),ledgerTrades:full.filter(t=>t.symbol===symbol&&t.direction===direction).length,eligible:eligible.filter(t=>t.symbol===symbol&&t.direction===direction).length};
 }
 const conflictSummary={sampled:mismatch.length,reasons:conflictReasons,signalPlans:conflicts.filter(r=>r.signalPlan).length,units:'BPS_PRICE_ONLY_46_COST_PLUS_10_STRESS',long:totals(conflicts.filter(r=>r.direction==='LONG')),short:totals(conflicts.filter(r=>r.direction==='SHORT'))};
 const result={state:'HISTORICAL_ONLY',policy:'direction-replay-406-v1',slot,cut,journal:full.length,eligible:eligible.length,sampled:jobs.length,requests,reasons,groups,byInstrumentDirection,conflictSummary,fundingVerified:false,actualFillsVerified:false,ordersSent:0,automaticPromotion:false};
 await writeFile(process.argv[2],JSON.stringify(result));console.log('WEEX_DIRECTION_406 '+JSON.stringify({slot,cut,journal:full.length,eligible:eligible.length,sampled:jobs.length,requests,reasons,groups,conflictSummary}));
}
main().catch(e=>{console.log('WEEX_DIRECTION_406 '+JSON.stringify({state:'UNAVAILABLE',reason:String(e.message).slice(0,100)}));process.exitCode=1;});
