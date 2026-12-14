// Prospective matched SMART SCENARIO entry comparison; research only.
import {evaluateExitPath} from './scenario-timing-exit.mjs';
import {marketContext} from './quality-lab.mjs';
import {consolidateMaster} from './master-quality.mjs';
import {createProfitCapture,recordProfitCapture,profitCaptureView,createExtensionStudy,recordExtensionStudy,extensionStudyView} from './scenario-profit-capture.mjs';
import {stepOpportunityStudy,opportunityStudyView} from './opportunity-cost-horizons.mjs';
import {createSessionStudy,recordSessionStudy,sessionStudyView} from './global-session-intelligence.mjs';
const M=60000,H=30,POLICY='scenario-entry-economics-v1',ARMS=['BASE','COST_RR','ATR_COST','RETEST_5'];
const pos=x=>Number.isFinite(x)&&x>0,valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
const mapOf=r=>{const m=new Map();for(const b of r?.closedBars??[])m.set(b.t,m.has(b.t)?null:b);return m;};
const path=(m,t,n)=>{if(!Number.isSafeInteger(n)||n<0||n>40)return null;const a=Array.from({length:n},(_,i)=>m.get(t+i*M));return a.every((b,i)=>valid(b,t+i*M))?a:null;};
const inc=(o,k)=>o[k]=(o[k]??0)+1;
const blank=()=>({expected:0,missing:0,measured:0,unknown:0,entered:0,skipped:0,wins:0,grossWins:0,sum:0,gross:0,stress:0,paired:0,lift:0});
function receiptState(r,p,inputs,slot,now){
 const xs=(inputs??[]).filter(i=>Number.isSafeInteger(i?.slot)&&i.slot<=slot&&slot-i.slot<=2*M&&Number.isFinite(i.observedAt)&&i.observedAt<=now&&now-i.observedAt<=2*M);
 if(!xs.length)return 'NO_FRESH_MASTER_INPUT';
 const same=xs.flatMap(i=>i.rows??[]).filter(x=>x.symbol===r.symbol);
 if(!same.length)return 'NO_SYMBOL_IN_MASTER_INPUT';
 const qs=xs.map(consolidateMaster);
 if(qs.some(q=>q.conflicts.includes(r.symbol)))return 'MASTER_DIRECTION_CONFLICT';
 const anchors=qs.flatMap(q=>q.anchors).filter(x=>x.symbol===r.symbol);
 if(!anchors.length)return 'SYMBOL_ROWS_INVALID_OR_EXPIRED';
 if(!anchors.some(x=>x.d===p.d))return 'OPPOSITE_DIRECTION';
 return anchors.some(x=>x.d===p.d&&x.first===p.first)?'EXACT_MATCH':'ENTRY_TIME_MISMATCH';
}
export function seedScenarioEconomics(r,inputs,slot,now){
 const l=r?.lifecycle,p=l?.scenario;
 if(l?.available!==true||l.observedAt!==r.at||!Number.isFinite(r.at)||r.at>now||now-r.at>M||p?.state!=='WAIT_ENTRY'||!Number.isSafeInteger(p.triggerObservedAt)||p.triggerObservedAt>now||now-p.triggerObservedAt>=M||!Number.isSafeInteger(p.first)||p.first%M||p.first<=now||!Number.isSafeInteger(p.checkFrom)||p.checkFrom%M||p.first-p.checkFrom<0||p.first-p.checkFrom>3*M||![1,-1].includes(p.d)||![p.entry,p.stop,p.take1,p.take2].every(pos)||p.d*(p.entry-p.stop)<=0||p.d*(p.take1-p.entry)<=0||p.d*(p.take2-p.take1)<=0)return null;
 const spread=r.book?.spreadBps,cost=Number.isFinite(spread)&&spread>=0?26+spread:null;
 const atr=cost!==null?marketContext(path(mapOf(r),p.checkFrom-20*M,20),p.d,cost):null;
 return {id:[r.symbol,p.d,p.first].join('/'),symbol:r.symbol,key:[r.group??'UNKNOWN',p.d===1?'LONG':'SHORT'].join('/'),d:p.d,first:p.first,checkFrom:p.checkFrom,observedAt:now,level:p.entry,stop:p.stop,take1:p.take1,target:p.take2,cost,atrRatio:atr?.ratio??null,regime:atr?.regime??null,receipt:receiptState(r,p,inputs,slot,now)};
}
const skip=()=>({skipped:true});
export function compareScenarioEconomics(p,pre,bars){
 if(!pre||!bars||bars.length!==H||!bars.every((b,i)=>valid(b,p.first+i*M))||pre.length!==(p.first-p.checkFrom)/M||!pre.every((b,i)=>valid(b,p.checkFrom+i*M)))return null;
 const d=p.d,stopHit=b=>d*((d===1?b.l:b.h)-p.stop)<=0,hit=(b,t)=>d*((d===1?b.h:b.l)-t)>=0,inside=e=>d*(e-p.level)>=0&&d*(e-p.stop)>0&&d*(p.take1-e)>0;
 const canceled=pre.some(b=>stopHit(b)||hit(b,p.take1)||d*(b.c-p.level)<0)||!inside(bars[0].o);
 if(canceled)return Object.fromEntries(ARMS.map(k=>[k,skip()]));
 if(p.cost===null)return Object.fromEntries(ARMS.map(k=>[k,null]));
 function run(delay){const v=evaluateExitPath(p,bars,delay);return v?.status==='MEASURED'?{entry:v.entry,exit:v.exit,exitAt:v.exitAt,reason:v.reason,grossBps:v.netBps+26,netBps:v.netBps+26-p.cost}:v?.status==='SKIPPED'?skip():null;}
 const base=run(0);
 if(!base||base.skipped)return null;
 const e=base.entry,reward=10000*d*(p.target/e-1),risk=10000*d*(1-p.stop/e);
 const rr=(reward-p.cost)/(risk+p.cost);
 let retest=skip();
 // Retouch and close back on breakout side, then next open; five-minute maximum.
 // Never take a second opportunity after stop/TP1 was already touched.
 for(let i=0;i<5;i++){
  const b=bars[i];if(stopHit(b)||hit(b,p.take1))break;
  const touches=d===1?b.l<=p.level:b.h>=p.level;
  if(touches&&d*(b.c-p.level)>=0){if(inside(bars[i+1].o))retest=run(i+1);break;}
 }
 return {BASE:base,COST_RR:rr>=1?base:skip(),ATR_COST:p.atrRatio===null?null:p.atrRatio>=1?base:skip(),RETEST_5:retest};
}
export function stepScenarioEconomics(prior,rows,inputs,slot,now){
 if(prior?.policy===POLICY&&prior.slot>=slot)return prior;
 const s=prior?.policy===POLICY?structuredClone(prior):{policy:POLICY,since:now,slot:slot-M,cycles:0,missingCycles:0,overflow:0,pending:[],cohorts:{},receiptCounts:{},recent:[]};
 s.profitCapture??=createProfitCapture(now);
 s.targetExtension??=createExtensionStudy(now);
 s.sessionStudy??=createSessionStudy(now);
 s.cycles++;s.missingCycles+=Math.max(0,(slot-s.slot)/M-1);s.slot=slot;
 const by=new Map(rows.map(r=>[r.symbol,r])),pending=[];
 for(const p of s.pending){
  if(slot<p.first+H*M){pending.push(p);continue;}
  const m=mapOf(by.get(p.symbol)),pre=path(m,p.checkFrom,(p.first-p.checkFrom)/M),bars=path(m,p.first,H);
  if((!pre||!bars)&&slot<p.first+(H+3)*M){pending.push(p);continue;}
  const result=compareScenarioEconomics(p,pre,bars),base=result?.BASE;
  if(p.profitCapture===true)recordProfitCapture(s.profitCapture,p,bars,result);
  if(p.targetExtension===true)try{recordExtensionStudy(s.targetExtension,p,bars,result);}catch{s.targetExtensionErrors=(s.targetExtensionErrors??0)+1;}
  if(p.sessionStudy===true){try{recordSessionStudy(s.sessionStudy,p,result);}catch{s.sessionStudyErrors=(s.sessionStudyErrors??0)+1;}}
  const group=s.cohorts[p.key]??={};
  for(const k of ARMS){
   const z=group[k]??=blank();z.expected++;
   if(!result){z.missing++;continue;}
   const v=result[k];if(!v){z.unknown++;continue;}
   z.measured++;if(v.skipped)z.skipped++;else{z.entered++;z.wins+=Number(v.netBps>0);z.grossWins+=Number(v.grossBps>0);z.sum+=v.netBps;z.gross+=v.grossBps;z.stress+=v.netBps-10;}
   if(base){z.paired++;z.lift+=(v.skipped?0:v.netBps)-(base.skipped?0:base.netBps);}
  }
  s.recent.push({...p,result});if(s.recent.length>16)s.recent.shift();
 }
 s.pending=pending;
 const newSeeds=[];
 for(const r of rows){const p=seedScenarioEconomics(r,inputs,slot,now);if(!p||s.pending.some(x=>x.id===p.id)||s.recent.some(x=>x.id===p.id))continue;if(s.pending.length>=96){s.overflow++;continue;}s.pending.push({...p,profitCapture:true,sessionStudy:true,targetExtension:true});newSeeds.push(p);inc(s.receiptCounts,p.receipt);}
 // Isolate optional research failures from the existing checkpoint.
 try{s.opportunityStudy=stepOpportunityStudy(s.opportunityStudy?structuredClone(s.opportunityStudy):null,newSeeds,rows,slot,now,compareScenarioEconomics);s.opportunityError=null;}catch{s.opportunityError='RESEARCH_ERROR';}
 return s;
}
export function scenarioEconomicsView(s){
 if(s?.policy!==POLICY)return null;
 return {policy:POLICY,since:s.since,slot:s.slot,cycles:s.cycles,missingCycles:s.missingCycles,pending:s.pending.length,overflow:s.overflow,receiptCounts:s.receiptCounts,sessionStudy:sessionStudyView(s.sessionStudy,s.pending.filter(p=>p.sessionStudy===true).length),sessionStudyErrors:s.sessionStudyErrors??0,opportunityStudy:opportunityStudyView(s.opportunityStudy),opportunityError:s.opportunityError??null,targetExtension:extensionStudyView(s.targetExtension),targetExtensionErrors:s.targetExtensionErrors??0,profitCapture:profitCaptureView(s.profitCapture,s.pending.filter(p=>p.profitCapture===true).length),cohorts:Object.entries(s.cohorts).map(([key,z])=>({key,arms:Object.entries(z).map(([arm,a])=>({arm,...a,meanNetBps:a.entered?a.sum/a.entered:null,meanGrossBps:a.entered?a.gross/a.entered:null,meanStressBps:a.entered?a.stress/a.entered:null,meanPerOpportunityBps:a.measured?a.sum/a.measured:null,meanPairedLiftBps:a.paired?a.lift/a.paired:null}))})),recent:s.recent,notTrade:true,automaticPromotion:false,ordersSent:0,notes:'New triggers only. Same original stop/TP2 and 30m calendar end, original pre-entry invalidation, 26bps plus observed full spread, extra 10bps stress. COST_RR requires net reward/risk >=1 at modeled open; this is a price-based hypothetical fill rule, not guaranteed execution. ATR_COST uses frozen 20-minute 5m ATR proxy/cost >=1. RETEST_5 waits up to five closed minutes for retouch and next open without prior stop or TP1. Missing inputs differ from missing symbol. No balance or alert changes.'};
}
