// One-shot historical, no account access. Existing canonical and partial engine.
import {writeFile} from 'node:fs/promises';
import {MEMORY_SYMBOLS} from '../memory-universe.mjs';
import {netRR405,closeBox405,exitVariants405} from '../lib/canonical-economics-405.mjs';
import {replayProfitExit} from '../lib/scenario-profit-capture.mjs';
const M=60000,F=5*M,D=1440*M,MAX=192,deadline=Date.now()+140000;
const finite=Number.isFinite,close=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(a),Math.abs(b));
const get=async(u,ms=6500)=>{const r=await fetch(u,{signal:AbortSignal.timeout(ms),redirect:'error'});if(!r.ok)throw Error('HTTP_'+r.status);const s=await r.text();if(s.length>15000000)throw Error('SIZE');return JSON.parse(s);};
const side=t=>t.direction==='LONG'?1:-1;
const thresholds={BASE_30:0,RR1:1,RR13:1.3,RR15:1.5,RR2:2};
const ids=[...Object.keys(thresholds),'PBD_MIN','PBD_BOUNDED','RR13_PBD','RR15_PBD','PARTIAL_1R','PARTIAL_12R','BRACKET_CAP25R','PARTIAL_12_CAP25R'];
const base=t=>({net:t.netBeforeFunding,stress:t.netBeforeFunding-t.notional*.001,admitted:true});
const skip={net:0,stress:0,admitted:false};
function filters(t){
 const b=base(t),rr=netRR405(side(t),t.entryPrice,t.stop,t.target,t.costBps);
 return Object.fromEntries(Object.entries(thresholds).map(([k,n])=>[k,k==='BASE_30'||rr>=n?b:skip]));
}
function totals(rows,keys){
 const res=Object.fromEntries(keys.map(k=>[k,{opportunities:0,admitted:0,net:0,stress:0,baseline:0,baselineStress:0,partialTaken:0}]));
 for(const r of rows.filter(r=>r.state==='MEASURED'))for(const k of keys){
  const v=r.out[k];if(!v)continue;const a=res[k],b=r.out.BASE_30;a.opportunities++;a.admitted+=Number(v.admitted);a.net+=v.net;a.stress+=v.stress;a.baseline+=b.net;a.baselineStress+=b.stress;a.partialTaken+=Number(v.partialTaken===true);
 }
 return res;
}
async function main(){
 const x=await get('https://weex-radar.vercel.app/api/signals?mode=evolution-status',10000),p=x.unifiedPilot,slot=x.slot;
 if(x.ordersSent!==0||p?.ordersSent!==0||!Number.isSafeInteger(slot)||!Array.isArray(p?.history))throw Error('JOURNAL_UNAVAILABLE');
 const full=p.history.filter(t=>MEMORY_SYMBOLS.includes(t.symbol)&&['LONG','SHORT'].includes(t.direction)).sort((a,b)=>a.entryAt-b.entryAt||a.id.localeCompare(b.id));
 const valid=full.filter(t=>netRR405(side(t),t.entryPrice,t.stop,t.target,t.costBps)!==null&&finite(t.netBeforeFunding)&&finite(t.notional)&&t.notional>0&&Number.isSafeInteger(t.entryAt)&&Number.isSafeInteger(t.exitAt));
 if(valid.length<2)throw Error('JOURNAL_TOO_SMALL');
 const cut=Math.floor(valid[Math.floor(valid.length*.65)].entryAt/D)*D+D;
 const eligible=valid.filter(t=>t.arm==='DELAY_0'&&!t.executionPolicy397&&t.entryAt===t.plannedEntryAt&&Number.isSafeInteger(t.observedAt)&&t.observedAt<t.entryAt&&slot>=t.entryAt+30*M);
 let requests=0,next=0,stopped=false,idx=0;const jobs=[],reports=[];
 const split=(a,ph)=>a.filter(t=>ph==='train'?t.exitAt<=cut&&t.entryAt<cut:t.entryAt>=cut);
 for(const direction of ['LONG','SHORT'])for(const phase of ['train','holdout']){
  const rows=eligible.filter(t=>t.direction===direction&&(phase==='train'?t.entryAt+30*M<=cut:Math.floor(t.observedAt/F)*F-16*F>=cut)),n=Math.min(24,rows.length);
  const pools=MEMORY_SYMBOLS.map(s=>rows.filter(t=>t.symbol===s)).filter(a=>a.length),counts=pools.map(()=>0);
  let picked=0;while(picked<n)for(let j=0;j<pools.length&&picked<n;j++)if(counts[j]<pools[j].length){counts[j]++;picked++;}
  for(let j=0;j<pools.length;j++)for(let i=0;i<counts[j];i++)jobs.push({t:pools[j][Math.floor(i*pools[j].length/counts[j])],phase});
 }
 async function candles(t,minutes,from,count){
  if(stopped||Date.now()>=deadline||requests>=MAX)throw Error('BUDGET_REFUSED');
  const due=Math.max(Date.now(),next);next=due+400;if(due>deadline)throw Error('BUDGET_REFUSED');if(due>Date.now())await new Promise(r=>setTimeout(r,due-Date.now()));requests++;
  const u=new URL('https://api-contract.weex.com/capi/v3/market/historyKlines'),step=minutes*M,end=from+count*step;
  for(const [k,v] of Object.entries({symbol:t.symbol,interval:minutes+'m',startTime:from,endTime:end-step,limit:count,priceType:'LAST'}))u.searchParams.set(k,String(v));
  const j=await get(u),arr=j.data??j;if(!Array.isArray(arr))throw Error('SCHEMA');
  const map=new Map();for(const r of arr){if(!Array.isArray(r)||r.length<5)continue;const [stamp,o,h,l,c]=r.map(Number);if(Number.isSafeInteger(stamp)&&stamp%step===0&&stamp>=from&&stamp<end)map.set(stamp,map.has(stamp)?null:{t:stamp,o,h,l,c});}
  return Array.from({length:count},(_,i)=>map.get(from+i*step)).filter(Boolean);
 }
 async function run({t,phase}){
  let r;
  try{
   const bars=await candles(t,1,t.entryAt,30),q={d:side(t),first:t.entryAt,stop:t.stop,target:t.target,cost:t.costBps};
   const a=replayProfitExit(q,bars,'ORIGINAL');
   if(!a)throw Error('MISSING_PATH');
   if(!close(a.entry,t.entryPrice)||!close(a.exit,t.exitPrice)||a.exitAt!==t.exitAt||a.reason!==t.reason||!close(t.notional*a.netBps/10000,t.netBeforeFunding))throw Error('BASELINE_MISMATCH');
   const end=Math.floor(t.observedAt/F)*F-F;
   const box=closeBox405(await candles(t,5,end-15*F,15),t.observedAt);
   if(box===null)throw Error('MISSING_PBD');
   const out=filters(t),b=out.BASE_30,bounded=box>=.35&&box<=1.5;
   Object.assign(out,{PBD_MIN:box>=.35?b:skip,PBD_BOUNDED:bounded?b:skip,RR13_PBD:bounded?out.RR13:skip,RR15_PBD:bounded?out.RR15:skip});
   for(const [k,v] of Object.entries(exitVariants405(q,{entry:t.entryPrice},bars))){
    if(!v||!finite(v.netBps))throw Error('UNRESOLVED_VARIANT');
    out[k]={net:t.notional*v.netBps/10000,stress:t.notional*v.stressBps/10000,admitted:true,partialTaken:v.partialTaken===true};
   }
   r={state:'MEASURED',out};
  }catch(e){if(/HTTP_(429|403|451)/.test(e.message))stopped=true;r={state:String(e.message).slice(0,60)};}
  reports.push({symbol:t.symbol,direction:t.direction,phase,...r});
 }
 await Promise.all(Array.from({length:3},async()=>{while(idx<jobs.length)await run(jobs[idx++]);}));
 const reasons={},groups={},ledgerChase={},byInstrumentDirection={};
 for(const r of reports)reasons[r.state]=(reasons[r.state]??0)+1;
 const group=rows=>{const train=rows.filter(t=>t.phase==='train'),holdout=rows.filter(t=>t.phase==='holdout');return {train:totals(train,ids),holdout:totals(holdout,ids),trainExpected:train.length,holdoutExpected:holdout.length,trainMeasured:train.filter(t=>t.state==='MEASURED').length,holdoutMeasured:holdout.filter(t=>t.state==='MEASURED').length};};
 for(const d of ['LONG','SHORT']){
  groups[d]=group(reports.filter(t=>t.direction===d));const rows=valid.filter(t=>t.direction===d);
  ledgerChase[d]=Object.fromEntries(['train','holdout'].map(ph=>[ph,totals(split(rows,ph).map(t=>({state:'MEASURED',out:filters(t)})),Object.keys(thresholds))]));
  for(const symbol of MEMORY_SYMBOLS)byInstrumentDirection[symbol+'/'+d]={...group(reports.filter(t=>t.symbol===symbol&&t.direction===d)),ledgerTrades:rows.filter(t=>t.symbol===symbol).length,eligible:eligible.filter(t=>t.symbol===symbol&&t.direction===d).length};
 }
 const ledgerAll=totals(valid.map(t=>({state:'MEASURED',out:filters(t)})),Object.keys(thresholds));
 const result={state:'HISTORICAL_ONLY',policy:'economics-replay-405-v1',slot,cut,journal:full.length,eligible:eligible.length,sampled:jobs.length,requests,reasons,groups,byInstrumentDirection,ledgerChase,ledgerAll,fundingVerified:false,actualFillsVerified:false,ordersSent:0,automaticPromotion:false};
 await writeFile(process.argv[2],JSON.stringify(result));console.log('WEEX_ECONOMICS_405 '+JSON.stringify({slot,cut,journal:full.length,valid:valid.length,eligible:eligible.length,sampled:jobs.length,requests,reasons,ledgerAll,groups}));
}
main().catch(e=>{console.log('WEEX_ECONOMICS_405 '+JSON.stringify({state:'UNAVAILABLE',reason:String(e.message).slice(0,100)}));process.exitCode=1;});
