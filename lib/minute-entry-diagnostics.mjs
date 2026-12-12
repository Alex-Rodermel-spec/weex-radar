// Prospective, shared-memory entry diagnosis. Pure state transition; no signals/orders.
import {scenarioAggregate,localStructureDiagnosis,nativeTrend} from './video-scenario-study.mjs';
import {consolidateMaster} from './master-quality.mjs';
const M=60000,H=60*M,WAIT=15*M,COST=26,STRESS=10,KEYS=['A','B','C','D','E','TOUCH'];
const pos=x=>Number.isFinite(x)&&x>0,valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
const count=(o,k)=>{o[k]=(o[k]??0)+1;};
const blank=()=>({entered:0,positive:0,sum:0,stress:0,delay:0,mae:0,mfe:0,missing:0});
const entry=(d,now,triggerAt)=>({d,observedAt:now,triggerAt,entryAt:Math.ceil(now/M)*M+M});
const getPath=(r,first,end)=>{const map=new Map();for(const b of r?.closedBars??[])map.set(b.t,map.has(b.t)?null:b);const a=Array.from({length:(end-first)/M},(_,i)=>map.get(first+i*M));return a.length&&a.every((b,i)=>valid(b,first+i*M))?a:null;};
export function updateLongContext(cache,symbol,rawDay,rawWeek,now){
 return {...cache,[symbol]:{checkedAt:now,day:nativeTrend(rawDay,1440,now),week:nativeTrend(rawWeek,10080,now)}};
}
export function longContext(cache,symbol,at){
 const c=cache?.[symbol],fresh=(x,dt)=>x&&x.asOf<=at&&at-x.asOf<dt&&[-1,0,1].includes(x.direction)?x.direction:null;
 return {day:fresh(c?.day,1440*M),week:fresh(c?.week,10080*M)};
}
export function nextLongContextSymbol(cache,rows,now){
 return rows.map(r=>r.symbol).filter(s=>{const c=cache?.[s],d=longContext(cache,s,now);return (!c||now-c.checkedAt>=60*M)&&(d.day===null||d.week===null);}).sort((a,b)=>(cache?.[a]?.checkedAt??0)-(cache?.[b]?.checkedAt??0)||a.localeCompare(b))[0]??null;
}
function chooseZone(r,at){
 const zones=[60,240].map(n=>({tf:n,...r.fib?.[n]})).filter(z=>z.state==='TOUCHED'&&z.slot===at&&Number.isSafeInteger(z.touchAt)&&z.touchAt<=at&&at-z.touchAt<=WAIT&&[1,-1].includes(z.d)&&pos(z.origin)&&typeof z.id==='string');
 if(new Set(zones.map(z=>z.d)).size>1)return {conflict:true};
 return zones.sort((a,b)=>b.touchAt-a.touchAt||a.tf-b.tf)[0]??null;
}
function triggers(r,z,at){
 if(!z)return {};
 const one=r.closedBars??[],a=scenarioAggregate(one,1,3,at),b=scenarioAggregate(one,1,5,at);
 return {B:localStructureDiagnosis(a,3,at,z.d,2),C:localStructureDiagnosis(b,5,at,z.d,1)};
}
// Independent non-overlapping 15m observation windows, including no-setup markets.
// The direction of a completed move is hindsight diagnostic only, never an entry.
// Compact per-window evidence for NEW windows only. No historical reconstruction.
function recordMoveEvidence(p,slot,now,zone,t,a,conflict){
 if(!Array.isArray(p.evidence)||p.evidence.some(x=>x.minute===(slot-p.first)/M))return;
 const hits=['B','C'].filter(k=>t[k]?.hit&&t[k].hit.at>zone?.touchAt);
 p.evidence.push({minute:(slot-p.first)/M,at:now,zone:zone?.d??0,
  reason:conflict?'FIB_DIRECTION_CONFLICT':zone?'FIB_TOUCH':'NO_FRESH_FIB_TOUCH',
  b:t.B?.reason??null,c:t.C?.reason??null,
  radar:a?{d:a.d,observedAt:a.observedAt,first:a.first}:null,
  local:hits.length?{d:zone.d,sources:hits,first:entry(zone.d,now,slot).entryAt}:null});
}
function finishMoveEvidence(m,p,path,move){
 if(!Array.isArray(p.evidence))return; // do not manufacture details for legacy windows
 const d=Math.sign(move),checks=p.evidence.length;
 const q=m.forensics??={since:p.first,largeMoves:0,missing:0,recent:[]};
 if(!path||checks<12){q.missing++;return;}
 if(Math.abs(move)-COST<=50)return;
 q.largeMoves++;
 const e=path[0].o,firstMatch=p.evidence.flatMap(x=>[x.radar&&{...x.radar,source:'RADAR'},x.local&&{...x.local,observedAt:x.at,source:x.local.sources.join('+')}].filter(y=>y&&y.d===d)).sort((a,b)=>a.observedAt-b.observedAt)[0]??null;
 const entryBar=firstMatch&&path.find(b=>b.t===firstMatch.first);
 const counts={};for(const x of p.evidence){count(counts,x.reason);if(x.b)count(counts,'B_'+x.b);if(x.c)count(counts,'C_'+x.c);}
 q.recent.push({first:p.first,end:p.end,direction:d===1?'LONG':'SHORT',startPrice:e,endPrice:path.at(-1).c,grossBps:Math.abs(move),netCloseBps:Math.abs(move)-COST,
  maeBps:Math.max(0,...path.map(b=>-10000*d*((d===1?b.l:b.h)/e-1))),mfeBps:Math.max(0,...path.map(b=>10000*d*((d===1?b.h:b.l)/e-1))),
  checked:checks,missingMinutes:15-checks,match:firstMatch?'MATCH_OBSERVED':'NO_MATCH_OBSERVED',firstMatch,modelEntryPrice:entryBar?.o??null,
  modelNetBps:entryBar?10000*d*(path.at(-1).c/entryBar.o-1)-COST:null,reasons:counts,minutes:p.evidence});
 // Bound the additional state; old aggregate counts remain untouched.
 if(q.recent.length>3)q.recent.shift();
}
function auditStep(x,r,slot,now,zone,t,a,conflict=false){
 const fresh=r&&r.live?.time===slot&&now-r.at<=30000&&r.at<=now&&now<slot+M;
 const m=x.moveAudit??={windows:0,missing:0,largeMoves:0,withoutMatchingObservation:0,causes:{},active:null};
 let p=m.active;
 if(p&&slot>=p.end){
  const path=getPath(r,p.first,p.end);
  if(path||slot>=p.end+15*M){
   if(!path||p.checked<12){m.missing++;if(Array.isArray(p.evidence)){const q=m.forensics??={since:p.first,largeMoves:0,missing:0,recent:[]};q.missing++;}}
   else{
    m.windows++;const move=10000*(path.at(-1).c/path[0].o-1);
    finishMoveEvidence(m,p,path,move);
    if(Math.abs(move)-COST>50){
     m.largeMoves++;const d=Math.sign(move);
     if(!p.directions.includes(d)){m.withoutMatchingObservation++;for(const [k,v] of Object.entries(p.reasons))m.causes[k]=(m.causes[k]??0)+v;}
    }
   }
   m.active=p=null;
  }
 }
 if(!fresh)return;
 if(!p){const first=entry(1,now,slot).entryAt;p=m.active={first,end:first+15*M,checked:0,directions:[],reasons:{},evidence:[]};m.forensics??={since:first,largeMoves:0,missing:0,recent:[]};}
 if(slot<p.first||slot>=p.end)return;
 p.checked++;
 recordMoveEvidence(p,slot,now,zone,t,a,conflict);
 if(a)p.directions.push(a.d);
 if(!zone)count(p.reasons,'NO_FRESH_FIB_TOUCH');
 else for(const k of ['B','C']){
  const q=t[k];count(p.reasons,k+'_'+(q?.reason??'UNKNOWN'));
  if(q?.hit&&q.hit.at>zone.touchAt)p.directions.push(zone.d);
 }
 p.directions=[...new Set(p.directions)];
}
export function stepEntryDiagnostics(prior,rows,inputs,slot,now,cache){
 const old=prior?.policy==='minute-entry-diagnostics-v1'&&prior.slot<slot?prior:null;
 const s={policy:'minute-entry-diagnostics-v1',slot,epoch:old?.epoch??slot,cache:cache??old?.cache??{},symbols:structuredClone(old?.symbols??{}),lastInputSlot:old?.lastInputSlot??0,notTrade:true,readyForPromotion:false};
 const by=new Map(rows.map(r=>[r.symbol,r])),radar=new Map();
 for(const input of (inputs??[]).filter(Boolean).sort((a,b)=>a.slot-b.slot)){
  if(input.slot<=s.lastInputSlot||input.slot>slot||slot-input.slot>2*M||input.observedAt>now)continue;
  s.lastInputSlot=input.slot;
  const {anchors,conflicts}=consolidateMaster({...input,rows:input.rows.filter(x=>x.source==='RADAR')});
  for(const a of anchors)radar.set(a.symbol,a);
  for(const symbol of conflicts)radar.delete(symbol);
 }
 for(const symbol of new Set([...Object.keys(s.symbols),...by.keys()])){
  const r=by.get(symbol),x=s.symbols[symbol]??={checks:0,reasons:{},stats:Object.fromEntries(KEYS.map(k=>[k,blank()])),anchors:0,completed:0,missing:0,missed:0,missedByArm:Object.fromEntries(KEYS.map(k=>[k,0])),seen:[],pending:null,last:null};
  s.symbols[symbol]=x;let p=x.pending;
  // Common calendar end; no fill is inferred if the exact minute path is missing.
  if(p&&slot>=p.end){
   const path=getPath(r,p.first,p.end);
   if(path||slot>=p.end+30*M){
    if(!path){x.missing++;for(const k of KEYS)if(p.arms[k])x.stats[k].missing++;}
    else{
     x.completed++;const close=path.at(-1).c,baseline=p.zone?.d;
     const missed=baseline?10000*baseline*(close/path[0].o-1)-COST>50:false;
     if(missed&&!KEYS.slice(0,5).some(k=>p.arms[k]))x.missed++;
     const result={};
     for(const k of KEYS){
      const a=p.arms[k];if(!a){if(missed)x.missedByArm[k]++;continue;}
      const q=path.filter(b=>b.t>=a.entryAt),first=q[0];if(!first||first.t!==a.entryAt){x.stats[k].missing++;continue;}
      const e=first.o,net=10000*a.d*(close/e-1)-COST,st=x.stats[k];
      st.entered++;st.positive+=Number(net>0);st.sum+=net;st.stress+=net-STRESS;st.delay+=(a.entryAt-p.first)/M;
      st.mfe+=Math.max(0,...q.map(b=>10000*a.d*((a.d===1?b.h:b.l)/e-1)));
      st.mae+=Math.max(0,...q.map(b=>-10000*a.d*((a.d===1?b.l:b.h)/e-1)));
      result[k]={netBps:net,entry:e,entryAt:a.entryAt};
     }
     x.last={first:p.first,end:p.end,zone:p.zone?.tf??null,missed,arms:result};
    }
    x.pending=p=null;
   }
  }
  if(!r){auditStep(x,null,slot,now,null,{},null);count(x.reasons,'FEED_MISSING');continue;}
  x.checks++;
  const at=r.live?.time,b=r.closedBars?.at(-1),a=radar.get(symbol);
  if(!Number.isSafeInteger(at)||at!==slot||!valid(b,at-M)||now-r.at>30000||r.at>now||now>=slot+M){auditStep(x,null,slot,now,null,{},null);count(x.reasons,'STALE_OR_LATE');continue;}
  const z=chooseZone(r,at),ctx=longContext(s.cache,symbol,at);
  if(ctx.day===null||ctx.week===null)count(x.reasons,'D1_W1_UNKNOWN');
  if(z?.conflict){count(x.reasons,'FIB_DIRECTION_CONFLICT');}
  const zone=z&&!z.conflict?z:null,zoneKey=zone?[zone.tf,zone.id,zone.touchAt].join('|'):null;
  const t=triggers(r,zone,at);auditStep(x,r,slot,now,zone,t,a,!!z?.conflict);
  if(!zone)count(x.reasons,'NO_FRESH_FIB_TOUCH');
  if(!a)count(x.reasons,'NO_NEW_RADAR_RECEIPT');
  const aid=a?.ids?.join('|')??null,newA=aid&&!x.seen.includes('A:'+aid);
  if(newA)x.seen.push('A:'+aid);
  const newZone=zoneKey&&!x.seen.includes('Z:'+zoneKey);
  if(newZone)x.seen.push('Z:'+zoneKey);
  x.seen=x.seen.slice(-128);
  if(!p&&(newA||newZone)){
   const first=entry(1,now,at).entryAt;
   p=x.pending={first,end:first+H,deadline:first+WAIT,zone:zone?{key:zoneKey,d:zone.d,tf:zone.tf,touchAt:zone.touchAt,origin:zone.origin}:null,arms:{},hits:{},invalidated:false};
   x.anchors++;
   if(zone)p.arms.TOUCH=entry(zone.d,now,zone.touchAt);
  }
  if(!p||now>=p.deadline){if(newZone||newA)count(x.reasons,'WINDOW_BUSY');continue;}
  if(newA&&!p.arms.A)p.arms.A=entry(a.d,now,a.observedAt);
  if(p.zone&&(r.fib?.[p.zone.tf]?.state==='INVALIDATED'||p.zone.d*((p.zone.d===1?b.l:b.h)-p.zone.origin)<=0))p.invalidated=true;
  if(!p.zone&&newZone){p.zone={key:zoneKey,d:zone.d,tf:zone.tf,touchAt:zone.touchAt,origin:zone.origin};p.arms.TOUCH=entry(zone.d,now,zone.touchAt);}
  if(!p.zone||!zone||p.zone.key!==zoneKey){count(x.reasons,p.invalidated?'ZONE_INVALIDATED':'NO_MATCHED_ZONE');continue;}
  if(p.invalidated){count(x.reasons,'ZONE_INVALIDATED');continue;}
  const d=zone.d;
  for(const k of ['B','C']){
   const hit=t[k]?.hit;
   if(!hit||hit.at<=zone.touchAt){count(x.reasons,k+'_'+(hit?'BEFORE_TOUCH':t[k]?.reason??'UNKNOWN'));continue;}
   if(!p.arms[k]){p.arms[k]=entry(d,now,hit.at);p.hits[k]=hit.at;}
   const flow=hit.pressure===null?'UNKNOWN':d===1?hit.pressure>=.55?'ALIGNED':'NOT_ALIGNED':hit.pressure<=.45?'ALIGNED':'NOT_ALIGNED';
   count(x.reasons,k+'_FLOW_'+flow);
   if(!p.arms.E&&ctx.day===d&&ctx.week===d)p.arms.E=entry(d,now,hit.at);
   else if(ctx.day!==d||ctx.week!==d)count(x.reasons,'E_CONTEXT_NOT_ALIGNED');
  }
  if(!p.arms.D&&p.hits.B&&p.hits.C&&Math.abs(p.hits.B-p.hits.C)<=WAIT)p.arms.D=entry(d,now,Math.max(p.hits.B,p.hits.C));
 }
 return s;
}
export function entryDiagnosticsSummary(s,symbol=null){
 const a=Object.entries(s?.symbols??{}).filter(([k])=>!symbol||k===symbol);
 const sum=(f)=>a.reduce((n,[,x])=>n+f(x),0),reasons={},moveCauses={};for(const [,x] of a)for(const [k,v] of Object.entries(x.moveAudit?.causes??{}))moveCauses[k]=(moveCauses[k]??0)+v;for(const [,x] of a)for(const [k,v] of Object.entries(x.reasons))reasons[k]=(reasons[k]??0)+v;
 const forensicRows=a.flatMap(([symbol,x])=>(x.moveAudit?.forensics?.recent??[]).map(y=>({symbol,...y}))).sort((a,b)=>b.end-a.end||a.symbol.localeCompare(b.symbol));
 const forensics={policy:'move-forensics-v1',markets:a.filter(([,x])=>!!x.moveAudit?.forensics).length,largeMoves:sum(x=>x.moveAudit?.forensics?.largeMoves??0),missing:sum(x=>x.moveAudit?.forensics?.missing??0),trimmed:sum(x=>x.moveAudit?.forensics?.trimmed??0),recent:forensicRows.slice(0,symbol?3:12).map(x=>symbol?x:(({minutes,...rest})=>rest)(x)),notTrade:true,notes:'New windows only. Close-to-close direction is hindsight; model entry is a diagnostic next-open proxy, not a fill. Only RADAR and B/C structure observations are covered. Missing minutes can hide observations. Reasons are evidence, not proof a single filter caused a missed trade.'};
 return {policy:'minute-entry-diagnostics-v1',epoch:s?.epoch??null,slot:s?.slot??null,markets:a.length,checks:sum(x=>x.checks),anchors:sum(x=>x.anchors),completed:sum(x=>x.completed),missing:sum(x=>x.missing),pending:sum(x=>Number(!!x.pending)),missed:sum(x=>x.missed),moveAudit:{windows:sum(x=>x.moveAudit?.windows??0),missing:sum(x=>x.moveAudit?.missing??0),largeMoves:sum(x=>x.moveAudit?.largeMoves??0),withoutMatchingObservation:sum(x=>x.moveAudit?.withoutMatchingObservation??0),causes:moveCauses,thresholdNetBps:50,horizonMinutes:15,minObservedMinutes:12,forensics},contextMarkets:a.filter(([k])=>{const c=longContext(s.cache,k,s.slot);return c.day!==null&&c.week!==null}).length,reasons,models:Object.fromEntries(KEYS.map(k=>{const n=sum(x=>x.stats[k].entered);return [k,{entered:n,positive:sum(x=>x.stats[k].positive),meanNetBps:n?sum(x=>x.stats[k].sum)/n:null,meanStressBps:n?sum(x=>x.stats[k].stress)/n:null,meanDelayMinutes:n?sum(x=>x.stats[k].delay)/n:null,meanMfeBps:n?sum(x=>x.stats[k].mfe)/n:null,meanMaeBps:n?sum(x=>x.stats[k].mae)/n:null,missing:sum(x=>x.stats[k].missing),missed:sum(x=>x.missedByArm[k])}]})),notTrade:true,readyForPromotion:false};
}
