// Price-only historical SMART proxy. No reconstructed RADAR/FOLLOWER/news,
// no historical depth or spread invented. Fixed chronological partitions.
import fs from 'node:fs/promises';
import {aggregateClosed,higherContext,mtfFilter} from '../lib/memory-mtf.mjs';
import {stepDynamicLifecycle} from '../lib/dynamic-entry-plan.mjs';
import {compareCanonicalTiming,researchRiskPlan} from '../lib/canonical-timing.mjs';
import {createUnifiedPaper,stepUnifiedPaper} from '../lib/mega-unified-paper.mjs';
import {memoryGroup} from '../memory-universe.mjs';
import {sessionForMarket} from '../lib/mega-market-entry.mjs';
const M=60000,DAY=1440*M,START=Date.parse('2026-10-15T00:00:00Z'),END=START+60*DAY,TRAIN_END=START+30*DAY,HOLDOUT_END=START+45*DAY;
const COSTS=[26,36,46],ARMS=['DELAY_0','DELAY_5','DELAY_10','DELAY_15','RETEST_5'];
const phase=t=>t<TRAIN_END?'TRAIN':t<HOLDOUT_END?'HOLDOUT':'FINAL';
const [dir='history',out='weex344-replay.json']=process.argv.slice(2);
const names=(await fs.readdir(dir)).filter(n=>n.startsWith('WEEX-339-60d-')).sort();
if(names.length!==6)throw Error('EXPECTED_SIX_SOURCE_SHARDS');
const manifests=await Promise.all(names.map(async n=>JSON.parse(await fs.readFile(dir+'/'+n+'/manifest.json','utf8'))));
const symbols=Object.keys(manifests[0].symbols).sort();
let totalBars=0,totalMissing=0,fundingRecords=0;
for(let i=0;i<6;i++){
 const x=manifests[i];if(x.fromMs!==START+i*10*DAY||x.toMs!==START+(i+1)*10*DAY||x.interval!=='1m'||JSON.stringify(Object.keys(x.symbols).sort())!==JSON.stringify(symbols)||symbols.length!==12)throw Error('INVALID_SOURCE_MANIFEST');
 for(const z of Object.values(x.symbols)){totalBars+=z.bars;totalMissing+=z.missingMinutes;fundingRecords+=z.fundingRecords;}
}
if(totalBars+totalMissing!==60*1440*12)throw Error('SOURCE_COVERAGE_MISMATCH');
const cohorts={},coverage={},seeds=[],allRows=new Map();
const stat=()=>({expected:0,missing:0,skipped:0,n:0,wins:0,net:0,stress:0,base:0,paired:0,days:[],worst:null});
const inc=(x,k)=>x[k]=(x[k]??0)+1;
const positive=x=>Number.isFinite(x)&&x>0;
const candle=(b)=>b&&Number.isSafeInteger(b.t)&&b.t%M===0&&[b.o,b.h,b.l,b.c].every(positive)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.h,b.c)&&Number.isFinite(b.v)&&b.v>=0;
function add(key,arm,v,base,first){
 const g=cohorts[key]??={},s=g[arm]??=stat();s.expected++;
 if(!v){s.missing++;return;}
 if(v.skipped)s.skipped++;else{s.n++;s.wins+=Number(v.netBps>0);s.net+=v.netBps;s.stress+=v.stressBps;s.worst=s.worst===null?v.netBps:Math.min(s.worst,v.netBps);const d=Math.floor(first/DAY);if(!s.days.includes(d))s.days.push(d);}
 if(base){s.paired++;s.base+=base.skipped?0:base.netBps;}
}
for(const symbol of symbols){
 const m=new Map(),diag={raw:0,usable:0,missingBuyVolume:0,duplicate:0,observed:0,triggered:0,eligible:0,reasons:{}};
 for(let i=0;i<names.length;i++){
  const z=JSON.parse(await fs.readFile(dir+'/'+names[i]+'/'+symbol+'.json','utf8'));
  if(z.symbol!==symbol||z.from!==manifests[i].fromMs||z.to!==manifests[i].toMs||z.bars.length!==manifests[i].symbols[symbol].bars)throw Error('SYMBOL_FILE_MISMATCH '+symbol);
  for(const b of z.bars){diag.raw++;if(!candle(b)||b.t<z.from||b.t>=z.to)throw Error('INVALID_CANDLE '+symbol);if(m.has(b.t)){diag.duplicate++;m.set(b.t,null);continue;}
   // Raw taker-buy volume is required by the existing MTF code; do not
   // substitute zero or infer it from candle color.
   if(!Number.isFinite(b.takerBuyVolume)||b.takerBuyVolume<0||b.takerBuyVolume>b.v){diag.missingBuyVolume++;continue;}
   m.set(b.t,{t:b.t,o:b.o,h:b.h,l:b.l,c:b.c,v:b.v,b:b.takerBuyVolume});
  }
 }
 const bars=[...m.values()].filter(Boolean).sort((a,b)=>a.t-b.t);diag.usable=bars.length;allRows.set(symbol,m);
 const group=memoryGroup(symbol),recent=[],native=[];let higher=null,life=null;
 const path=(first,n)=>Array.from({length:n},(_,i)=>m.get(first+i*M));
 for(const b of bars){
  recent.push(b);if(recent.length>60)recent.shift();
  const slot=b.t+M,now=slot+2000;
  if(slot% (15*M)===0){const a=aggregateClosed(recent,1,15,slot,1);if(a){native.push(a[0]);if(native.length>64)native.shift();}higher=higherContext(native,slot);}
  if(recent.length<20||slot>=END)continue;
  const row={symbol,group,at:slot+1000,live:{time:slot},closedBars:recent,sessionPreference:sessionForMarket(group,slot)?'IN_MODEL_SESSION':'OUTSIDE_MODEL_SESSION'};
  row.mtf=mtfFilter(row,recent,higher);life=stepDynamicLifecycle(life,row,now);diag.observed++;
  const q=life?.scenario;
  if(!life?.available||q?.state!=='WAIT_ENTRY'||q.triggerObservedAt!==now||q.first<=now)continue;
  diag.triggered++;
  if(row.sessionPreference!=='IN_MODEL_SESSION'){inc(diag.reasons,'OUTSIDE_MODEL_SESSION');continue;}
  if(phase(q.first)!==phase(q.first+30*M)||q.first+30*M>END){inc(diag.reasons,'PARTITION_BOUNDARY');continue;}
  if(!Number.isSafeInteger(q.first)||q.first%M||!Number.isSafeInteger(q.checkFrom)||q.checkFrom%M||q.first-q.checkFrom<0||q.first-q.checkFrom>3*M||![1,-1].includes(q.d)||![q.entry,q.stop,q.take1,q.take2].every(positive)){inc(diag.reasons,'INVALID_PLAN');continue;}
  diag.eligible++;
  const base={id:symbol+'/'+q.d+'/'+q.first,symbol,key:group+'/'+q.direction,source:'SMART_LINKED',d:q.d,first:q.first,checkFrom:q.checkFrom,observedAt:now,level:q.entry,stop:q.stop,take1:q.take1,target:q.take2};
  const pre=path(q.checkFrom,(q.first-q.checkFrom)/M),forward=path(q.first,30);
  // Only after plan freeze: compute independent future outcomes.
  for(const cost of COSTS){
   const p={...base,cost,plan:researchRiskPlan(q.d,q.entry,q.stop,q.take2,cost)};
   const result=compareCanonicalTiming(p,pre,forward),zero=result?.DELAY_0;
   for(const arm of ARMS)add(phase(q.first)+'/'+base.key+'/'+cost,arm,result?.[arm],zero,q.first);
   if(cost===36&&phase(q.first)==='FINAL')seeds.push(p);
  }
 }
 coverage[symbol]=diag;console.log('SOURCE_SYMBOL '+JSON.stringify({symbol,...diag}));
}
const qualified=(s,min,arm)=>s&&s.n>=min&&s.days.length>=3&&s.expected>0&&(s.expected-s.missing)/s.expected>=.90&&s.n/Math.max(1,s.expected-s.missing)>=.2&&s.net>0&&s.stress>0&&(arm==='DELAY_0'||s.net>s.base);
const reviews=[],selected={};
for(const [key,g] of Object.entries(cohorts)){
 if(!key.startsWith('TRAIN/')||!key.endsWith('/36'))continue;
 const group=key.slice(6,-3),winner=Object.entries(g).filter(([a,s])=>qualified(s,100,a)).sort((a,b)=>b[1].stress/b[1].expected-a[1].stress/a[1].expected||a[0].localeCompare(b[0]))[0],arm=winner?.[0]??null;
 const h=arm?cohorts['HOLDOUT/'+group+'/36']?.[arm]:null,v=arm?cohorts['FINAL/'+group+'/36']?.[arm]:null;
 const holdout=!!arm&&qualified(h,60,arm),final=holdout&&qualified(v,60,arm);
 if(holdout)selected[group+'/SMART_LINKED']=arm;
 reviews.push({group,arm,holdout,final,train:arm?g[arm]:null,holdoutMetrics:h,finalMetrics:v});
}
let portfolio=null;
// Train choice + holdout acceptance are the only selectors. The final
// period is replayed with frozen arms, regardless of final outcome.
if(Object.keys(selected).length){
 const bySlot=new Map();for(const p of seeds){const t=Math.floor(p.observedAt/M)*M;if(t<HOLDOUT_END||t>=END)continue;const a=bySlot.get(t)??[];a.push(p);bySlot.set(t,a);}
 let s=createUnifiedPaper(HOLDOUT_END,selected);
 for(let slot=HOLDOUT_END;slot<END;slot+=M){
  const activeSymbols=new Set([...s.pending,...s.positions,...(bySlot.get(slot)??[])].map(p=>p.symbol));
  const rows=[...activeSymbols].map(symbol=>{const m=allRows.get(symbol);return {symbol,closedBars:Array.from({length:200},(_,i)=>m.get(slot-(200-i)*M)).filter(Boolean)};});
  s=stepUnifiedPaper(s,bySlot.get(slot)??[],rows,slot,slot+2000);
  if(s.state==='INCOMPLETE')break;
 }
 portfolio={state:s.state,initial:s.initial,balanceBeforeFunding:s.balance,equityBeforeFunding:s.equity,maxDrawdown:s.maxDrawdown,trades:s.history.length,open:s.positions.length,pending:s.pending.length,halt:s.halt??null,reasons:s.reasons,ordersSent:s.ordersSent,history:s.history,policyArms:selected,actualFundingVerified:false};
}
const report={scope:'HISTORICAL_PRICE_ONLY_SMART_PROXY',notTrade:true,automaticPromotion:false,sourceRun:49220852156,periods:{train:[START,TRAIN_END],holdout:[TRAIN_END,HOLDOUT_END],final:[HOLDOUT_END,END]},source:{symbols,totalBars,totalMissing,fundingRecords,orderbookIncluded:false,actualFillsIncluded:false,realReceiptsIncluded:false,newsIncluded:false,fundingCoverageVerified:false},costAssumptionsBps:COSTS,notes:'Actual historical closed candles and taker-buy volume, not full system. Synthetic 2s observation clock, no live forming-bar data, no actual spread or funding; fixed 26/36/46bps cost scenarios, +10bps stress. Historical SMART lifecycle reconstructed causally, common receipts unavailable. Results before funding; no profitable-strategy claim.',coverage,cohorts,reviews,portfolio};
await fs.writeFile(out,JSON.stringify(report,null,2));
const summary={scope:report.scope,source:report.source,eligible:Object.values(coverage).reduce((a,b)=>a+b.eligible,0),reviews:reviews.map(x=>({group:x.group,arm:x.arm,holdout:x.holdout,final:x.final,trainN:x.train?.n,trainMeanNet:x.train?.n?x.train.net/x.train.n:null,holdoutN:x.holdoutMetrics?.n,holdoutMeanNet:x.holdoutMetrics?.n?x.holdoutMetrics.net/x.holdoutMetrics.n:null,finalN:x.finalMetrics?.n,finalMeanNet:x.finalMetrics?.n?x.finalMetrics.net/x.finalMetrics.n:null})),portfolio:portfolio?{...portfolio,history:undefined}:null};
console.log('HISTORICAL_344_SUMMARY '+JSON.stringify(summary));
