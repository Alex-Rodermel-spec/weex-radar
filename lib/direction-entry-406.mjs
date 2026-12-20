// #406 extends canonical timing to include counterfactual rejected direction
// mismatches. No execution, scheduler, wallet, network or promotion path.
import {MEMORY_SYMBOLS,memoryGroup} from '../memory-universe.mjs';
import {economics403} from './canonical-audit-403.mjs';
import {evaluateExitPath} from './scenario-timing-exit.mjs';
const M=60000,W=30*M,SPAN=7*1440*M,CAP=96;
export const DIR406='direction-entry-406-v1';
export const ARMS406=[
 'CONTROL','SIGNAL_0_RR1','NATIVE_0_RR1','SIGNAL_EARLY_RR1','SIGNAL_5_RR1','SIGNAL_10_RR1','SIGNAL_15_RR1','SIGNAL_RETEST_RR1','SIGNAL_BETTER_RETEST_RR1','NATIVE_10_RR1',
 'SIGNAL_0_RR13','SIGNAL_10_RR13','SIGNAL_15_RR13','SIGNAL_BETTER_RETEST_RR13','SIGNAL_10_RR13_PROTECT','SIGNAL_BETTER_RETEST_RR13_PROTECT'
];
export const COLUMNS406=['expected','measured','skipped','missing','netBps','stressBps','wins','pairedControlBps','pairedControlStressBps','pairedCount'];
const finite=Number.isFinite,positive=x=>finite(x)&&x>0,skip={skipped:true},blank=()=>Array(COLUMNS406.length).fill(0);
const phase=(s,t)=>t<s.since+SPAN?'TRAIN':t<s.since+2*SPAN?'HOLDOUT':'FORWARD';
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(positive)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
const pth=(map,from,to)=>{const n=(to-from)/M;if(!Number.isSafeInteger(n)||n<0||n>40)return null;const a=Array.from({length:n},(_,i)=>map.get(from+i*M));return a.every((b,i)=>valid(b,from+i*M))?a:null;};
const gate=(v,rr)=>!v||v.skipped?v:v.netRR>=rr?v:skip;
const eligible=(q,v,rr=1)=>q?gate(economics403(q,v),rr):null;
const seedOf=a=>a?.seed??null;
export function begin406(prior,slot){
 return prior?.policy===DIR406?prior:{policy:DIR406,since:slot,slot:slot-M,pending:{},cells:{},mismatch:{},source:{},refusals:{},seen:0,capacity:0,boundary:0,errors:0};
}
export function plans406(p,row,audit,slot,now,explain,priceOnly=false){
 if(audit?.seed)return {kind:'ALIGNED',signal:audit.seed,native:audit.seed};
 if(audit?.reason!=='PLAN_DIRECTION_MISMATCH'||p.scenarioLinked||p.commonState!=='CANDIDATE_WATCH'||!['LONG','SHORT'].includes(audit.detail)||audit.detail===p.direction)return null;
 // Same immutable snapshot, independently construct levels in each direction.
 // Native candidate is a counterfactual, NOT a vote or a relabeled signal.
 const native=seedOf(explain({...p,direction:audit.detail},row,slot,now,{priceOnly}));
 if(!native)return null;
 const forced=explain(p,row,slot,now,{forceSignalDirection:true,priceOnly});
 return {kind:'MISMATCH',native,signal:seedOf(forced),signalRefusal:forced.reason??null};
}
export function freeze406(s,p,row,decision,audit,slot,now,explain){
 if(!MEMORY_SYMBOLS.includes(p.symbol)||!['LONG','SHORT'].includes(p.direction))return;
 s.seen++;
 const ph=phase(s,p.entryAt),key=ph+'/'+p.symbol+'/'+p.direction+'/'+(audit.reason??'ALIGNED');
 s.refusals[key]=(s.refusals[key]??0)+1;
 const plans=plans406(p,row,audit,slot,now,explain);
 if(!plans)return;
 if(ph!==phase(s,p.entryAt+W)||ph!==phase(s,Math.floor(now/M)*M+M)){s.boundary++;return;}
 if(Object.keys(s.pending).length>=CAP){s.capacity++;return;}
 const same=decision?.id===p.id;
 // Source evidence is provenance or direct receipt, never independent votes.
 const sources=['RADAR','FORECAST','FOLLOWER','EARLY'].map(src=>({src,direct:same&&decision.directReceiptSources?.includes(src),declared:p.sources?.includes(src)||(src==='EARLY'&&p.sources?.includes('EARLY_WEDGE'))})).filter(x=>x.direct||x.declared).map(x=>x.src+(x.direct?':DIRECT':':PROVENANCE'));
 s.pending[p.id]={phase:ph,symbol:p.symbol,side:p.direction,first:p.entryAt,...plans,sources};
}
function protect(q,v,bars){
 if(!v||v.skipped)return v;
 const delay=(v.entryAt-q.first)/M;
 const x=evaluateExitPath(q,bars,delay,'PROTECT_1R',{horizon:30,costBps:q.cost});
 return x?.status==='MEASURED'?{...x,stressBps:x.netBps-10,netRR:v.netRR}:null;
}
export function compare406(m,map,{compare,early}){
 const run=(q,better=false)=>{
  if(!q)return null;
  const bars=pth(map,q.first,q.first+W),pre=pth(map,q.checkFrom,q.first);
  return {bars,raw:compare(q,pre,bars,{betterRetest:better})};
 };
 const sig=run(m.signal),nat=m.native===m.signal?sig:run(m.native),better=run(m.signal,true);
 const get=(q,res,id,rr=1)=>eligible(q,res?.raw?.[id],rr);
 const q=m.signal,b0=get(q,sig,'DELAY_0'),b10=get(q,sig,'DELAY_10',1.3),bRet=get(q,better,'RETEST_5',1.3);
 const e=q?early(q):null;
 // Earliest arm uses the first observable future minute and its own H30.
 const earlyV=e?get(e,run(e),'DELAY_0'):null;
 return {CONTROL:m.kind==='MISMATCH'?skip:b0,SIGNAL_0_RR1:b0,NATIVE_0_RR1:get(m.native,nat,'DELAY_0'),SIGNAL_EARLY_RR1:earlyV,
  SIGNAL_5_RR1:get(q,sig,'DELAY_5'),SIGNAL_10_RR1:get(q,sig,'DELAY_10'),SIGNAL_15_RR1:get(q,sig,'DELAY_15'),SIGNAL_RETEST_RR1:get(q,sig,'RETEST_5'),SIGNAL_BETTER_RETEST_RR1:get(q,better,'RETEST_5'),NATIVE_10_RR1:get(m.native,nat,'DELAY_10'),
  SIGNAL_0_RR13:get(q,sig,'DELAY_0',1.3),SIGNAL_10_RR13:b10,SIGNAL_15_RR13:get(q,sig,'DELAY_15',1.3),SIGNAL_BETTER_RETEST_RR13:bRet,
  SIGNAL_10_RR13_PROTECT:protect(q,b10,sig?.bars),SIGNAL_BETTER_RETEST_RR13_PROTECT:protect(q,bRet,better?.bars)};
}
function mark(cell,id,v,b){
 const z=cell[id]??=blank();z[0]++;
 if(!v){z[3]++;return;}if(v.skipped)z[2]++;else{z[1]++;z[4]+=v.netBps;z[5]+=v.stressBps;z[6]+=Number(v.netBps>0);}
 if(b){z[9]++;if(!b.skipped){z[7]+=b.netBps;z[8]+=b.stressBps;}}
}
export function advance406(s,rows,slot,helpers){
 const maps=new Map();s.slot=slot;
 for(const [id,m] of Object.entries(s.pending)){
  if(slot<m.first+W)continue;
  if(!maps.has(m.symbol)){const by=new Map();for(const b of rows.get(m.symbol)?.closedBars??[])by.set(b.t,by.has(b.t)?null:b);maps.set(m.symbol,by);}
  const map=maps.get(m.symbol),base=m.native??m.signal;
  if(slot<m.first+W+3*M&&(!pth(map,base.first,base.first+W)||!pth(map,base.checkFrom,base.first)))continue;
  delete s.pending[id];
  const values=compare406(m,map,helpers),control=values.CONTROL,k=m.phase+'/'+m.symbol+'/'+m.side;
  const cell=s.cells[k]??={},strata=m.kind==='MISMATCH'?(s.mismatch[m.phase+'/'+memoryGroup(m.symbol)+'/'+m.side]??={}):null;
  for(const arm of ARMS406){mark(cell,arm,values[arm],control);if(strata)mark(strata,arm,values[arm],control);}
  for(const src of m.sources){const z=s.source[m.phase+'/'+memoryGroup(m.symbol)+'/'+m.side+'/'+src]??={};for(const arm of ['CONTROL','SIGNAL_0_RR1','NATIVE_0_RR1'])mark(z,arm,values[arm],control);}
 }
}
export function view406(s){
 if(s?.policy!==DIR406)return null;
 return {policy:DIR406,since:s.since,slot:s.slot,phase:phase(s,s.slot),configuredInstrumentDirections:60,arms:ARMS406,columns:COLUMNS406,cells:s.cells,mismatch:s.mismatch,source:s.source,refusals:s.refusals,seen:s.seen,pending:Object.keys(s.pending).length,capacity:s.capacity,boundary:s.boundary,errors:s.errors,ordersSent:0,automaticPromotion:false,fundingVerified:false,
 notes:'Canonical plan alignment retains original control; rejected COMMON direction mismatch control skips. Native and forced signal plans separately derived from same closed snapshot; missing plan unknown. Original H30 calendar except earliest observable arm starts <=1m earlier. Delays 0/5/10/15, retest uses 5m window; better retest permits <=20bps better fill only after reclaim and no pre-entry stop/target. Net RR1/1.3, same costs +10bps stress, original stop and target, next-bar 1R protection. Source provenance not independent votes; no new fills, funding, portfolio or profitability certification.'};
}
export function train406(s,slot){
 if(s?.policy!==DIR406||s.slot!==slot||phase(s,slot)!=='TRAIN')return null;
 const totals={};
 for(const [key,cell] of Object.entries(s.cells))if(key.startsWith('TRAIN/')){
  const side=key.split('/')[2];for(const k of ARMS406){const v=cell[k];if(!v)continue;const z=totals[side+'/'+k]??=blank();v.forEach((x,i)=>z[i]+=x);}
 }
 const rows=Object.entries(totals).filter(([,v])=>v[0]>=10).map(([k,v])=>[k,...v.map(x=>Math.round(x*100)/100)]);
 return rows.length?{scope:'DIRECTION_ENTRY_406_TRAIN_H30',columns:['key',...COLUMNS406],rows}:null;
}
