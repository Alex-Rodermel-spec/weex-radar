// Fixed #393 research bridge. It never writes the main paper ledger, never
// calls an exchange or requests a new cloud job. Train uses the existing
// #384 stream; validation consumes only future existing minute snapshots.
import {MINUTE as M,SPAN391 as SPAN,SPECS391,createStudy391,stepStudy391,qualified391} from './pullback-research-391.mjs';
export const POLICY393='weex-pullback-auto-393-v1';
export const GROUPS393=Object.freeze(['CRYPTO','METALS','FX','EQUITY'].flatMap(g=>['LONG','SHORT'].map(d=>g+'/'+d)));
export const ARMS393=Object.freeze(Object.keys(SPECS391));
const FLAGS=Object.freeze({notTrade:true,ordersSent:0,automaticPromotion:false,changesPortfolio:false,actualFillsVerified:false,fundingVerified:false,marketProfitProven:false});
const finite=Number.isFinite,int=Number.isSafeInteger,hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const groupNames=['CRYPTO','METALS','FX','EQUITY'];
const exact=(v,ks)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const emptyCoverage=()=>Object.fromEntries(groupNames.map(g=>[g,0]));
const emptySelection=()=>Object.fromEntries(GROUPS393.map(g=>[g,null]));
const validSlot=x=>int(x)&&x%M===0;
const safeCount=x=>int(x)&&x>=0;
const bytes=x=>Buffer.byteLength(JSON.stringify(x));
export const MAX_VALIDATION_BYTES393=100000;
export const MAX_TRAIN_CPU_MS393=120000;
function coverage(c,b,{expectedSymbols,groupOf}){
 const rows=new Map();
 for(const r of b.rows??[])rows.set(r.symbol,rows.has(r.symbol)?null:r);
 for(const sym of expectedSymbols){
  const g=groupOf(sym);const matches=(rows.get(sym)?.closedBars??[]).filter(x=>x.t===b.slot-M);
  const x=matches[0];
  if(!Object.hasOwn(c,g))throw Error('UNIVERSE_GROUP');
  if(matches.length!==1||![x.o,x.h,x.l,x.c].every(v=>finite(v)&&v>0)||x.h<Math.max(x.o,x.c,x.l)||x.l>Math.min(x.o,x.c,x.h))c[g]++;
 }
}
const dataComplete=s=>s.cycles===10080&&s.missingCycles===0&&s.inputMissing===0&&s.capacityRefused===0&&s.pending.length===0;
// TRAIN replay is retrospective and may include minutes before #391 existed.
// It cannot be relabeled as an independent prospective holdout.
export function createTrain393(first){return {study:createStudy391(first,'TRAIN'),coverageMissing:emptyCoverage(),cpuMs:0,aborted:null};}
export function collectTrain393(o,b,opt,{clock=()=>performance.now(),maxMs=MAX_TRAIN_CPU_MS393}={}){
 if(o.aborted)return o;
 const start=clock();
 try{
  if(!Array.isArray(opt.expectedSymbols)||opt.expectedSymbols.length!==30)throw Error('UNIVERSE');
  coverage(o.coverageMissing,b,opt);
  // Only training in the exact already-read source window. No requests.
  stepStudy391(o.study,b,opt);
 }catch{o.aborted='SOURCE_UNAVAILABLE';}
 o.cpuMs+=Math.max(0,clock()-start);
 if(o.cpuMs>maxMs)o.aborted='COMPUTE_BUDGET';
 return o;
}
const row=m=>[m.expected,m.measured,m.missing,m.paired,m.netBps,m.stressBps,m.pairedNet,m.pairedStress,m.gains,m.losses,new Set(m.days).size];
function isMetrics(v){
 return Array.isArray(v)&&v.length===11&&v.every(finite)&&[0,1,2,3,10].every(i=>safeCount(v[i]))&&v[1]+v[2]<=v[0]&&v[3]<=v[0]&&v[8]>=0&&v[9]>=0&&v[10]<=8;
}
function qualifies(v,min=100){
 return isMetrics(v)&&v[1]>=min&&v[10]>=3&&v[0]>0&&v[3]>=.95*v[0]&&v[2]<=.05*v[0]&&v[9]>0&&v[8]/v[9]>=1.25&&Math.min(v[4],v[5],v[6],v[7])>0;
}
export function finishTrain393(o,source){
 if(!hash(source?.sourceSha256)||source.first!==o.study.start||source.last!==source.first+SPAN-M||source.checked!==10080||source.complete!==true)return null;
 const s=o.study,complete=!o.aborted&&dataComplete(s)&&s.slot===source.last;
 return {policy:'pullback-train-393-v1',scope:'RETROSPECTIVE_TRAIN_ONLY',sourceSha256:source.sourceSha256,sourceStart:source.first,sourceEnd:source.last,
  complete,checked:s.cycles,coverageMissing:o.coverageMissing,reason:o.aborted??(complete?null:'INCOMPLETE_OBSERVATIONS'),
  groups:Object.fromEntries(GROUPS393.map(g=>[g,Object.fromEntries(ARMS393.map(a=>[a,row(s.groups[g][a])]))])),...FLAGS};
}
export function selectTrain393(t){
 if(t?.policy!=='pullback-train-393-v1'||t.scope!=='RETROSPECTIVE_TRAIN_ONLY'||t.ordersSent!==0||t.automaticPromotion!==false||!hash(t.sourceSha256)||!validSlot(t.sourceStart)||t.sourceEnd!==t.sourceStart+SPAN-M||!safeCount(t.checked)||t.checked>10080||
  typeof t.complete!=='boolean'||(t.complete&&t.checked!==10080)||!exact(t.coverageMissing,groupNames)||!Object.values(t.coverageMissing).every(safeCount)||!exact(t.groups,GROUPS393))return null;
 const out=emptySelection();
 for(const g of GROUPS393){
  const v=t.groups[g];if(!exact(v,ARMS393)||!Object.values(v).every(isMetrics))return null;
  if(!t.complete||t.coverageMissing[g.split('/')[0]]!==0)continue;
  const good=ARMS393.filter(a=>a!=='BREAKOUT_30'&&qualifies(v[a])).sort((a,b)=>v[b][7]/v[b][0]-v[a][7]/v[a][0]||a.localeCompare(b));
  out[g]=good[0]??null;
 }
 return out;
}
// Verify the actual Optuna nomination against the exact, bounded TRAIN
// aggregates, same source identity, and a deterministic independent selector.
export function verifyPullbackReport393(r,source,generatedAt){
 if(r?.policy!=='pullback-optuna-393-v1'||r.engine!=='OPTUNA_4.6.0_GRID'||r.ordersSent!==0||r.automaticPromotion!==false||r.holdoutExposed!==false||!int(generatedAt)||r.train?.sourceSha256!==source?.sourceSha256||
  r.train?.sourceStart!==source?.sourceStart||r.train?.sourceEnd!==source?.sourceEnd||generatedAt<source.sourceEnd)return null;
 const selection=selectTrain393(r.train);
 if(!selection||!exact(r.selection,GROUPS393)||GROUPS393.some(g=>r.selection[g]!==selection[g]))return null;
 const state=!r.train.complete?'TRAIN_INCOMPLETE':Object.values(selection).some(Boolean)?'TRAIN_NOMINATION_VERIFIED':'NO_TRAIN_WINNER';
 if(r.state!==state)return null;
 return {policy:POLICY393,state,selection,sourceSha256:r.train.sourceSha256,sourceStart:r.train.sourceStart,sourceEnd:r.train.sourceEnd,generatedAt,...FLAGS};
}
const safePlan=(p,slot)=>p?.policy===POLICY393&&['TRAIN_NOMINATION_VERIFIED','NO_TRAIN_WINNER','TRAIN_INCOMPLETE'].includes(p.state)&&p.ordersSent===0&&p.automaticPromotion===false&&hash(p.sourceSha256)&&validSlot(p.sourceStart)&&p.sourceEnd===p.sourceStart+SPAN-M&&int(p.generatedAt)&&p.generatedAt>=p.sourceEnd&&p.generatedAt<slot&&slot-p.generatedAt<=21*24*60*M&&exact(p.selection,GROUPS393)&&Object.values(p.selection).every(x=>x===null||(x!=='BREAKOUT_30'&&ARMS393.includes(x)))&&
 (p.state==='TRAIN_NOMINATION_VERIFIED'?Object.values(p.selection).some(Boolean):Object.values(p.selection).every(x=>x===null));
