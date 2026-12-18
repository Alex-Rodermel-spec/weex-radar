// #375 read-only closed-ledger exit diagnostic. No trading, market requests or state changes.
import {ledger372} from './financial-reporting-372.mjs';
import {MEMORY_SYMBOLS} from '../memory-universe.mjs';
import {evaluateExitPath} from './scenario-timing-exit.mjs';
import {compareScenarioExits} from './scenario-exit-research.mjs';
import {replayProfitExit,replayTargetExtension,replayPartial1R395} from './scenario-profit-capture.mjs';
const M=60000,H=60*M,finite=Number.isFinite,int=Number.isSafeInteger,pos=x=>finite(x)&&x>0;
const flags={notTrade:true,ordersSent:0,automaticPromotion:false,changesPortfolio:false,actualFillsVerified:false,fundingVerified:false,actualCostsVerified:false,portfolioVerified:false};
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
export function matureHour375(batch){
 if(!int(batch?.slot)||batch.slot%M)return null;
 const to=Math.floor((batch.slot-240*M)/H)*H;
 return {from:to-H,to,archiveSlot:to+120*M};
}
function marketBars(batches,symbol){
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
export function closedExitReplay375(batch,older,now){
 const range=matureHour375(batch),l=ledger372(batch?.unifiedPilot);
 const result={...flags,policy:'closed-exit-replay-375-v1',state:'UNAVAILABLE',sourceSlot:batch?.slot??null,range,expected:0,matched:0,missing:0,mismatch:0,reasons:{},research395:study395(),variants:Object.fromEntries(['BASE_30','H60','H120','H240'].map(k=>[k,blank()])),notes:'Retrospective fixed actual paper entries and notional; baseline requires exact logged bracket parity. Original stops and targets retained. Longer exits start at actual fill. No new entries, capital overlap, funding, actual Maker fills or portfolio counterfactual. Hypothetical costs are all-in round trip, not verified fees. No nomination.'};
 if(!range||!l||l.asOf!==batch.slot||!int(now)||now<batch.slot||now-batch.slot>5*M)return {...result,reason:'STALE_OR_UNRECONCILED_LEDGER'};
 const allTrades=batch.unifiedPilot.history.filter(t=>t.entryAt>=range.from&&t.entryAt<range.to);
 const trades=allTrades.filter(t=>!t.executionPolicy397);
 const excluded=allTrades.length-trades.length;if(excluded)result.excludedManaged397=excluded;
 result.expected=trades.length;
 if(!trades.length)return {...result,state:'NO_TRADES'};
 if(older?.slot!==range.archiveSlot||!Array.isArray(older.rows)||!Array.isArray(batch.rows)){result.missing=trades.length;return {...result,reason:'HISTORICAL_SNAPSHOT_UNAVAILABLE'};}
 const maps=new Map();
 const inc=reason=>result.reasons[reason]=(result.reasons[reason]??0)+1;
 for(const t of trades){
  const d=t.direction==='LONG'?1:-1;
  const first=t.plannedEntryAt??(t.arm==='DELAY_0'?t.entryAt:null);
  if(!int(first)||first%M||t.entryAt%M||first>t.entryAt||t.entryAt-first>=30*M||![t.entryPrice,t.exitPrice,t.stop,t.target].every(pos)||d*(t.entryPrice-t.stop)<=0||d*(t.target-t.entryPrice)<=0){result.mismatch++;inc('ORIGINAL_PLAN_UNAVAILABLE');continue;}
  if(!maps.has(t.symbol))maps.set(t.symbol,marketBars([older,batch],t.symbol));
  const map=maps.get(t.symbol),bars=Array.from({length:240},(_,i)=>map.get(t.entryAt+i*M));
  if(!bars.every((b,i)=>valid(b,t.entryAt+i*M))){result.missing++;inc('MISSING_OR_CONFLICTING_CANDLE');continue;}
  if(!close(bars[0].o,t.entryPrice)){result.mismatch++;inc('ENTRY_PRICE_MISMATCH');continue;}
  const base=bracket(t,bars,first+30*M);
  if(!base||base.exitAt!==t.exitAt||base.reason!==t.reason||!close(base.exit,t.exitPrice)||!close(net(t,base),t.netBeforeFunding)){result.mismatch++;inc('BASELINE_MISMATCH');continue;}
  const outcomes={BASE_30:base,H60:bracket(t,bars,t.entryAt+60*M),H120:bracket(t,bars,t.entryAt+120*M),H240:bracket(t,bars,t.entryAt+240*M)};
  if(Object.values(outcomes).some(v=>!v)){result.missing++;inc('UNRESOLVED_PATH');continue;}
  result.matched++;
  record395(result.research395,t,bars,outcomes);
  for(const [key,v] of Object.entries(outcomes)){
   const z=result.variants[key],n=net(t,v),gross=net(t,v,0);
   z.n++;z.netBeforeFundingUSD+=n;z.stressBeforeFundingUSD+=n-t.notional*.001;z.modeledCostUSD+=t.notional*t.costBps/10000;z.grossUSD+=gross;z.wins+=Number(n>0);z.reasons[v.reason]=(z.reasons[v.reason]??0)+1;
   for(const a of z.feeSensitivity){a.netUSD+=net(t,v,a.hypotheticalAllInCostBps);a.stressNetUSD+=net(t,v,a.hypotheticalAllInCostBps+10);}
  }
 }
 finish395(result.research395);
 return {...result,state:result.matched===result.expected?'COMPLETE_DIAGNOSTIC':result.matched?'PARTIAL_DIAGNOSTIC':'NO_MATCHED_TRADES'};
}
// At most one extra private snapshot read in the existing authenticated hourly cron.
// No retries or new schedule; skip a slow read rather than delay the ASTRA review.
export async function runClosedExitReplay375(batch,now,readBatch){
 const range=matureHour375(batch),l=ledger372(batch?.unifiedPilot);
 if(!range||!l||l.asOf!==batch.slot||!int(now)||now<batch.slot||now-batch.slot>5*M||!batch.unifiedPilot.history.some(t=>t.entryAt>=range.from&&t.entryAt<range.to))return closedExitReplay375(batch,null,now);
 let timer;
 try{
  const older=await Promise.race([Promise.resolve().then(()=>readBatch(range.archiveSlot)),new Promise(resolve=>{timer=setTimeout(()=>resolve(null),4000);})]);
  return closedExitReplay375(batch,older,now);
 }catch{return closedExitReplay375(batch,null,now);}
 finally{clearTimeout(timer);}
}

