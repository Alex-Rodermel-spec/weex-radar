// #375 read-only closed-ledger exit diagnostic. No trading, market requests or state changes.
import {ARM422,manage422} from './managed-422.mjs';
import {account422,ledger372} from './financial-reporting-372.mjs';
import {createUnifiedPaper,stepUnifiedPaper} from './mega-unified-paper.mjs';
import {researchRiskPlan} from './canonical-timing.mjs';
import {closestOpposingPivot} from './entry-quality.mjs';
import {fillQuality414} from './decision-desk-350.mjs';
import {MEMORY_SYMBOLS,memoryGroup} from '../memory-universe.mjs';
import {evaluateExitPath} from './scenario-timing-exit.mjs';
import {compareScenarioExits} from './scenario-exit-research.mjs';
import {replayProfitExit,replayTargetExtension,replayPartial1R395,RECHECK_ARMS401} from './scenario-profit-capture.mjs';
const M=60000,H=60*M,finite=Number.isFinite,int=Number.isSafeInteger,pos=x=>finite(x)&&x>0;
const flags={notTrade:true,ordersSent:0,automaticPromotion:false,changesPortfolio:false,actualFillsVerified:false,fundingVerified:false,actualCostsVerified:false,portfolioVerified:false};
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
export function matureHour375(batch){
 if(!int(batch?.slot)||batch.slot%M)return null;
 const to=Math.floor((batch.slot-240*M)/H)*H;
 return {from:to-H,to,archiveSlot:to+120*M};
}
export function marketBars(batches,symbol){
 const map=new Map();
 for(const batch of batches){
  const rs=batch?.rows?.filter(r=>r.symbol===symbol)??[];
  if(rs.length!==1||!Array.isArray(rs[0].closedBars))continue;
  const seen=new Set();
  for(const b of rs[0].closedBars){
   if(!int(b?.t)||b.t%M||b.t>=batch.slot)continue;
   if(seen.has(b.t)||!valid(b,b.t)){map.set(b.t,null);continue;}
   seen.add(b.t);
   if(!map.has(b.t))map.set(b.t,b);
   else{const a=map.get(b.t);if(!a||['o','h','l','c'].some(k=>a[k]!==b[k]))map.set(b.t,null);
    else if(a.v!==b.v||a.b!==b.b)map.set(b.t,{...a,v:null,b:null});}
  }
 }
 return map;
}
function bracket(t,bars,end){
 const d=t.direction==='LONG'?1:-1;
 for(const b of bars){
  if(b.t>=end)break;
  if(d*(b.o-t.stop)<=0)return {reason:'STOP_GAP',exitAt:b.t,exit:b.o};
  if(d*(t.target-b.o)<=0)return {reason:'TARGET',exitAt:b.t,exit:t.target};
  if(d*((d===1?b.l:b.h)-t.stop)<=0)return {reason:'STOP',exitAt:b.t+M,exit:t.stop};
  if(d*((d===1?b.h:b.l)-t.target)>=0)return {reason:'TARGET',exitAt:b.t+M,exit:t.target};
  if(b.t+M===end)return {reason:'TIME',exitAt:end,exit:b.c};
 }
 return null;
}
const net=(t,v,cost=t.costBps)=>t.notional*((t.direction==='LONG'?1:-1)*10000*(v.exit/t.entryPrice-1)-cost)/10000;
const close=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(a),Math.abs(b));
const blank=()=>({n:0,netBeforeFundingUSD:0,stressBeforeFundingUSD:0,modeledCostUSD:0,grossUSD:0,wins:0,reasons:{},feeSensitivity:[4,6,10,16].map(cost=>({hypotheticalAllInCostBps:cost,netUSD:0,stressNetUSD:0}))});
// Fixed research contract; each variant sees exactly the same observed fill and
// contiguous path. A TP/SL-only outcome still open at H240 is censored, not a
// fabricated TIME close. No automatic selection from retrospective evidence.
export const EXIT_ARMS395=Object.freeze(['BASE_30','H30_FILL','H60','H120','H240','TP_SL_ONLY','REVERSAL','PROTECT_1R','PROFIT_LOCK','TRAILING','SMART_EXIT','STRUCTURE_BREAK_3','VOLUME_REVERSAL','STRUCTURE_TARGET','TARGET_EXTENSION','PARTIAL_1R']);
const FIELDS395=['closed','censored','unavailable','netBeforeFundingUSD','stressBeforeFundingUSD','pairedBaselineUSD','wins','censoredMarkBeforeFundingUSD'];
const tuple395=()=>FIELDS395.map(()=>0);
const study395=()=>({policy:'closed-exit-research-395-v1',state:'RETROSPECTIVE_ONLY',arms:EXIT_ARMS395,fields:FIELDS395,totals:EXIT_ARMS395.map(tuple395),byInstrumentDirection:{},universe:MEMORY_SYMBOLS,scope:'Sparse rows: absent symbol/direction has no matched trades, not zero profitability.',horizonMinutes:240,notTrade:true,ordersSent:0,automaticPromotion:false,changesPortfolio:false,fundingVerified:false,actualCostsVerified:false,selectionEligible:false,notes:'BASE_30 preserves logged planned-entry clock; H30_FILL and longer arms start at actual fill. TP_SL_ONLY remains censored if not closed by H240. All other adaptive arms have H240 safety limit. Costs are logged modeled all-in bps, stress adds 10 bps; funding, actual fills, capital overlap and true portfolio drawdown are unverified. STRUCTURE_BREAK_3 is a causal proxy, not confirmed CHoCH. Partial 50% at 1R only when within TP and beyond modeled costs; proportional costs, no per-order minimum assumed.'});
function record395(study,t,bars,legacy){
 const d=t.direction==='LONG'?1:-1,seed={d,first:t.entryAt,stop:t.stop,target:t.target,cost:t.costBps},opts={horizon:240,costBps:t.costBps};
 const scenario=compareScenarioExits(seed,bars,{...opts,structureTarget:true});
 const outcomes={...legacy,H30_FILL:bracket(t,bars,t.entryAt+30*M),TP_SL_ONLY:legacy.H240,REVERSAL:evaluateExitPath(seed,bars,0,'REVERSAL',opts),PROTECT_1R:evaluateExitPath(seed,bars,0,'PROTECT_1R',opts),PROFIT_LOCK:replayProfitExit(seed,bars,'PROFIT_LOCK',opts),TRAILING:replayProfitExit(seed,bars,'TRAILING',opts),SMART_EXIT:replayProfitExit(seed,bars,'SMART_EXIT',opts),STRUCTURE_BREAK_3:scenario?.arms.STRUCTURE_BREAK_3,VOLUME_REVERSAL:scenario?.arms.VOLUME_REVERSAL,STRUCTURE_TARGET:scenario?.arms.STRUCTURE_TARGET,TARGET_EXTENSION:replayTargetExtension(seed,bars,opts),PARTIAL_1R:replayPartial1R395(seed,bars,opts)};
 const key=t.symbol+'/'+t.direction,rows=study.byInstrumentDirection[key]??=EXIT_ARMS395.map(tuple395),base=net(t,legacy.BASE_30);
 const add=(a,k,v)=>{
  if(!v){a[2]++;return;}
  const n=Number.isFinite(v.netBps)?t.notional*v.netBps/10000:net(t,v);
  if(!Number.isFinite(n)){a[2]++;return;}
  if(k==='TP_SL_ONLY'&&v.reason==='TIME'){a[1]++;a[7]+=n;return;}
  a[0]++;a[3]+=n;a[4]+=n-t.notional*.001;a[5]+=base;a[6]+=Number(n>0);
 };
 EXIT_ARMS395.forEach((k,i)=>{add(study.totals[i],k,outcomes[k]);add(rows[i],k,outcomes[k]);});
}
function finish395(study){
 // Public/archived sparse matrix is bounded and rounded only after summation.
 for(const rows of [study.totals,...Object.values(study.byInstrumentDirection)])for(const row of rows)for(const i of [3,4,5,7])row[i]=Number(row[i].toFixed(8));
}
// Replay recorded signals, not fictional entry at a hindsight high/low.
// Earliest arm waits until the FIRST full future minute after observation.
// All alternatives use the existing paper kernel with the same frozen plan,
// costs and a notional cap; every unverified path is excluded, never a zero win.
export const ENTRY_ARMS398=Object.freeze({
 BASE_30:{},
 CHASE8_H30:{chase:8,h:30},
 EARLY_H30:{early:true,h:30},
 EARLY_CHASE8_H30:{early:true,chase:8,h:30},
 EARLY_ROOM_CHASE8_H60:{early:true,chase:8,room:true,h:60},
 RETEST_H30:{retest:true,chase:8,h:30},
 EARLY_CHASE8_H60:{early:true,chase:8,h:60},
 RETEST_H60:{retest:true,chase:8,h:60},
 EARLY_PARTIAL60:{early:true,chase:8,h:60,exit:'PARTIAL_1R'},
 RETEST_TRAIL60:{retest:true,chase:8,h:60,exit:'TRAILING'},
 EARLY_STRUCTURE60:{early:true,chase:8,h:60,exit:'STRUCTURE_MANAGED'}
});
export function replayRecordedEntry398(t,map,{arms=ENTRY_ARMS398,window=68}={}){
 if(!MEMORY_SYMBOLS.includes(t?.symbol)||!['LONG','SHORT'].includes(t.direction)||t.executionPolicy397||t.arm!=='DELAY_0'||![t.entryPrice,t.plannedLevel,t.stop,t.target,t.notional,t.exitPrice].every(pos)||!finite(t.costBps)||t.costBps<0||!finite(t.netBeforeFunding)||!int(t.observedAt)||t.entryAt!==t.plannedEntryAt||!int(t.entryAt)||t.entryAt%M)return {state:'PLAN_UNAVAILABLE'};
 const d=t.direction==='LONG'?1:-1,first=t.entryAt,start=Math.floor(t.observedAt/M)*M,early=start+M,level=t.plannedLevel,risk=d*(level-t.stop),take1=level+d*risk;
 if(first<=t.observedAt||first-early>M||risk<=0||!close(t.target,level+d*2*risk))return {state:'PLAN_UNAVAILABLE'};
 // Require a complete path for all frozen alternatives, including context.
 const from=Object.values(arms).some(a=>a.guard414)?Math.floor(start/(5*M))*5*M-180*M:start-28*M,to=first+window*M,all=Array.from({length:(to-from)/M},(_,i)=>map.get(from+i*M));
 if(!all.every((b,i)=>valid(b,from+i*M)))return {state:'MISSING_PATH'};
 const bars=Array.from({length:30},(_,i)=>map.get(first+i*M)),base=bracket(t,bars,first+30*M);
 if(!close(bars[0].o,t.entryPrice)||!base||base.exitAt!==t.exitAt||base.reason!==t.reason||!close(base.exit,t.exitPrice)||!close(net(t,base),t.netBeforeFunding))return {state:'BASELINE_MISMATCH'};
 const out={BASE_30:{net:t.netBeforeFunding,stress:t.netBeforeFunding-t.notional*.001,admitted:true,reason:base.reason}};
 for(const [id,spec] of Object.entries(arms)){
  if(id==='BASE_30')continue;
  const planned=spec.early?early:first,key=memoryGroup(t.symbol)+'/'+t.direction,source='SMART_LINKED',arm=spec.retest?'RETEST_5':'DELAY_'+(spec.delay??0),plan=researchRiskPlan(d,level,t.stop,t.target,t.costBps);
  const p={id:t.id,symbol:t.symbol,key,source,d,first:planned,checkFrom:start,observedAt:t.observedAt,level,stop:t.stop,take1,target:t.target,cost:t.costBps,plan};
  // This guard is measured at the alternative's opening, using only
  // completed previous minute candles and cost-aware remaining room.
  if(spec.room){
   const b=map.get(planned),prev=all.filter(x=>x.t<planned).map(x=>({high:x.h,low:x.l}));
   const barrier=closestOpposingPivot(prev,t.direction,b.o,t.target);
   if(barrier!==null&&10000*d*(barrier/b.o-1)<=t.costBps){out[id]={net:0,stress:0,admitted:false,reason:'ROOM_BELOW_COST_AT_FILL'};continue;}
  }
  let s=createUnifiedPaper(start,{[key+'/'+source]:arm},{maxConcurrent:MEMORY_SYMBOLS.length,leverage:20});
  s.research={dynamicCapacity:true,minNetRR:1,policy396:'EXECUTION_CHALLENGE',horizon396:spec.h,allowBetterRetest396:!!spec.retest,exitPolicy:spec.exit??'BRACKET',...(spec.chase===undefined?{}:{maxChaseBps:spec.chase}),...(spec.guard414?{guard414:'ROOM',minRoomR414:spec.minRoomR414??.5}:{})};
  const context414=spec.guard414?{quality:(p,b,row,at)=>fillQuality414(p,b.o,row,at,null,{historical:true,minRoomR:spec.minRoomR414??.5,maxChaseBps:spec.chase??8})}:null;
  for(let slot=start;slot<=to;slot+=M){
   const now=slot===start?t.observedAt:slot+1000;
   // Historical closed candles, not reconstructed order-book snapshots.
   s=stepUnifiedPaper(s,slot===start?[p]:[],[{symbol:t.symbol,at:slot,closedBars:all.filter(b=>b.t<slot)}],slot,now,context414);
   if(s.state!=='MODEL_RUNNING'||s.history.length||(!s.pending.length&&!s.positions.length))break;
  }
  if(s.state!=='MODEL_RUNNING'||s.pending.length||s.positions.length)return {state:'UNRESOLVED_VARIANT'};
  const h=s.history[0];
  if(!h){out[id]={net:0,stress:0,admitted:false,reason:Object.keys(s.reasons)[0]??'NOT_ADMITTED'};continue;}
  // Keep the observed position's dollar exposure, capped to its planned
  // stop risk where available; never claim an increase in portfolio capital.
  const alternativeRisk=10000*d*(1-t.stop/h.entryPrice)+t.costBps;
  const n=finite(t.plannedRisk)&&t.plannedRisk>0?Math.min(t.notional,t.plannedRisk*10000/alternativeRisk):t.notional;
  const pnl=h.netBeforeFunding/h.notional*n;
  out[id]={net:pnl,stress:pnl-n*.001,admitted:true,reason:h.reason,entryAt:h.entryAt,exitAt:h.exitAt};
 }
 return {state:'MEASURED',out};
}
export function entryTotals398(rows,arms=ENTRY_ARMS398){
 const blank=()=>({opportunities:0,admitted:0,net:0,stress:0,baseline:0,baselineStress:0});
 const out=Object.fromEntries(Object.keys(arms).map(k=>[k,blank()]));
 for(const r of rows){
  if(r.state!=='MEASURED')continue;
  for(const [id,v] of Object.entries(r.out)){
   const a=out[id],b=r.out.BASE_30;a.opportunities++;a.admitted+=Number(v.admitted);a.net+=v.net;a.stress+=v.stress;a.baseline+=b.net;a.baselineStress+=b.stress;
  }
 }
 return out;
}
// #402: same existing #398 replay and #396 paper admission, not a new
// strategy engine. Compare timing jointly with exit on an identical path.
// The 8bps chase cap and net RR>=1 apply equally to every alternative;
// BASE_30 is the exact unchanged observed control, NOT a refitted baseline.
export const JOINT_WINDOW402=136;
const ENTRY_POLICIES402={FIRST_OBSERVABLE:{early:true},PLANNED:{},DELAY5:{delay:5},DELAY10:{delay:10},DELAY15:{delay:15},RETEST5:{retest:true}};
const EXIT_POLICIES402={H30:{h:30},H60:{h:60},H120:{h:120},TRAIL120:{h:120,exit:'TRAILING'}};
export const JOINT_ARMS402=Object.freeze({BASE_30:{},...Object.fromEntries(Object.entries(ENTRY_POLICIES402).flatMap(([entry,e])=>Object.entries(EXIT_POLICIES402).map(([exit,x])=>[entry+'_'+exit,Object.freeze({...e,...x,chase:8})])))});
export function replayJoint402(t,map){
 if(!pos(t?.plannedRisk))return {state:'RISK_UNAVAILABLE'};
 return replayRecordedEntry398(t,map,{arms:JOINT_ARMS402,window:JOINT_WINDOW402});
}
// Price-only historical counterpart of #414. Direct receipt history was
// not persisted on older fills, so the confirmation-only arm is NOT imputed.
export const QUALITY_ARMS414=Object.freeze({
 BASE_30:{},
 ROOM_DIRECT_H30:{h:30,chase:8,guard414:true},
 ROOM_COST_DIRECT_H30:{h:30,chase:20,minRoomR414:0,guard414:true},
 ROOM_COST_RETEST_H30:{h:30,retest:true,chase:8,minRoomR414:0,guard414:true},
 ROOM_COST_RETEST_MANAGED_H120:{h:120,retest:true,chase:8,minRoomR414:0,guard414:true,exit:'STRUCTURE_MANAGED'}
});
export function replayQuality414(t,map){
 if(!pos(t?.plannedRisk))return {state:'RISK_UNAVAILABLE'};
 return replayRecordedEntry398(t,map,{arms:QUALITY_ARMS414,window:JOINT_WINDOW402});
}
export function qualityTotals414(rows){return entryTotals398(rows,QUALITY_ARMS414);}
export function jointTotals402(rows){
 return entryTotals398(rows,JOINT_ARMS402);
}
// #401: same logged fill, exact original bracket parity, no invented missing
// outcomes. Comparative fixed paths; no account or funding claim.
export function replayRecordedExit401(t,bars){
 if(!MEMORY_SYMBOLS.includes(t?.symbol)||!['LONG','SHORT'].includes(t.direction)||t.executionPolicy397||t.arm!=='DELAY_0'||t.entryAt!==t.plannedEntryAt||!int(t.entryAt)||t.entryAt%M||![t.entryPrice,t.stop,t.target,t.exitPrice,t.notional].every(pos)||!finite(t.costBps)||t.costBps<0||!finite(t.netBeforeFunding))return {state:'PLAN_UNAVAILABLE'};
 if(!Array.isArray(bars)||bars.length<120||!bars.slice(0,120).every((b,i)=>valid(b,t.entryAt+i*M)))return {state:'MISSING_PATH'};
 const d=t.direction==='LONG'?1:-1,seed={d,first:t.entryAt,stop:t.stop,target:t.target,cost:t.costBps},a=bars.slice(0,120);
 const base=bracket(t,a,t.entryAt+30*M);
 if(!close(a[0].o,t.entryPrice)||!base||base.exitAt!==t.exitAt||base.reason!==t.reason||!close(base.exit,t.exitPrice)||!close(net(t,base),t.netBeforeFunding))return {state:'BASELINE_MISMATCH'};
 const outcomes={BASE_30:base,H60:bracket(t,a,t.entryAt+60*M),H120:bracket(t,a,t.entryAt+120*M),TRAIL_120:replayProfitExit(seed,a,'TRAILING',{horizon:120}),...Object.fromEntries(Object.keys(RECHECK_ARMS401).map(id=>[id,replayProfitExit(seed,a,id,{horizon:120})]))};
 if(Object.values(outcomes).some(v=>!v||!finite(v.exit)))return {state:'UNRESOLVED_VARIANT'};
 const out=Object.fromEntries(Object.entries(outcomes).map(([id,v])=>{const n=net(t,v);return [id,{net:n,stress:n-t.notional*.001,admitted:true,reason:v.reason,extended:!!v.extended}];}));
 return {state:'MEASURED',out};
}
export function exitTotals401(rows){
 const ids=['BASE_30','H60','H120','TRAIL_120',...Object.keys(RECHECK_ARMS401)],blank=()=>({opportunities:0,admitted:0,net:0,stress:0,baseline:0,baselineStress:0,extended:0});
 const out=Object.fromEntries(ids.map(k=>[k,blank()]));
 for(const r of rows.filter(x=>x.state==='MEASURED'))for(const id of ids){const v=r.out[id],b=r.out.BASE_30,z=out[id];z.opportunities++;z.admitted++;z.net+=v.net;z.stress+=v.stress;z.baseline+=b.net;z.baselineStress+=b.stress;z.extended+=Number(v.extended);}
 return out;
}
// Same exact fixed-fill prerequisite for the hourly and full-ledger studies.
export function fixedExitBaseline419(t,map){
 if(!t||t.executionPolicy397||!MEMORY_SYMBOLS.includes(t.symbol)||!['LONG','SHORT'].includes(t.direction)||!int(t.entryAt)||!pos(t.notional)||!finite(t.costBps)||t.costBps<0||!finite(t.netBeforeFunding))return {state:'ORIGINAL_PLAN_UNAVAILABLE'};
 const d=t.direction==='LONG'?1:-1,first=t.plannedEntryAt??(t.arm==='DELAY_0'?t.entryAt:null);
 if(!int(first)||first%M||t.entryAt%M||first>t.entryAt||t.entryAt-first>=30*M||![t.entryPrice,t.exitPrice,t.stop,t.target].every(pos)||d*(t.entryPrice-t.stop)<=0||d*(t.target-t.entryPrice)<=0)return {state:'ORIGINAL_PLAN_UNAVAILABLE'};
 const bars=Array.from({length:240},(_,i)=>map.get(t.entryAt+i*M));
 if(!bars.every((b,i)=>valid(b,t.entryAt+i*M)))return {state:'MISSING_OR_CONFLICTING_CANDLE'};
 if(!close(bars[0].o,t.entryPrice))return {state:'ENTRY_PRICE_MISMATCH'};
 const base=bracket(t,bars,first+30*M);
 if(!base||base.exitAt!==t.exitAt||base.reason!==t.reason||!close(base.exit,t.exitPrice)||!close(net(t,base),t.netBeforeFunding))return {state:'BASELINE_MISMATCH'};
 const outcomes={BASE_30:base,H60:bracket(t,bars,t.entryAt+60*M),H120:bracket(t,bars,t.entryAt+120*M),H240:bracket(t,bars,t.entryAt+240*M)};
 if(Object.values(outcomes).some(v=>!v))return {state:'UNRESOLVED_PATH'};
 return {state:'MEASURED',bars,outcomes};
}
export function replayFixedExit419(t,map){
 const x=fixedExitBaseline419(t,map);
 if(x.state!=='MEASURED')return x;
 const study=study395();record395(study,t,x.bars,x.outcomes);
 return {state:'MEASURED',totals:study.totals};
}
// Active EUR account only. Reproduce the recorded management before comparing
// identical fills without STRUCTURE. Never mutate the ledger or submit candidates.
function managedHour422(batch,range,now){
 if(!range||!int(now)||now<batch.slot||now-batch.slot>5*M)return null;
 const p=account422(batch.paper420);
 if(!p||p.slot!==batch.slot)return null;
 return p.history.filter(t=>t.arm===ARM422&&t.entryAt>=range.from&&t.entryAt<range.to);
}
function replayManaged422(batch,older,now){
 const range=matureHour375(batch),trades=managedHour422(batch,range,now);
 const out={...flags,policy:'closed-exit-replay-375-v1',source:'paper420',currency:'EUR',arm:ARM422,
  sourceSlot:batch.slot,range,state:'UNAVAILABLE',expected:trades?.length??0,matched:0,missing:0,mismatch:0,
  reasons:{},byDirection:{LONG:{},SHORT:{}},selectionEligible:false,
  notes:'Closed managed entries only. Fixed fills and costs before funding. Suppress only STRUCTURE, retain TP1, stops and trailing. Horizons in minutes from fill, close at cap. No portfolio simulation.'};
 if(!trades)return {...out,reason:'STALE_OR_UNRECONCILED_LEDGER'};
 if(!trades.length)return {...out,state:'NO_TRADES'};
 if(older?.slot!==range.archiveSlot||!Array.isArray(older.rows)||!Array.isArray(batch.rows))
  return {...out,missing:trades.length,reason:'HISTORICAL_SNAPSHOT_UNAVAILABLE'};
 const skip=(reason,key='missing')=>{out[key]++;out.reasons[reason]=(out.reasons[reason]??0)+1;};
 const maps=new Map();
 for(const t of trades){
  if(![t.entryPrice,t.stop,t.target,t.take1,t.exitPrice,t.effectiveExitPrice].every(pos)||
     t.entryAt%M||t.exitAt%M||t.exitAt>=t.entryAt+240*M){
   skip('INVALID_OR_OUTSIDE_WINDOW');continue;
  }
  if(!maps.has(t.symbol))maps.set(t.symbol,marketBars([older,batch],t.symbol));
  const map=maps.get(t.symbol),bars=Array.from({length:240},(_,i)=>map.get(t.entryAt+i*M));
  if(bars.some(b=>!b)){skip('MISSING_OR_CONFLICTING_CANDLE');continue;}
  const seed={d:t.direction==='LONG'?1:-1,entryPrice:t.entryPrice,stop:t.stop,activeStop:t.stop,
   take1:t.take1,target:t.target,cost:t.costBps,processedAt:t.entryAt};
  const base={...seed},v=manage422(base,bars);
  if(!close(bars[0].o,t.entryPrice)||v.reason!==t.reason||v.exitAt!==t.exitAt||
     (base.partialAt??null)!==(t.partialAt??null)||!close(v.exit,t.exitPrice)||
     !close(v.average,t.effectiveExitPrice)||!close(v.netBps*t.notional/10000,t.netBeforeFunding)){
   skip('LOG_MISMATCH','mismatch');continue;
  }
  out.matched++;
  const shadow={...seed},group=out.byDirection[t.direction];
  let result;
  for(let i=1;i<=240;i++){
   if(!result?.reason){
    result=manage422(shadow,[bars[i-1]]);
    shadow.levels422=[]; // Disable five-bar breaks only. Keep PROTECT_NEXT_OPEN.
   }
   if(![5,15,30,60,120,240].includes(i))continue;
   const a=group[i]??={n:0,baseline:0,net:0,stress:0,better:0,worse:0,structureN:0,structureDelta:0};
   const net=result.netBps*t.notional/10000,delta=net-t.netBeforeFunding;
   a.n++;a.baseline+=t.netBeforeFunding;a.net+=net;a.stress+=net-t.notional*.001;
   if(delta>1e-8)a.better++;if(delta< -1e-8)a.worse++;
   if(t.reason==='STRUCTURE'){a.structureN++;a.structureDelta+=delta;}
  }
 }
 return {...out,state:out.matched===out.expected?'COMPLETE_DIAGNOSTIC':out.matched?'PARTIAL_DIAGNOSTIC':'NO_MATCHED_TRADES'};
}
export function closedExitReplay375(batch,older,now){
 if(batch&&Object.hasOwn(batch,'paper420'))return replayManaged422(batch,older,now);
 const range=matureHour375(batch),l=ledger372(batch?.unifiedPilot);
 const result={...flags,policy:'closed-exit-replay-375-v1',state:'UNAVAILABLE',sourceSlot:batch?.slot??null,range,expected:0,matched:0,missing:0,mismatch:0,reasons:{},research395:study395(),variants:Object.fromEntries(['BASE_30','H60','H120','H240'].map(k=>[k,blank()])),notes:'Retrospective fixed actual paper entries and notional; baseline requires exact logged bracket parity. Original stops and targets retained. Longer exits start at actual fill. No new entries, capital overlap, funding, actual Maker fills or portfolio counterfactual. Hypothetical costs are all-in round trip, not verified fees. No nomination.'};
 if(!range||!l||l.asOf!==batch.slot||!int(now)||now<batch.slot||now-batch.slot>5*M)return {...result,reason:'STALE_OR_UNRECONCILED_LEDGER'};
 const allTrades=batch.unifiedPilot.history.filter(t=>t.entryAt>=range.from&&t.entryAt<range.to);
 const trades=allTrades.filter(t=>!t.executionPolicy397);
 const excluded=allTrades.length-trades.length;if(excluded)result.excludedManaged397=excluded;
 result.expected=trades.length;
 if(!trades.length)return {...result,state:'NO_TRADES'};
 if(older?.slot!==range.archiveSlot||!Array.isArray(older.rows)||!Array.isArray(batch.rows)){result.missing=trades.length;return {...result,reason:'HISTORICAL_SNAPSHOT_UNAVAILABLE'};}
 const maps=new Map(),entryRows=[],exitRows401=[],jointRows=[];
 // Deterministic bounded sample, chosen before looking at outcomes. This
 // reuses the already-loaded hourly archive without additional reads.
 const jointSample=new Set([...trades].filter(t=>t.arm==='DELAY_0'&&t.plannedEntryAt===t.entryAt&&pos(t.plannedRisk)).sort((a,b)=>a.entryAt-b.entryAt||String(a.id).localeCompare(String(b.id))).slice(0,4).map(t=>t.id));
 const inc=reason=>result.reasons[reason]=(result.reasons[reason]??0)+1;
 for(const t of trades){
  if(!maps.has(t.symbol))maps.set(t.symbol,marketBars([older,batch],t.symbol));
  const map=maps.get(t.symbol),fixed=fixedExitBaseline419(t,map);
  if(fixed.state!=='MEASURED'){if(['MISSING_OR_CONFLICTING_CANDLE','UNRESOLVED_PATH'].includes(fixed.state))result.missing++;else result.mismatch++;inc(fixed.state);continue;}
  const {bars,outcomes}=fixed;
  result.matched++;
  record395(result.research395,t,bars,outcomes);
  entryRows.push({direction:t.direction,...replayRecordedEntry398(t,map)});
  exitRows401.push({direction:t.direction,...replayRecordedExit401(t,bars)});
  if(jointSample.has(t.id))jointRows.push({symbol:t.symbol,direction:t.direction,...replayJoint402(t,map)});
  for(const [key,v] of Object.entries(outcomes)){
   const z=result.variants[key],n=net(t,v),gross=net(t,v,0);
   z.n++;z.netBeforeFundingUSD+=n;z.stressBeforeFundingUSD+=n-t.notional*.001;z.modeledCostUSD+=t.notional*t.costBps/10000;z.grossUSD+=gross;z.wins+=Number(n>0);z.reasons[v.reason]=(z.reasons[v.reason]??0)+1;
   for(const a of z.feeSensitivity){a.netUSD+=net(t,v,a.hypotheticalAllInCostBps);a.stressNetUSD+=net(t,v,a.hypotheticalAllInCostBps+10);}
  }
 }
 finish395(result.research395);
 result.entryReplay398={state:'RETROSPECTIVE_ONLY',matched:entryRows.filter(r=>r.state==='MEASURED').length,excluded:entryRows.filter(r=>r.state!=='MEASURED').length,byDirection:Object.fromEntries(['LONG','SHORT'].map(d=>[d,entryTotals398(entryRows.filter(r=>r.direction===d))])),notTrade:true,ordersSent:0,automaticPromotion:false};
 result.adaptive401={state:'RETROSPECTIVE_ONLY',matched:exitRows401.filter(r=>r.state==='MEASURED').length,excluded:exitRows401.filter(r=>r.state!=='MEASURED').length,byDirection:Object.fromEntries(['LONG','SHORT'].map(d=>[d,exitTotals401(exitRows401.filter(r=>r.direction===d))])),notTrade:true,ordersSent:0,automaticPromotion:false,fundingVerified:false};
 // Compact sparse per-instrument reports; absence is no measured sample.
 const joint={state:'RETROSPECTIVE_ONLY',sampled:jointSample.size,matched:jointRows.filter(r=>r.state==='MEASURED').length,notTrade:true,ordersSent:0,automaticPromotion:false,fundingVerified:false,selectionEligible:false,arms:Object.keys(JOINT_ARMS402),fields:['opportunities','admitted','net','stress','baseline','baselineStress'],byInstrumentDirection:{}};
 for(const r of jointRows){const k=r.symbol+'/'+r.direction;if(r.state==='MEASURED')joint.byInstrumentDirection[k]??=[];}
 for(const k of Object.keys(joint.byInstrumentDirection)){
  const a=jointTotals402(jointRows.filter(r=>r.symbol+'/'+r.direction===k));
  joint.byInstrumentDirection[k]=joint.arms.map(id=>joint.fields.map(f=>Number(a[id][f].toFixed(8))));
 }
 // Preserve the established 64KiB hourly report contract.
 result.joint402=Buffer.byteLength(JSON.stringify(result))+Buffer.byteLength(JSON.stringify(joint))<60000?joint:{state:'REPORT_SIZE_LIMIT',sampled:jointSample.size,notTrade:true,ordersSent:0,automaticPromotion:false};
 return {...result,state:result.matched===result.expected?'COMPLETE_DIAGNOSTIC':result.matched?'PARTIAL_DIAGNOSTIC':'NO_MATCHED_TRADES'};
}
// At most one extra private snapshot read in the existing authenticated hourly cron.
// No retries or new schedule; skip a slow read rather than delay the ASTRA review.
export async function runClosedExitReplay375(batch,now,readBatch){
 const range=matureHour375(batch),l=ledger372(batch?.unifiedPilot);
 const needed=batch&&Object.hasOwn(batch,'paper420')?managedHour422(batch,range,now)?.length:
  range&&l&&l.asOf===batch.slot&&int(now)&&now>=batch.slot&&now-batch.slot<=5*M&&batch.unifiedPilot.history.some(t=>t.entryAt>=range.from&&t.entryAt<range.to);
 if(!needed)return closedExitReplay375(batch,null,now);
 let timer;
 try{
  const older=await Promise.race([Promise.resolve().then(()=>readBatch(range.archiveSlot)),new Promise(resolve=>{timer=setTimeout(()=>resolve(null),4000);})]);
  return closedExitReplay375(batch,older,now);
 }catch{return closedExitReplay375(batch,null,now);}
 finally{clearTimeout(timer);}
}



