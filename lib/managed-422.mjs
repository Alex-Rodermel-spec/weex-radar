import {BASE_POLICY426,policy426,validSpec426} from './managed-policy-426.mjs';
import {origin426} from './opportunity-provenance-426.mjs';
// #422 virtual only. No external actions. Sources are closed minute bars.
const M=60000, finite=Number.isFinite;
export const ARM422='MANAGED_422';
export function gate422(s,p,entry,prior,spec=policy426(BASE_POLICY426)){
 const d=p.d, bad=reason=>({reason});
 if(!validSpec426(spec))return bad('UNKNOWN_POLICY');
 if(!finite(entry)||entry<=0||!prior.length)return bad('PRICE_MISSING');
 if(d*(entry-p.stop)<=0)return bad('OPEN_BEYOND_STOP');
 if(d*(entry-p.take1)>=0)return bad('OPEN_BEYOND_TP1');
 const last=prior.at(-1),chase=10000*d*(entry/p.level-1);
 if(chase>8)return bad('CHASE_ABOVE_8BPS');
 // A better price requires a closed candle turning in the trade direction.
 const turning=d*(last.c-last.o)>0, reclaim=d*(last.c-p.level)>=0;
 if(spec.requireReclaim&&!(reclaim&&turning))return bad('RECLAIM_REQUIRED');
 if(!reclaim&&!turning)return bad('RETEST_UNCONFIRMED');
 if(chase<0&&!turning)return bad('RETEST_UNCONFIRMED');
 const stopBps=10000*d*(1-p.stop/entry),cost=p.cost;
 const first=10000*d*(p.take1/entry-1),reward=10000*d*(p.target/entry-1);
 if(first<=cost+10)return bad('TP1_BELOW_STRESS_COST');
 const riskBps=stopBps+cost+10;
 if((first+reward)/2-cost<riskBps)return bad('LOW_WEIGHTED_NET_RR');
 const used=s.positions.reduce((n,x)=>n+x.reserved,0),risk=s.positions.reduce((n,x)=>n+x.plannedRisk,0);
 const left=(s.balance*.005-risk)/2;
 if(50*riskBps/10000>s.balance*.001)return bad('STOP_RISK_AT_X1');
 if(50*riskBps/10000>left)return bad('PORTFOLIO_RISK');
 const prev=s.history.findLast(h=>h.symbol===p.symbol&&h.exitAt<=p.observedAt);
 const reversal=prev&&prev.direction!==(d===1?'LONG':'SHORT')&&p.observedAt-prev.exitAt<=120*M;
 const retest=chase<0||p.retry422||prior.some(b=>d*((d===1?b.l:b.h)-p.level)<=0);
 if(reversal&&!(turning&&reclaim))return bad('REVERSAL_UNCONFIRMED');
 const mode=reversal?'REVERSAL':retest?'RETEST':'BREAKOUT';
 for(let leverage=20;leverage>=1;leverage--){
  const notional=50*leverage,plannedRisk=notional*riskBps/10000,reserved=50+notional*(cost+10)/10000;
  if(plannedRisk<=Math.min(s.balance*.001,left)&&reserved<=s.balance-used&&riskBps<5000/leverage)
   return {size:{margin:50,leverage,notional,plannedRisk,reserved,mode,chase,activeStop:p.stop,processedAt:p.scheduledAt}};
 }
 return bad('FREE_MARGIN');
}
// Incremental state survives candle-window rollover. New stops apply from the next candle.
export function manage422(p,bars,spec=policy426(BASE_POLICY426)){
 if(!validSpec426(spec))throw Error('UNKNOWN_POLICY');
 const d=p.d,e=p.entryPrice,hit=(x,y)=>d*(x-y)>=0;
 const result=(exit,reason,exitAt)=>{
  const average=p.partialAt?(p.take1+exit)/2:exit;
  return {status:reason?'MEASURED':'ACTIVE',entry:e,exit,exitAt,reason,average,netBps:10000*d*(average/e-1)-p.cost};
 };
 for(const b of bars){
  if(b.t!==p.processedAt)throw Error('NONCONTIGUOUS_PATH');
  const sl=p.activeStop,loss=p.partialAt?'PROTECTED_STOP':'STOP';
  if(hit(sl,b.o))return result(b.o,'STOP_GAP',b.t);
  if(p.structureExit)return result(b.o,p.structureExit,b.t);
  const adverse=d===1?b.l:b.h,fav=d===1?b.h:b.l;
  // Known opening fills precede unknown intrabar order; ambiguous bars stop first.
  if(!p.partialAt&&hit(b.o,p.take1))p.partialAt=b.t;
  if(hit(b.o,p.target))return result(p.target,'TARGET',b.t);
  if(hit(sl,adverse))return result(sl,loss,b.t+M);
  if(!p.partialAt&&hit(fav,p.take1))p.partialAt=b.t+M;
  if(hit(fav,p.target))return result(p.target,'TARGET',b.t+M);
  if(p.partialAt){
   const be=e*(1+d*(p.cost+10)/10000),trail=b.c-d*Math.abs(e-p.stop);
   const next=d*Math.max(d*sl,d*be,d*trail);
   if(hit(next,b.c))p.structureExit='PROTECT_NEXT_OPEN';
   else p.activeStop=next;
  }
  const levels=p.levels422??=[];
  if(levels.length===5&&d*b.c<Math.min(...levels))p.break422??=Math.min(...levels);
  else if(p.break422!=null&&d*b.c>=p.break422)p.break422=null;
  if(spec.structureExit&&p.break422!=null&&p.firstBreak422&&d*b.c<p.break422)p.structureExit='STRUCTURE';
  p.firstBreak422=p.break422!=null;
  levels.push(d*adverse);if(levels.length>5)levels.shift();
  p.processedAt=b.t+M;
 }
 return result(bars.at(-1).c,null,null);
}
export function rejected422(s,p,reason,slot){
 const log=s.rejected422??=[];
 log.push({id:p.id,...origin426(p),symbol:p.symbol,direction:p.d===1?'LONG':'SHORT',...(p.policyId?{policyId:p.policyId}:{}),reason,at:slot,level:p.level,scheduledAt:p.scheduledAt});
 if(log.length>500){log.shift();s.evicted422=(s.evicted422??0)+1;}
}
// Post-rejection movement from the first subsequently observable minute.
// Never feeds trading decisions. No claim that these fills were attainable.
export function observe422(s,bars,slot){
 for(const x of s.rejected422??[]){
  if(x.done||slot<=x.at+M)continue;
  const from=x.until??x.at+M,to=Math.min(slot,x.at+31*M),m=bars(x.symbol);
  for(let t=from;t<to;t+=M){
   const b=m.get(t);
   if(!b||![b.o,b.h,b.l,b.c].every(n=>finite(n)&&n>0)||b.h<Math.max(b.o,b.c,b.l)||b.l>Math.min(b.o,b.c,b.h)){x.done='GAP';break;}
   x.anchor??=b.o;
   const d=x.direction==='LONG'?1:-1;
   x.mfe=Math.max(x.mfe??0,10000*d*((d===1?b.h:b.l)/x.anchor-1));
   x.mae=Math.max(x.mae??0,10000*d*(1-(d===1?b.l:b.h)/x.anchor));
   x.until=t+M;
  }
  if(!x.done&&to===x.at+31*M)x.done='OBSERVED';
 }
}
