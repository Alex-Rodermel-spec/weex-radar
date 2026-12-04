// Automatic bounded champion/challenger calibration for MEGA BRAIN.
// Learns fixed timing parameters only, from real journal outcomes. No live
// trading/phone changes, code generation, model API, or market requests.
import {normalizeTimingGrid,timingReturn} from './v110-entry-timing-grid.mjs';
const MIN=60000,DAY=86400000,DELAYS=[0,5,10,15],COST=22;
const SOURCES=['RADAR','FORECAST','FOLLOWER'],SIDES=['LONG','SHORT'];
const KEYS=SOURCES.flatMap(s=>SIDES.map(d=>s+'_'+d));
export const AUTO_POLICY=Object.freeze({version:'mega-auto-calibration-v1',trainDays:14,trialDays:7,
 minTrain:60,minTrainDays:5,minForward:30,minForwardDays:3,minCompleteCoverage:0.7,
 minimumLiftBps:10,costProxyBps:COST,holdMinutes:15,embargoMinutes:35,
 autoResearchPromotion:true,autoRollback:true,liveChanges:0,ordersSent:0,paidApiCalls:0});
const round=x=>Math.round(x*100)/100;
const clock=x=>Number.isSafeInteger(x)&&x>0;
const isDelay=x=>DELAYS.includes(x);
const freshSlot=()=>({champion:0,generation:0,trial:null,last:null});
export function validAutoState(s){
 if(!s||s.version!==AUTO_POLICY.version||!s.slots||Object.keys(s.slots).length!==KEYS.length)return false;
 return KEYS.every(k=>{
  const x=s.slots[k],t=x?.trial;
  return x&&isDelay(x.champion)&&Number.isSafeInteger(x.generation)&&x.generation>=0&&
   (x.last===null||(clock(x.last.at)&&['PROMOTED','REJECTED','KEPT','ROLLED_BACK','INSUFFICIENT'].includes(x.last.status)))&&
   (t===null||(t&&['CHALLENGE','MONITOR'].includes(t.kind)&&isDelay(t.candidate)&&
    t.baseline===x.champion&&clock(t.start)&&clock(t.end)&&t.end-t.start===7*DAY&&
    (t.kind==='MONITOR'?t.candidate===x.champion:t.candidate!==x.champion)));
 });
}
const initial=()=>({version:AUTO_POLICY.version,slots:Object.fromEntries(KEYS.map(k=>[k,freshSlot()]))});
function canonical(input,now){
 const rows=input.filter(r=>r&&SIDES.includes(r.direction)&&typeof r.symbol==='string'&&
  /^[A-Z0-9]{2,30}$/.test(r.symbol)&&clock(r.sentAt??r.frozenAt)&&(r.sentAt??r.frozenAt)+35*MIN<=now)
  .sort((a,b)=>(a.sentAt??a.frozenAt)-(b.sentAt??b.frozenAt)||a.symbol.localeCompare(b.symbol));
 const last=new Map(),out=[];
 for(const r of rows){
  const at=r.sentAt??r.frozenAt,key=r.symbol;
  if(at-(last.get(key)??-Infinity)<30*MIN)continue;
  last.set(key,at);
  const grid=normalizeTimingGrid(r.entryTimingGrid);
  const moves=grid?DELAYS.map(d=>timingReturn(r,d,15)):null;
  out.push({at,direction:r.direction,moves:moves?.every(Number.isFinite)?moves:null});
 }
 return out;
}
function cohort(rows,start,end,direction){
 const anchors=rows.filter(r=>r.at>=start&&r.at<end&&r.direction===direction);
 const valid=anchors.filter(r=>r.moves);
 return {anchors:anchors.length,valid,coverage:anchors.length?valid.length/anchors.length:0,
  days:new Set(valid.map(r=>Math.floor(r.at/DAY))).size};
}
function paired(c,candidate,baseline){
 const i=DELAYS.indexOf(candidate),j=DELAYS.indexOf(baseline),n=c.valid.length;
 if(!n)return {n:0,meanNetBps:null,baselineNetBps:null,liftBps:null,strongPct:null,baselineStrongPct:null,adversePct:null,baselineAdversePct:null,positiveDayFraction:null};
 const a=c.valid.map(r=>r.moves[i]),b=c.valid.map(r=>r.moves[j]);
 const days=new Map();
 for(const r of c.valid){
  const day=Math.floor(r.at/DAY);days.set(day,(days.get(day)??0)+r.moves[i]-r.moves[j]);
 }
 const avg=x=>x.reduce((s,v)=>s+v,0)/n;
 const rate=(x,fn)=>100*x.filter(fn).length/n;
 return {n,meanNetBps:round(avg(a)-COST),baselineNetBps:round(avg(b)-COST),liftBps:round(avg(a)-avg(b)),
  strongPct:round(rate(a,v=>v>=50)),baselineStrongPct:round(rate(b,v=>v>=50)),
  adversePct:round(rate(a,v=>v<=-50)),baselineAdversePct:round(rate(b,v=>v<=-50)),
  positiveDayFraction:[...days.values()].filter(v=>v>0).length/days.size};
}
const enough=(c,train)=>c.valid.length>=(train?AUTO_POLICY.minTrain:AUTO_POLICY.minForward)&&
 c.days>=(train?AUTO_POLICY.minTrainDays:AUTO_POLICY.minForwardDays)&&c.coverage>=AUTO_POLICY.minCompleteCoverage;