// Retrospective only. The final day has already been inspected; never promote from this screen.
export function paired425(trades,batches){
 const maps=new Map(),cut=Date.UTC(2026,11,25),groups={};
 const out={...flags,currency:'EUR',expected:trades.length,matched:0,legacy:0,missing:0,mismatch:0,shortPath:0,crossing:0,groups,cut,independentValidation:false,selectionEligible:false};
 for(const t of trades){
  if(!maps.has(t.symbol))maps.set(t.symbol,marketBars(batches,t.symbol));
  const map=maps.get(t.symbol),bars=[];
  for(let i=0;i<240;i++){const b=map.get(t.entryAt+i*M);if(!b)break;bars.push(b);}
  if(!bars.length||bars.at(-1).t+M<t.exitAt){out.missing++;continue;}
  const d=t.direction==='LONG'?1:-1,managed=t.arm===ARM422;
  const seed={d,entryPrice:t.entryPrice,stop:t.stop,activeStop:t.stop,take1:t.take1,target:t.target,cost:t.costBps,processedAt:t.entryAt};
  const base={...seed},v=managed?manage422(base,bars):bracket(t,bars,t.entryAt+t.horizon*M);
  if(!close(bars[0].o,t.entryPrice)||v?.reason!==t.reason||v.exitAt!==t.exitAt||!close(v.exit,t.exitPrice)||
     (base.partialAt??null)!==(t.partialAt??null)||!close(managed?v.netBps*t.notional/10000:net(t,v),t.netBeforeFunding)){
   out.mismatch++;continue;
  }
  out.matched++;
  if(!managed){out.legacy++;continue;}
  if(bars.length<240){out.shortPath++;continue;}
  if(t.entryAt<cut&&t.entryAt+240*M>cut){out.crossing++;continue;}
  const g=groups[(t.entryAt<cut?'early':'late')+t.direction]??={};
  function record(k,value){
   const a=g[k]??={n:0,fills:0,wins:0,net:0,stress:0,baseline:0,structureDelta:0};
   a.n++;a.baseline+=t.netBeforeFunding;
   if(value==null)return;
   a.fills++;a.net+=value;a.stress+=value-t.notional*t.costBps/20000;
   if(value>0)a.wins++;
   if(t.reason==='STRUCTURE')a.structureDelta+=value-t.netBeforeFunding;
  }
  record('logged',t.netBeforeFunding);
  for(const delay of [5,10,15]){
   const prior=bars.slice(0,delay),e=bars[delay].o;
   const valid=prior.every(b=>d*((d===1?b.l:b.h)-t.stop)>0&&d*((d===1?b.h:b.l)-t.take1)<0)
    &&d*(e-t.stop)>0&&d*(e-t.take1)<0&&d*(e/t.plannedLevel-1)<=.0008;
   const confirmed=prior.slice(-2).every(b=>d*(b.c-b.o)>0)&&d*(prior.at(-1).c-t.plannedLevel)>=0;
   const result=valid?manage422({...seed,entryPrice:e,processedAt:bars[delay].t},bars.slice(delay,delay+120)).netBps*t.notional/10000:null;
   record('delay'+delay,result);record('reclaim'+delay,confirmed?result:null);
  }
  const shadow={...seed};let r;
  for(let i=1;i<=240;i++){
   if(!r?.reason){r=manage422(shadow,[bars[i-1]]);shadow.levels422=[];}
   if([5,15,30,60,120,240].includes(i))record('hold'+i,r.netBps*t.notional/10000);
  }
 }
 return out;
}
