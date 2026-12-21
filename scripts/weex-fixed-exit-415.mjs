// #415 bounded one-shot historical audit; read-only public WEEX prices.
// Compare the exact same recorded fills through the existing #395 exit engine.
// A shared aligned-page cache avoids paying for overlapping candle windows.
import {writeFile} from 'node:fs/promises';
import {replayFixedExit415,EXIT_ARMS395} from '../lib/closed-exit-replay-375.mjs';
import {MEMORY_SYMBOLS} from '../memory-universe.mjs';
import assert from 'node:assert/strict';
const M=60000,DAY=1440*M,PAGE=100*M,WINDOW=240,MAX=320,CAP=320;
const flags={notTrade:true,ordersSent:0,automaticPromotion:false,changesPortfolio:false,fundingVerified:false,actualFillsVerified:false,independentValidation:false};
const symbols=MEMORY_SYMBOLS,dirs=['LONG','SHORT'],phases=['train','holdout'];
const pagesFor=t=>{const out=[];for(let p=Math.floor(t.entryAt/PAGE)*PAGE;p<t.entryAt+WINDOW*M;p+=PAGE)out.push(t.symbol+'/'+p);return out;};
function plan(rows,cut){
 // Round-robin across direction, chronological split, and instrument;
 // deterministic selection from timestamps, never from P&L or exit reason.
 const pools=[];
 for(const symbol of symbols)for(const d of dirs)for(const phase of phases){
  const pool=rows.filter(t=>t.symbol===symbol&&t.direction===d&&(phase==='train'?t.entryAt+WINDOW*M<=cut:t.entryAt>=cut));
  if(pool.length)pools.push({phase,rows:pool});
 }
 const pages=new Set(),jobs=[],rejected=[];
 for(let i=0;pools.some(p=>i<p.rows.length);i++){
  for(const p of pools){
   const t=p.rows[i];if(!t)continue;
   const keys=pagesFor(t),extra=keys.filter(k=>!pages.has(k));
   if(jobs.length>=CAP||pages.size+extra.length>MAX){rejected.push({symbol:t.symbol,direction:t.direction,phase:p.phase});continue;}
   keys.forEach(k=>pages.add(k));jobs.push({t,phase:p.phase});
  }
 }
 return {pages:[...pages],jobs,rejected};
}
function summarize(rows){
 const arms=Object.fromEntries(EXIT_ARMS395.map(k=>[k,{opportunities:0,admitted:0,net:0,stress:0,baseline:0,baselineStress:0,censored:0,censoredMark:0,unavailable:0,wins:0}]));
 for(const r of rows.filter(r=>r.state==='MEASURED'))for(const [k,v] of Object.entries(r.arms)){
  const a=arms[k];a.opportunities+=v.closed;a.admitted+=v.closed;a.net+=v.netBeforeFundingUSD;a.stress+=v.stressBeforeFundingUSD;
  a.baseline+=v.pairedBaselineUSD;a.baselineStress+=v.closed?r.baselineStress:0;a.censored+=v.censored;a.censoredMark+=v.censoredMarkBeforeFundingUSD;a.unavailable+=v.unavailable;a.wins+=v.wins;
 }
 return arms;
}
function cell(rows){
 const train=rows.filter(r=>r.phase==='train'),holdout=rows.filter(r=>r.phase==='holdout');
 return {train:summarize(train),holdout:summarize(holdout),trainExpected:train.length,holdoutExpected:holdout.length,trainMeasured:train.filter(r=>r.state==='MEASURED').length,holdoutMeasured:holdout.filter(r=>r.state==='MEASURED').length};
}
function selfTest(){
 const entryAt=1797508800000,t={id:'synthetic',symbol:symbols[0],direction:'LONG',arm:'DELAY_0',entryAt,plannedEntryAt:entryAt,entryPrice:100,stop:98,target:104,exitAt:entryAt+30*M,exitPrice:100,reason:'TIME',notional:100,costBps:26,netBeforeFunding:-.26};
 const bars=Array.from({length:WINDOW},(_,i)=>({t:entryAt+i*M,o:100,h:100,l:100,c:100}));
 bars[45]={...bars[45],h:104,c:104};const r=replayFixedExit415(t,bars);assert.equal(r.state,'MEASURED');assert.equal(r.arms.H60.closed,1);assert.ok(r.arms.H60.netBeforeFundingUSD>0);assert.ok(Math.abs(r.arms.BASE_30.netBeforeFundingUSD+.26)<1e-10);
 bars[45]={...bars[45],h:100,c:100};const c=replayFixedExit415(t,bars);assert.equal(c.arms.TP_SL_ONLY.censored,1);assert.equal(c.arms.TP_SL_ONLY.closed,0);assert.equal(summarize([{...c}]).TP_SL_ONLY.opportunities,0);
 assert.equal(replayFixedExit415(t,bars.slice(1)).state,'MISSING_PATH');assert.equal(replayFixedExit415({...t,netBeforeFunding:1},bars).state,'BASELINE_MISMATCH');
 const p=plan([t,{...t,id:'b',entryAt:t.entryAt+M}],t.entryAt+DAY);assert.equal(p.jobs.length,2);assert.ok(p.pages.length<pagesFor(t).length*2);assert.ok(p.pages.length<=MAX);
 console.log('WEEX_415_SELF_TEST_OK');
}
async function get(url,ms=6500){const r=await fetch(url,{signal:AbortSignal.timeout(ms),redirect:'error'});if(!r.ok)throw Error('HTTP_'+r.status);const s=await r.text();if(s.length>15000000)throw Error('SIZE');return JSON.parse(s);}
async function main(output){
 selfTest();
 const x=await get('https://weex-radar.vercel.app/api/signals?mode=evolution-status',10000),p=x.unifiedPilot,slot=x.slot;
 if(x.state!=='FRESH'||x.ordersSent!==0||p?.ordersSent!==0||!Number.isSafeInteger(slot)||!Array.isArray(p?.history))throw Error('JOURNAL_UNAVAILABLE');
 const full=p.history.filter(t=>symbols.includes(t.symbol)&&dirs.includes(t.direction)).sort((a,b)=>a.entryAt-b.entryAt||String(a.id).localeCompare(String(b.id)));
 if(full.length<2)throw Error('JOURNAL_TOO_SMALL');
 const cut=Math.floor(full[Math.floor(full.length*.65)].entryAt/DAY)*DAY+DAY;
 const eligible=full.filter(t=>!t.executionPolicy397&&Number.isSafeInteger(t.entryAt)&&t.entryAt%M===0&&slot>=t.entryAt+WINDOW*M&&Number.isSafeInteger(t.plannedEntryAt??(t.arm==='DELAY_0'?t.entryAt:null)));
 const {pages,jobs,rejected}=plan(eligible,cut),map=new Map(),failures={};let requests=0,i=0,next=Date.now(),stopped=false;const deadline=Date.now()+190000;
 const inc=(o,k)=>o[k]=(o[k]??0)+1;
 async function fetchPage(key){
  const [symbol,stamp]=key.split('/'),from=Number(stamp);
  try{
   if(stopped||Date.now()>=deadline||requests>=MAX)throw Error('BUDGET_REFUSED');
   const due=Math.max(Date.now(),next);next=due+400;if(due>deadline)throw Error('BUDGET_REFUSED');
   if(due>Date.now())await new Promise(r=>setTimeout(r,due-Date.now()));
   if(stopped)throw Error('BUDGET_REFUSED');requests++;
   const u=new URL('https://api-contract.weex.com/capi/v3/market/historyKlines');
   // The final aligned page may extend past the available slot. Never request
   // future bars; each replay still requires all 240 matured minutes.
   const end=Math.min(from+PAGE,slot);
   for(const [k,v] of Object.entries({symbol,interval:'1m',startTime:from,endTime:end-M,limit:100,priceType:'LAST'}))u.searchParams.set(k,String(v));
   const j=await get(u),arr=j.data??j;if(!Array.isArray(arr))throw Error('SCHEMA');
   const m=new Map();for(const v of arr){if(!Array.isArray(v)||v.length<5)continue;const [stamp,o,h,l,c]=v.map(Number);if(Number.isSafeInteger(stamp)&&stamp%M===0&&stamp>=from&&stamp<end)m.set(stamp,m.has(stamp)?null:{t:stamp,o,h,l,c});}
   map.set(key,m);
  }catch(e){if(/HTTP_(429|403|451)/.test(e.message))stopped=true;inc(failures,String(e.message).slice(0,60));}
 }
 await Promise.all(Array.from({length:3},async()=>{while(i<pages.length)await fetchPage(pages[i++]);}));
 const reports=jobs.map(({t,phase})=>{const bars=Array.from({length:WINDOW},(_,i)=>{const s=t.entryAt+i*M;return map.get(t.symbol+'/'+Math.floor(s/PAGE)*PAGE)?.get(s);});return {symbol:t.symbol,direction:t.direction,phase,...replayFixedExit415(t,bars)};});
 const reasons={};for(const r of reports)inc(reasons,r.state);
 const groups=Object.fromEntries(dirs.map(d=>[d,cell(reports.filter(r=>r.direction===d))])),byInstrumentDirection={};
 for(const symbol of symbols)for(const direction of dirs){const key=symbol+'/'+direction;byInstrumentDirection[key]={ledgerTrades:full.filter(t=>t.symbol===symbol&&t.direction===direction).length,eligible:eligible.filter(t=>t.symbol===symbol&&t.direction===direction).length,...cell(reports.filter(r=>r.symbol===symbol&&r.direction===direction))};}
 const result={state:'HISTORICAL_ONLY',policy:'fixed-exit-replay-415-v1',slot,cut,journal:full.length,eligible:eligible.length,sampled:jobs.length,budgetExcluded:rejected.length,embargoExcluded:eligible.length-jobs.length-rejected.length,plannedPages:pages.length,requests,failures,reasons,groups,byInstrumentDirection,...flags,receiptVerified:false};
 await writeFile(output,JSON.stringify(result));console.log('WEEX_FIXED_EXIT_415 '+JSON.stringify({...result,byInstrumentDirection:Object.fromEntries(Object.entries(byInstrumentDirection).map(([k,v])=>[k,[v.ledgerTrades,v.eligible,v.trainMeasured,v.holdoutMeasured]]))}));
}
if(process.argv[2]==='--self-test')selfTest();else if(process.argv[2])main(process.argv[2]).catch(e=>{console.error('WEEX_FIXED_EXIT_415_UNAVAILABLE '+String(e.message).slice(0,120));process.exitCode=1;});else throw Error('OUTPUT_REQUIRED');
