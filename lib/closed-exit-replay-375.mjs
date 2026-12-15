// #375 read-only closed-ledger exit diagnostic. No trading, market requests or state changes.
import {ledger372} from './financial-reporting-372.mjs';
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
   else{const a=map.get(b.t);if(!a||['o','h','l','c'].some(k=>a[k]!==b[k]))map.set(b.t,null);}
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
export function closedExitReplay375(batch,older,now){
 const range=matureHour375(batch),l=ledger372(batch?.unifiedPilot);
 const result={...flags,policy:'closed-exit-replay-375-v1',state:'UNAVAILABLE',sourceSlot:batch?.slot??null,range,expected:0,matched:0,missing:0,mismatch:0,reasons:{},variants:Object.fromEntries(['BASE_30','H60','H120','H240'].map(k=>[k,blank()])),notes:'Retrospective fixed actual paper entries and notional; baseline requires exact logged bracket parity. Original stops and targets retained. Longer exits start at actual fill. No new entries, capital overlap, funding, actual Maker fills or portfolio counterfactual. Hypothetical costs are all-in round trip, not verified fees. No nomination.'};
 if(!range||!l||l.asOf!==batch.slot||!int(now)||now<batch.slot||now-batch.slot>5*M)return {...result,reason:'STALE_OR_UNRECONCILED_LEDGER'};
 const trades=batch.unifiedPilot.history.filter(t=>t.entryAt>=range.from&&t.entryAt<range.to);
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
  for(const [key,v] of Object.entries(outcomes)){
   const z=result.variants[key],n=net(t,v),gross=net(t,v,0);
   z.n++;z.netBeforeFundingUSD+=n;z.stressBeforeFundingUSD+=n-t.notional*.001;z.modeledCostUSD+=t.notional*t.costBps/10000;z.grossUSD+=gross;z.wins+=Number(n>0);z.reasons[v.reason]=(z.reasons[v.reason]??0)+1;
   for(const a of z.feeSensitivity){a.netUSD+=net(t,v,a.hypotheticalAllInCostBps);a.stressNetUSD+=net(t,v,a.hypotheticalAllInCostBps+10);}
  }
 }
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
