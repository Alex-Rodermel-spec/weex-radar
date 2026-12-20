// #405: extend existing canonical timing and partial exit engine. Shadow only.
// Frozen M5 close-box context, same entry, same original risk and H30.
import {MEMORY_SYMBOLS,memoryGroup} from '../memory-universe.mjs';
import {economics403} from './canonical-audit-403.mjs';
import {replayProfitExit,replayPartial1R395} from './scenario-profit-capture.mjs';
const M=60000,F=5*M,DAY=1440*M,W=30*M,SPAN=7*DAY;
export const ECON405='canonical-economics-405-v1';
export const ARMS405=['RR1_CONTROL','RR13','RR15','PBD_MIN','PBD_BOUNDED','RR13_PBD','RR15_PBD','RR13_DAY','PARTIAL_1R','PARTIAL_12R','BRACKET_CAP25R','PARTIAL_12_CAP25R'];
// Baseline sums include only opportunities known for that particular arm.
export const COLUMNS405=['expected','measured','skipped','missing','netBps','stressBps','wins','pairedBaseBps','pairedBaseStressBps','partialTaken'];
const finite=Number.isFinite,pos=x=>finite(x)&&x>0,skip={skipped:true},blank=()=>Array(COLUMNS405.length).fill(0);
const phase=(s,t)=>t<s.since+SPAN?'TRAIN':t<s.since+2*SPAN?'HOLDOUT':'FORWARD';
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
export function closeBox405(bars,slot){
 // 15 bars preceding latest completed M5 trigger: previous close plus
 // 14 true ranges; 8 prior closes only. No latest trigger, wicks or future.
 if(!Number.isSafeInteger(slot)||!Array.isArray(bars))return null;
 const end=Math.floor(slot/F)*F-F,by=new Map();
 for(const b of bars)by.set(b.t,by.has(b.t)?null:b);
 const a=Array.from({length:15},(_,i)=>by.get(end-(15-i)*F));
 if(!a.every((b,i)=>valid(b,end-(15-i)*F)))return null;
 const atr=a.slice(1).reduce((s,b,i)=>s+Math.max(b.h-b.l,Math.abs(b.h-a[i].c),Math.abs(b.l-a[i].c)),0)/14;
 const c=a.slice(-8).map(b=>b.c),width=Math.max(...c)-Math.min(...c);
 return pos(atr)?width/atr:null;
}
export function netRR405(d,entry,stop,target,cost){
 if(![1,-1].includes(d)||![entry,stop,target].every(pos)||!finite(cost)||cost<0||d*(entry-stop)<=0||d*(target-entry)<=0)return null;
 const risk=10000*d*(1-stop/entry)+cost,reward=10000*d*(target/entry-1)-cost;
 return risk>0?reward/risk:null;
}
const gate=(v,ok)=>!v||v.skipped?v:ok==null?null:ok?v:skip;
const stress=v=>v?{...v,stressBps:v.netBps-10}:null;
// Reuse the exact same exit engine and cap far target by already frozen TP.
export function exitVariants405(q,base,bars){
 const out={};
 for(const [id,firstR,capped] of [['PARTIAL_1R',1,false],['PARTIAL_12R',1.2,false],['BRACKET_CAP25R',null,true],['PARTIAL_12_CAP25R',1.2,true]]){
  if(!base||base.skipped){out[id]=base;continue;}
  const entry=base.entry,r=q.d*(entry-q.stop),target=capped?entry+q.d*Math.min(2.5*r,q.d*(q.target-entry)):q.target;
  const seed={...q,target};
  // Non-eligible partial falls back to original bracket, never artificially
  // removes a loss from the denominator. Both capped arms use same TP.
  const v=firstR===null?replayProfitExit(seed,bars,'ORIGINAL'):replayPartial1R395(seed,bars,{firstR});
  out[id]=stress(v);
 }
 return out;
}
export function compare405(q,m,raw,bars){
 const base=economics403(q,raw?.DELAY_0),rr=base&&!base.skipped?netRR405(q.d,base.entry,q.stop,q.target,q.cost):null;
 const box=finite(m.box)?m.box:null,min=box===null?null:box>=.35,bounded=box===null?null:box>=.35&&box<=1.5;
 const day=m.dayRegime==='UNKNOWN'||!m.dayRegime?null:m.dayRegime==='BALANCE'||m.dayRegime===(q.d===1?'TREND_UP':'TREND_DOWN');
 const rr13=gate(base,rr===null?null:rr>=1.3),rr15=gate(base,rr===null?null:rr>=1.5);
 return {RR1_CONTROL:base,RR13:rr13,RR15:rr15,PBD_MIN:gate(base,min),PBD_BOUNDED:gate(base,bounded),RR13_PBD:gate(rr13,bounded),RR15_PBD:gate(rr15,bounded),RR13_DAY:gate(rr13,day),...exitVariants405(q,base,bars)};
}
export function begin405(prior,slot){
 return prior?.policy===ECON405?prior:{policy:ECON405,since:slot,slot:slot-M,pending:{},cells:{},errors:0,boundary:0};
}
export function freeze405(s,q,market,slot){
 const ph=phase(s,q.first);if(ph!==phase(s,q.first+W)){s.boundary++;return;}
 const fresh=market?.observedSlot===slot;
 const bars=fresh?(market.five??[]).map(b=>({t:b[0],o:b[1],h:b[2],l:b[3],c:b[4]})):[];
 s.pending[q.id]={phase:ph,box:closeBox405(bars,slot),dayRegime:fresh?market.dayRegime:'UNKNOWN'};
}
export function settle405(s,q,raw,bars){
 const m=s.pending[q.id];if(!m)return;delete s.pending[q.id];
 if(!MEMORY_SYMBOLS.includes(q.symbol)||![1,-1].includes(q.d))return;
 const values=compare405(q,m,raw,bars),base=values.RR1_CONTROL,key=m.phase+'/'+q.symbol+'/'+(q.d===1?'LONG':'SHORT'),cell=s.cells[key]??={};
 for(const id of ARMS405){
  const v=values[id],z=cell[id]??=blank();z[0]++;
  if(!v){z[3]++;continue;}
  if(v.skipped)z[2]++;else{z[1]++;z[4]+=v.netBps;z[5]+=v.stressBps;z[6]+=Number(v.netBps>0);z[9]+=Number(v.partialTaken===true);}
  if(base&&!base.skipped){z[7]+=base.netBps;z[8]+=base.stressBps;}
 }
}
export function view405(s){
 if(s?.policy!==ECON405)return null;
 return {policy:ECON405,since:s.since,slot:s.slot,phase:phase(s,s.slot),configuredInstrumentDirections:MEMORY_SYMBOLS.length*2,arms:ARMS405,columns:COLUMNS405,cells:s.cells,pending:Object.keys(s.pending).length,errors:s.errors,boundary:s.boundary,ordersSent:0,automaticPromotion:false,fundingVerified:false,
 notes:'Same canonical RR1, original fill/stop, calendar H30. Net RR includes modeled cost. Prior 8 completed M5 closes excluding latest completed trigger; ATR14 true range; min .35, bounded .35–1.5 hypotheses. Unknown not a rejection. Prior-day regime from #404. Existing stop-first partial engine; 50% at 1R/1.2R, next-bar cost-aware BE; 2.5R cap never beyond frozen original target. Ineligible partial uses unchanged bracket. Paired baseline on each arm known subset incl skips. Modeled 26bps+spread and +10bps stress; funding, actual fills, fees, portfolio and profitability unverified.'};
}
export function train405(s,slot){
 if(s?.policy!==ECON405||s.slot!==slot||phase(s,slot)!=='TRAIN')return null;
 const totals={};
 for(const [key,cell] of Object.entries(s.cells))if(key.startsWith('TRAIN/')){
  const side=key.split('/')[2];for(const k of ARMS405){const v=cell[k];if(!v)continue;const z=totals[side+'/'+k]??=blank();v.forEach((x,i)=>z[i]+=x);}
 }
 const rows=Object.entries(totals).filter(([,v])=>v[0]>=10).map(([k,v])=>[k,...v.map(x=>Math.round(x*100)/100)]);
 return rows.length?{scope:'ECONOMICS_405_TRAIN_H30',columns:['key',...COLUMNS405],rows}:null;
}