const improves=m=>m.n>0&&m.meanNetBps>0&&m.liftBps>=AUTO_POLICY.minimumLiftBps&&
 m.strongPct>=m.baselineStrongPct&&m.adversePct<=m.baselineAdversePct&&m.positiveDayFraction>=0.6;
const monitoringPass=m=>m.n>0&&m.meanNetBps>0&&m.liftBps>=0&&m.strongPct>=m.baselineStrongPct&&m.adversePct<=m.baselineAdversePct;
function startTrial(slot,train,now){
 const candidate=enough(train,true)?DELAYS.filter(d=>d!==slot.champion)
  .map(d=>({d,m:paired(train,d,slot.champion)}))
  .filter(x=>improves(x.m)&&monitoringPass(paired(train,x.d,0)))
  .sort((a,b)=>b.m.liftBps-a.m.liftBps||a.d-b.d)[0]:null;
 if(!candidate&&slot.champion===0)return slot;
 const start=Math.ceil((now+35*MIN)/MIN)*MIN;
 return {...slot,trial:{kind:candidate?'CHALLENGE':'MONITOR',candidate:candidate?.d??slot.champion,
  baseline:slot.champion,start,end:start+7*DAY}};
}
function advance(slot,rows,direction,now){
 const t=slot.trial;
 if(t&&now<t.end+35*MIN)return slot;
 let next=slot;
 if(t){
  const c=cohort(rows,t.start,t.end,direction),ok=enough(c,false);
  const compare=paired(c,t.candidate,t.baseline),vsImmediate=paired(c,t.candidate,0);
  const incumbent=paired(c,slot.champion,0);
  let champion=slot.champion,status;
  if(ok&&t.kind==='CHALLENGE'&&improves(compare)&&monitoringPass(vsImmediate)){
   champion=t.candidate;status='PROMOTED';
  }else if(champion!==0&&(!ok||!monitoringPass(incumbent))){
   champion=0;status='ROLLED_BACK';
  }else status=!ok?'INSUFFICIENT':t.kind==='MONITOR'?'KEPT':'REJECTED';
  next={champion,generation:slot.generation+1,trial:null,last:{at:now,status,
   tested:t.candidate,baseline:t.baseline,n:c.valid.length,coverage:round(c.coverage*100),days:c.days,comparison:compare}};
 }
 const end=now-35*MIN;
 return startTrial(next,cohort(rows,end-14*DAY,end,direction),now);
}
export function advanceAutoCalibration(input,state,now=Date.now()){
 if(!clock(now)||SOURCES.some(s=>!Array.isArray(input?.[s])||input[s].length>5000))
  return {state,changed:false,status:'INVALID_INPUT'};
 if(state!=null&&!validAutoState(state))return {state,changed:false,status:'INVALID_STATE'};
 const previous=state??initial();
 const rows=Object.fromEntries(SOURCES.map(s=>[s,canonical(input[s],now)]));
 const slots=Object.fromEntries(KEYS.map(k=>{
  const [source,direction]=k.split('_');
  return [k,advance(previous.slots[k],rows[source],direction,now)];
 }));
 const next={version:AUTO_POLICY.version,slots};
 return {state:next,changed:state==null||JSON.stringify(previous)!==JSON.stringify(next),status:'AUTOMATIC_RESEARCH'};
}
export function summarizeAutoCalibration(input,state,now=Date.now()){
 if(!clock(now)||SOURCES.some(s=>!Array.isArray(input?.[s])||input[s].length>5000)||
  state!=null&&!validAutoState(state))return {status:'UNAVAILABLE',policy:AUTO_POLICY};
 const current=state??initial();
 const rows=Object.fromEntries(SOURCES.map(s=>[s,canonical(input[s],now)]));
 const slots=Object.fromEntries(KEYS.map(k=>{
  const [source,direction]=k.split('_'),s=current.slots[k],end=now-35*MIN;
  const c=cohort(rows[source],end-14*DAY,end,direction);
  const f=s.trial?cohort(rows[source],s.trial.start,s.trial.end,direction):null;
  return [k,{researchChampionDelay:s.champion,generation:s.generation,
   training:{n:c.valid.length,anchors:c.anchors,days:c.days,coveragePct:round(c.coverage*100),ready:enough(c,true)},
   trial:s.trial?{...s.trial,observed:f.valid.length,days:f.days,coveragePct:round(f.coverage*100)}:null,last:s.last}];
 }));
 return {status:state?'AUTOMATIC_RESEARCH':'NOT_PERSISTED_YET',policy:AUTO_POLICY,slots,
  caveat:'Automatic fixed-delay research selection, prospective trial and rollback; not live signal gating. Complete equal-hold candle paths only. No actual fills, fees are a fixed proxy, no guarantee of predictive improvement.'};
}