function phaseVerdict(v){
 const s=v.study,min=s.phase==='HOLDOUT'?60:20,complete=dataComplete(s)&&s.slot===s.start+SPAN-M;
 const passed=emptySelection(),groups={};
 for(const k of GROUPS393){
  const arm=s.selection[k],m=arm?s.groups[k][arm]:null;
  const ok=!!(complete&&arm&&v.coverageMissing[k.split('/')[0]]===0&&qualified391(m,min));
  if(ok)passed[k]=arm;
  groups[k]={arm,passed:ok,metrics:m?row(m):null};
 }
 return {phase:s.phase,start:s.start,end:s.start+SPAN,complete,coverageMissing:{...v.coverageMissing},checked:s.cycles,missingCycles:s.missingCycles,inputMissing:s.inputMissing,capacityRefused:s.capacityRefused,pending:s.pending.length,groups,passed};
}
// Once TRAIN is verified, freeze a NEW prospective window beginning at a
// future scheduler slot. No past minutes of the holdout may be selected.
// Rejected arms never touch the existing paper strategy. A full pass is
// research evidence, NOT portfolio/cost/funding validation or activation.
export function stepValidation393(prior,plan,b,opt,{maxPending=8}={}){
 if(!validSlot(b?.slot)||!Array.isArray(opt?.expectedSymbols)||opt.expectedSymbols.length!==30)return prior??null;
 if(prior?.policy===POLICY393&&(!['HOLDOUT','FORWARD'].includes(prior.state)))return prior;
 if(prior&&prior.policy!==POLICY393)return prior;
 let v=prior?structuredClone(prior):null;
 if(!v){
  if(!safePlan(plan,b.slot))return null;
  v={policy:POLICY393,plan:structuredClone(plan),state:plan.state,holdout:null,forward:null,study:null,coverageMissing:emptyCoverage()};
  if(plan.state!=='TRAIN_NOMINATION_VERIFIED')return v;
  v.state='HOLDOUT';v.study=createStudy391(b.slot,'HOLDOUT',plan.selection);
 }
 try{
  let s=v.study;
  if(!s||b.slot<=s.slot)return prior??null;
  if(b.slot>=s.start+SPAN){
   const verdict=phaseVerdict(v),kind=s.phase==='HOLDOUT'?'holdout':'forward';v[kind]=verdict;
   const any=Object.values(verdict.passed).some(Boolean);
   if(!any||!verdict.complete||b.slot!==s.start+SPAN){
    v.state=kind==='holdout'?'HOLDOUT_REJECTED':'FORWARD_REJECTED';v.study=null;return v;
   }
   if(kind==='forward'){v.state='INDEPENDENT_RESEARCH_PASS_PORTFOLIO_REQUIRED';v.study=null;return v;}
   v.state='FORWARD';v.study=createStudy391(b.slot,'FORWARD',verdict.passed);v.coverageMissing=emptyCoverage();s=v.study;
  }
  coverage(v.coverageMissing,b,opt);
  const timing=b.canonicalTiming;
  const filtered=Array.isArray(timing?.pending)?{...b,canonicalTiming:{...timing,pending:timing.pending.filter(p=>s.selection[p?.key])}}:b;
  stepStudy391(s,filtered,{...opt,maxPending,allowGap:true});
  if(bytes(v)>MAX_VALIDATION_BYTES393)return prior??null;
  return v;
 }catch{return prior??null;}
}
export function publicAuto393(v,slot,trainStatus=null){
 const base={policy:POLICY393,...FLAGS,portfolioVerified:false,activeTradingStrategyChanged:false,trainingIntegration:'EXISTING_OPTUNA_WORKER_SHARED_READS',validationIntegration:'PROSPECTIVE_SAME_MINUTE_OBSERVATION'};
 if(v?.policy!==POLICY393)return {...base,state:trainStatus??'WAITING_TRAIN',selection:null};
 const s=v.study;
 return {...base,state:v.state,sourceStart:v.plan?.sourceStart??null,sourceEnd:v.plan?.sourceEnd??null,selection:v.plan?.selection??null,
  phase:s?.phase??null,since:s?.start??null,slot:s?.slot??null,lagMinutes:s?Math.max(0,(slot-s.slot)/M):null,cycles:s?.cycles??null,missingCycles:s?.missingCycles??null,inputMissing:s?.inputMissing??null,coverageMissing:v.coverageMissing??null,capacityRefused:s?.capacityRefused??null,pending:s?.pending?.length??null,
  holdout:v.holdout??null,forward:v.forward??null,
  notes:'Failed or incomplete candidates stay rejected; base paper ledger unchanged. A research pass still requires matched portfolio, actual funding/cost/liquidation validation and explicit activation review.'};
}
// Optional state has lower priority than both the original trading archive and
// #392 observer. No additional storage object or cron is created.
export function packAuto393(core,validation,encode){
 if(!validation)return encode(core);
 try{return encode({...core,pullback393:validation});}
 catch{try{return encode({...core,pullback393:{policy:POLICY393,state:'STORAGE_PAUSED',plan:validation.plan??null}});}catch{return encode(core);}}
}
