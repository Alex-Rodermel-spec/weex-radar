// Matched SMART SCENARIO exit research, independent of the pilot and entry selection.
const M=60000,H=30,POLICY='scenario-profit-capture-v1';
export const PROFIT_ARMS=['ORIGINAL','PROFIT_LOCK','SMART_EXIT','TRAILING'];
const pos=x=>Number.isFinite(x)&&x>0;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
export function replayProfitExit(p,bars,arm){
 const {d,first,stop,target,cost}=p??{};
 if(!PROFIT_ARMS.includes(arm)||![1,-1].includes(d)||!Number.isSafeInteger(first)||first%M||![stop,target].every(pos)||!Number.isFinite(cost)||cost<0||!Array.isArray(bars)||bars.length!==H||!bars.every((b,i)=>valid(b,first+i*M)))return null;
 const entry=bars[0].o;
 if(d*(entry-stop)<=0||d*(target-entry)<=0)return null;
 const net=price=>10000*d*(price/entry-1)-cost;
 let activeStop=stop,peak=-Infinity,peakAt=null,adverseCloses=0,pendingExit=false;
 const out=(exit,exitAt,reason)=>({entry,exit,exitAt,reason,netBps:net(exit),peakCloseNetBps:Number.isFinite(peak)?peak:null,peakAt});
 for(let i=0;i<H;i++){
  const b=bars[i],adverse=d===1?b.l:b.h,favorable=d===1?b.h:b.l;
  // Same gap and ambiguous intrabar ordering as original: stop before target.
  if(d*(b.o-activeStop)<=0)return out(b.o,b.t,'STOP_GAP');
  if(d*(b.o-target)>=0)return out(target,b.t,'TARGET');
  if(pendingExit)return out(b.o,b.t,'REVERSAL_NEXT_OPEN');
  if(d*(adverse-activeStop)<=0)return out(activeStop,b.t+M,activeStop===stop?'STOP':'PROTECTED_STOP');
  if(d*(favorable-target)>=0)return out(target,b.t+M,'TARGET');
  if(i===H-1)return out(b.c,b.t+M,'TIME');
  const n=net(b.c);if(n>peak){peak=n;peakAt=b.t+M;}
  adverseCloses=d*(b.c-(i?bars[i-1].c:entry))<0?adverseCloses+1:0;
  // Predetermined research thresholds, not optimized from historical winners.
  // Stop changes take effect only on the following bar.
  if(peak>=10&&(arm==='PROFIT_LOCK'||arm==='TRAILING')){
   const floor=arm==='PROFIT_LOCK'?5:peak/2;
   const candidate=entry*(1+d*(cost+floor)/10000);
   if(d*(candidate-activeStop)>0&&d*(target-candidate)>0&&d*(b.c-candidate)>0)activeStop=candidate;
  }
  if(arm==='SMART_EXIT'&&peak>=10&&adverseCloses>=2&&peak-n>=5)pendingExit=true;
 }
 return null;
}
const blank=()=>({n:0,wins:0,sum:0,stress:0,lift:0,better:0,worse:0,protected:0,positiveToLoss:0,giveback:0,peakObserved:0});
export function createProfitCapture(now){return {policy:POLICY,since:now,expected:0,skipped:0,unknown:0,missing:0,mismatch:0,cohorts:{},recent:[]};}
export function recordProfitCapture(s,p,bars,result){
 s.expected++;
 if(!result){s.missing++;return;}
 if(!result.BASE){s.unknown++;return;}
 if(result.BASE.skipped){s.skipped++;return;}
 const base=result.BASE,results=Object.fromEntries(PROFIT_ARMS.map(k=>[k,replayProfitExit(p,bars,k)])),original=results.ORIGINAL;
 if(!original||Math.abs(original.netBps-base.netBps)>1e-8||original.exitAt!==base.exitAt||original.reason!==base.reason||PROFIT_ARMS.some(k=>!results[k])){s.mismatch++;return;}
 const group=s.cohorts[p.key]??={};
 for(const k of PROFIT_ARMS){
  const v=results[k],z=group[k]??=blank(),delta=v.netBps-original.netBps;
  z.n++;z.wins+=Number(v.netBps>0);z.sum+=v.netBps;z.stress+=v.netBps-10;z.lift+=delta;z.better+=Number(delta>1e-8);z.worse+=Number(delta< -1e-8);z.protected+=Number(v.reason==='PROTECTED_STOP'||v.reason==='REVERSAL_NEXT_OPEN');
  if(v.peakCloseNetBps!==null){z.peakObserved++;z.giveback+=Math.max(0,v.peakCloseNetBps-v.netBps);z.positiveToLoss+=Number(v.peakCloseNetBps>0&&v.netBps<0);}
 }
 s.recent.push({id:p.id,key:p.key,first:p.first,cost:p.cost,results});if(s.recent.length>12)s.recent.shift();
}
export function profitCaptureView(s,pending){
 if(s?.policy!==POLICY)return null;
 return {...s,pending,cohorts:Object.entries(s.cohorts).map(([key,z])=>({key,arms:Object.entries(z).map(([arm,a])=>({arm,...a,meanNetBps:a.n?a.sum/a.n:null,meanStressBps:a.n?a.stress/a.n:null,meanLiftBps:a.n?a.lift/a.n:null,meanGivebackBps:a.peakObserved?a.giveback/a.peakObserved:null}))})),notTrade:true,automaticPromotion:false,ordersSent:0,notes:'New forward SMART entries only, identical 30m bracket and entry across arms. Original replay must match existing result. LOCK activates at +10bps net closed profit, protects +5bps; TRAILING protects half of confirmed peak after same activation; SMART EXIT after +10bps net peak, two adverse closes and >=5bps giveback, next open. Gap and stop-first rules retained. Peaks measured only on fully closed bars before exit, no hindsight fills. Extra 10bps stress; no actual fees/fills, balances or alerts changed.'};
}
