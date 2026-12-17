// Frozen prospective MASTER decision comparisons. No orders, alerts or live promotion.
import {MEMORY_SYMBOLS,MEMORY_GROUPS,memoryGroup} from '../memory-universe.mjs';
const M=60000,DAY=86400000,H=30,COST=26,STRESS=10;
const ARM_NAMES=['BASELINE','DELAY_3','DELAY_5','DELAY_10','DELAY_15','STRUCTURE_PRESSURE','FIB_TOUCH','RETEST','FLOW','RECEIPTS','NEWS_ALIGNED','MASTER','MASTER_RETEST'];
const pos=x=>Number.isFinite(x)&&x>0;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
const day=t=>new Date(t).toISOString().slice(0,10);
export async function readMasterInput(slot,read){
 try{
  const root='mega-confluence/v1/'+new Date(slot).toISOString().slice(0,16).replace(/:/g,'-');
  // Prefer a real candidate snapshot over the separately immutable empty observation.
  // A malformed candidate must remain unknown, not be masked by an empty marker.
  let b=await read(root+'.json',{access:'private'}),empty=false;
  if(!b||b.statusCode===404){b=await read(root+'.empty.json',{access:'private'});empty=true;}
  if(!b?.stream)return null;
  const raw=await new Response(b.stream).text();if(raw.length>256000)return null;
  const v=JSON.parse(raw);
  if(v?.policy!=='mega-confluence-v1'||v.slot!==slot||!Number.isSafeInteger(v.observedAt)||v.observedAt<slot||v.observedAt>=slot+M||!Array.isArray(v.rows)||v.rows.length>100)return null;
  if(empty&&(v.observation!=='NO_CANDIDATES'||v.rows.length!==0||!['RADAR','FORECAST','FOLLOWER'].every(k=>v.receiptHistory?.[k]===true)))return null;
  return v;
 }catch{return null}
}
export function consolidateMaster(input){
 const grouped=new Map(),conflicts=[];
 for(const p of input?.rows??[]){
  if(!MEMORY_SYMBOLS.includes(p.symbol)||!['LONG','SHORT'].includes(p.direction)||typeof p.id!=='string'||p.id.length>350||!Number.isSafeInteger(p.at)||p.at>input.observedAt||input.observedAt-p.at>2*M||p.decisionAt!==input.observedAt||!Number.isSafeInteger(p.entryAt)||p.entryAt%M||p.entryAt<input.observedAt+M||p.entryAt>input.observedAt+2*M)continue;
  const a=grouped.get(p.symbol)??[];a.push(p);grouped.set(p.symbol,a);
 }
 const anchors=[];
 for(const [symbol,a] of grouped){
  const directions=new Set(a.map(p=>p.direction));
  if(directions.size!==1){conflicts.push(symbol);continue;}
  const p=a[0],d=p.direction==='LONG'?1:-1;
  const structure=a.some(x=>['WEDGE','TRIANGLE','EARLY_WEDGE','SMART_SCENARIO'].includes(x.source)&&x.choch===true&&x.pressure===true);
  const structureNoPressure=a.some(x=>['WEDGE','TRIANGLE','EARLY_WEDGE','SMART_SCENARIO'].includes(x.source)&&x.choch===true),retestNoPressure=a.some(x=>x.source==='RETEST');
  const retest=a.some(x=>x.source==='RETEST'&&x.pressure===true);
  const fib=a.some(x=>Object.values(x.fib??{}).includes('TOUCH_ALIGNED'));
  const flow=a.some(x=>x.book===true||x.acceleration===(d===1?'BUY_ACCELERATION':'SELL_ACCELERATION'));
  const receiptStates=a.flatMap(x=>Object.values(x.receipts??{})),receipt=receiptStates.includes('ALIGNED'),receiptConflict=receiptStates.some(x=>x==='CONFLICT'||x==='MIXED');
  const newsAligned=a.some(x=>x.news==='EDITORIAL_ALIGNED'),newsConflict=a.some(x=>x.news==='EDITORIAL_CONFLICT'||x.news==='MIXED');
  const session=a.every(x=>x.sessionPreference==='IN_MODEL_SESSION');
  // News absence is not positive evidence. Contradictions block only the strict arms.
  const master=(structure||retest)&&fib&&flow&&receipt&&!receiptConflict&&!newsConflict&&session;
  const arms={BASELINE:true,DELAY_3:true,DELAY_5:true,DELAY_10:true,DELAY_15:true,STRUCTURE_PRESSURE:structure,FIB_TOUCH:fib,RETEST:retest,FLOW:flow,RECEIPTS:receipt&&!receiptConflict,NEWS_ALIGNED:newsAligned&&!newsConflict,MASTER:master,MASTER_RETEST:master&&retest};
  anchors.push({symbol,group:memoryGroup(symbol),d,observedAt:input.observedAt,first:p.entryAt,ids:[...new Set(a.map(x=>x.id))].sort(),sources:[...new Set(a.map(x=>x.source))].sort(),arms,news:p.news??'UNKNOWN',receipts:p.receipts??{},receiptSources:[...new Set(a.flatMap(x=>[x.source,...(Array.isArray(x.receiptSources)?x.receiptSources:[])]).filter(x=>['RADAR','FORECAST','FOLLOWER'].includes(x)))].sort(),receiptConflict,newsConflict,structureNoPressure,retestNoPressure,discoveryIds:[...new Set(a.flatMap(x=>Array.isArray(x.discoveryContext)?x.discoveryContext.filter(y=>typeof y==='string'&&/^[a-f0-9]{24}$/.test(y)):[]))].slice(0,8),session,notTrade:true});
 }
 return {anchors,conflicts};
}
export function evaluateMaster(anchor,bars){
 if(!Array.isArray(bars)||bars.length!==H||!bars.every((b,i)=>valid(b,anchor.first+i*M)))return null;
 const close=bars.at(-1).c,net=(entry)=>10000*anchor.d*(close/entry-1)-COST;
 const base=net(bars[0].o);
 const arms=Object.fromEntries(ARM_NAMES.map(k=>{
  const entered=anchor.arms[k]===true,delay=k.startsWith('DELAY_')?Number(k.slice(6)):0;
  const v=entered?net(bars[delay].o):0;
  return [k,{entered,netBps:v,stressBps:entered?v-STRESS:0,pairedBps:v-base}];
 }));
 return {arms,mfeBps:Math.max(0,...bars.map(b=>10000*anchor.d*((anchor.d===1?b.h:b.l)/bars[0].o-1))),maeBps:Math.min(0,...bars.map(b=>10000*anchor.d*((anchor.d===1?b.l:b.h)/bars[0].o-1)))};
}
const blank=()=>({entered:0,positive:0,sum:0,stress:0,paired:0,symbols:[]});
function dailyBucket(state,p){
 const key=day(p.first),group=p.group;
 const d=state.daily[key]??(state.daily[key]={});
 return d[group]??(d[group]={anchors:0,missing:0,arms:{}});
}
function accumulate(state,p,q){
 const b=dailyBucket(state,p);
 if(!q){b.missing++;return;}
 b.anchors++;
 for(const [k,v] of Object.entries(q.arms)){
  const a=b.arms[k]??(b.arms[k]=blank());
  a.entered+=Number(v.entered);a.positive+=Number(v.entered&&v.netBps>0);a.sum+=v.netBps;a.stress+=v.stressBps;a.paired+=v.pairedBps;
  if(v.entered&&!a.symbols.includes(p.symbol))a.symbols.push(p.symbol);
 }
}
export function stepMasterLedger(prior,inputs,rows,slot){
 const prev=prior?.policy==='master-quality-v1'&&Number.isSafeInteger(prior.slot)&&prior.slot<slot?prior:null;
 const s={policy:'master-quality-v1',slot,epoch:prev?.epoch??slot,daily:structuredClone(prev?.daily??{}),pending:[],seen:(prev?.seen??[]).slice(-600),latest:structuredClone(prev?.latest??{}),lastAccepted:structuredClone(prev?.lastAccepted??{}),lastInputSlot:prev?.lastInputSlot??0,conflicts:prev?.conflicts??0,missing:prev?.missing??0,outcomes:[],notTrade:true,readyForLivePromotion:false,ordersSent:0};
 const bySymbol=new Map(rows.map(r=>[r.symbol,r]));
 for(const p of prev?.pending??[]){
  if(slot<p.first+H*M){s.pending.push(p);continue;}
  const row=bySymbol.get(p.symbol);
  if(!row&&slot-p.first<90*M){s.pending.push(p);continue;}
  const map=new Map();for(const b of row?.closedBars??[])map.set(b.t,map.has(b.t)?null:b);
  const a=Array.from({length:H},(_,i)=>map.get(p.first+i*M)),q=evaluateMaster(p,a);
  accumulate(s,p,q);if(!q)s.missing++;
  s.outcomes.push({symbol:p.symbol,first:p.first,status:q?'MEASURED':'MISSING_PATH',...(q??{})});
 }
 for(const input of (inputs??[]).filter(Boolean).sort((a,b)=>a.slot-b.slot)){
  if(input.slot<=s.lastInputSlot||input.slot>slot||input.observedAt>slot+M||slot-input.slot>2*M)continue;
  s.lastInputSlot=input.slot;
  const {anchors,conflicts}=consolidateMaster(input);s.conflicts+=conflicts.length;
  for(const symbol of conflicts)s.latest[symbol]={state:'DIRECTION_CONFLICT',observedAt:input.observedAt,notTrade:true};
  for(const p of anchors){
   if(p.ids.some(id=>s.seen.includes(p.symbol+'|'+id)))continue;
   s.seen.push(...p.ids.map(id=>p.symbol+'|'+id));
   if(s.pending.some(x=>x.symbol===p.symbol)||p.observedAt-(s.lastAccepted[p.symbol]??0)<H*M)continue;
   if(p.first<slot+M){s.missing++;accumulate(s,p,null);continue;}
   s.pending.push(p);s.lastAccepted[p.symbol]=p.observedAt;
   s.latest[p.symbol]={state:p.arms.MASTER?'MASTER_WATCH':'CANDIDATE_WATCH',direction:p.d,observedAt:p.observedAt,sources:p.sources,arms:Object.keys(p.arms).filter(k=>p.arms[k]),news:p.news,receipts:p.receipts,notTrade:true};
  }
 }
 s.seen=s.seen.slice(-600);
 const oldest=day(slot-21*DAY);
 for(const k of Object.keys(s.daily))if(k<oldest)delete s.daily[k];
 return s;
}
export function periodStats(daily,group,arm,from,to){
 const r={anchors:0,missing:0,entered:0,positive:0,sum:0,stress:0,paired:0,days:0,symbols:[]};
 const symbols=new Set();
 for(const [k,d] of Object.entries(daily??{})){
  if(k<from||k>=to)continue;
  const g=d[group];if(!g)continue;
  r.anchors+=g.anchors??0;r.missing+=g.missing??0;
  const a=g.arms?.[arm];if(!a)continue;
  for(const key of ['entered','positive','sum','stress','paired'])r[key]+=a[key]??0;
  if(a.entered>0)r.days++;
  for(const s of a.symbols??[])symbols.add(s);
 }
 r.symbols=[...symbols];
 return {...r,coverage:r.anchors+r.missing?r.anchors/(r.anchors+r.missing):0,participation:r.anchors?r.entered/r.anchors:0,meanNetBps:r.entered?r.sum/r.entered:null,meanStressBps:r.entered?r.stress/r.entered:null,meanPairedBps:r.anchors?r.paired/r.anchors:null};
}
const enough=r=>r.entered>=30&&r.days>=3&&r.symbols.length>=2&&r.coverage>=.8&&r.participation>=.2&&r.meanNetBps>10&&r.meanStressBps>0&&r.meanPairedBps>0;
export function qualification(state,group,now){
 const end=day(now),mid=day(now-7*DAY),begin=day(now-14*DAY);
 const train=ARM_NAMES.filter(k=>k!=='BASELINE').map(arm=>({arm,...periodStats(state?.daily,group,arm,begin,mid)}));
 // Choose once on the earlier period, then evaluate that same choice in the later period.
 const choice=train.filter(enough).sort((a,b)=>b.meanPairedBps-a.meanPairedBps||a.arm.localeCompare(b.arm))[0];
 const baseline=periodStats(state?.daily,group,'BASELINE',begin,end);
 if(!choice)return {state:'INSUFFICIENT_QUALIFIED_TRAINING',baseline,selected:null,readyForLivePromotion:false};
 const holdout=periodStats(state?.daily,group,choice.arm,mid,end);
 return {state:enough(holdout)?'RESEARCH_QUALIFIED':'HOLDOUT_NOT_QUALIFIED',selected:choice.arm,training:choice,holdout,baseline,readyForLivePromotion:false};
}
export function masterSummary(state,symbol,now){
 if(!state)return null;
 const group=memoryGroup(symbol),latest=state.latest?.[symbol];
 const measured=Object.values(state.daily??{}).reduce((n,d)=>n+Object.values(d).reduce((z,g)=>z+(g.anchors??0),0),0);
 const g=group?qualification(state,group,now):null;
 return {epoch:state.epoch,pending:state.pending?.length??0,measured,missing:state.missing??0,conflicts:state.conflicts??0,latest:latest&&now-latest.observedAt<=2*M?latest:null,groupQualification:g?{state:g.state,selected:g.selected,baselineAnchors:g.baseline.anchors,trainingEntered:g.training?.entered??0,holdoutEntered:g.holdout?.entered??0}:null,readyForLivePromotion:false,notTrade:true};
}
export function masterLog(state,now){
 const s=masterSummary(state,null,now);
 return {...s,groups:Object.fromEntries(Object.keys(MEMORY_GROUPS).map(g=>{const q=qualification(state,g,now);return [g,{state:q.state,selected:q.selected,baselineAnchors:q.baseline.anchors,trainingEntered:q.training?.entered??0,holdoutEntered:q.holdout?.entered??0}]}))};
}
