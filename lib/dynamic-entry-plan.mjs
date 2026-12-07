// Conditional 5m research plan. Frozen within each closed 5m anchor.
// Not a signal, probability, execution price, or calibrated entry timer.
import {aggregateClosed} from './memory-mtf.mjs';
const M=60000,F=5*M,COST=26;
const pos=x=>Number.isFinite(x)&&x>0;
const dir=x=>x===1||x===-1;
export function dynamicEntryPlan(row,now){
 const base={policy:'dynamic-entry-plan-v1',state:'UNAVAILABLE',notTrade:true,tradeReady:false,ordersSent:0};
 if(!row||!Number.isSafeInteger(row.at)||row.at>now||now-row.at>180000||!Number.isSafeInteger(row.live?.time)||row.live.time>row.at||row.at-row.live.time>=M)return {...base,reason:'STALE_OR_MISSING_DATA'};
 const at=row.live.time,anchor=Math.floor(at/F)*F,frames=row.mtf?.frames??{};
 const fresh=(n)=>frames[n]?.end===Math.floor(at/(n*M))*n*M?frames[n].dir:null;
 const five=fresh(5),fifteen=fresh(15),d=dir(five)?five:dir(fifteen)?fifteen:0;
 if(!d)return {...base,state:'NO_DIRECTION',reason:'NO_CLOSED_5M_OR_15M_BIAS'};
 const bars=aggregateClosed(row.closedBars,1,5,at,4);
 if(!bars)return {...base,reason:'MISSING_CLOSED_5M_BARS'};
 const last=bars.at(-1),range=bars.reduce((s,b)=>s+b.h-b.l,0)/bars.length;
 if(!pos(range))return {...base,reason:'NO_RANGE'};
 // Price trigger and invalidation are derived from already completed candles.
 const entry=d===1?last.h:last.l;
 const stop=d===1?Math.min(...bars.slice(-3).map(b=>b.l))-.1*range:Math.max(...bars.slice(-3).map(b=>b.h))+.1*range;
 const risk=d*(entry-stop),take1=entry+d*risk,take2=entry+d*2*risk;
 if(![entry,stop,take1,take2,risk].every(pos))return {...base,reason:'INVALID_PRICE_LEVELS'};
 const seen=Array.isArray(row.closedBars)?row.closedBars.filter(b=>b.t>=anchor&&b.t<at):[];
 if(seen.length!==(at-anchor)/M||seen.some((b,i)=>b.t!==anchor+i*M||![b.o,b.h,b.l,b.c].every(pos)||b.h<Math.max(b.o,b.c,b.l)||b.l>Math.min(b.o,b.c,b.h)))return {...base,reason:'MISSING_MINUTE_PATH'};
 let state='WAIT_TRIGGER',reason='WAIT_CLOSED_1M_CROSS',triggerAt=null;
 for(const b of seen){
  if(d*( (d===1?b.l:b.h)-stop)<=0){state='INVALIDATED';reason='STOP_TOUCHED_IN_OBSERVATION';break}
  if(state==='TRIGGER_OBSERVED'){
   if(d*((d===1?b.h:b.l)-take1)>=0){state='MOVE_ALREADY_EXTENDED';reason='FIRST_TARGET_TOUCHED';break}
   if(d*(b.c-entry)<0){state='RECLAIM_LOST';reason='CLOSED_BACK_INSIDE';break}
  }else if(d*(b.c-entry)>0){
   if(d*(b.o-entry)>0||d*((d===1?b.h:b.l)-take1)>=0){state='MOVE_ALREADY_EXTENDED';reason='GAP_OR_TARGET_IN_TRIGGER_BAR';break}
   state='TRIGGER_OBSERVED';reason='CLOSED_CROSS_NOT_EXECUTION';triggerAt=b.t+M;
  }
 }
 const cost=entry*COST/10000,netRR1=(risk-cost)/(risk+cost),netRR2=(2*risk-cost)/(risk+cost);
 const context={five,fifteen,higher:fresh(60),pressure:frames[5]?.buyShare??null,conflict:dir(five)&&dir(fifteen)&&five!==fifteen,session:row.sessionPreference??'UNKNOWN'};
 return {...base,state,reason,direction:d===1?'LONG':'SHORT',anchor,observedAt:row.at,expiresAt:anchor+F+M,nextCheckAt:at+M,triggerAt,entry,stop,take1,take2,netRR1,netRR2,costBps:COST,costWarning:netRR1<=0||netRR2<1,context,priceReference:last.c};
}
