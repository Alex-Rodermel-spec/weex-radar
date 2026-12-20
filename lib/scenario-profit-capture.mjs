// Matched SMART SCENARIO exit research, independent of the pilot and entry selection.
const M=60000,H=30,POLICY='scenario-profit-capture-v1';
export const PROFIT_ARMS=['ORIGINAL','PROFIT_LOCK','SMART_EXIT','TRAILING'];
// Separate frozen research catalog: do not expand old accumulated cohorts.
export const RECHECK_ARMS401=Object.freeze({RECHECK10_120:10,RECHECK20_120:20,RECHECK40_120:40});
const pos=x=>Number.isFinite(x)&&x>0;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
export function replayProfitExit(p,bars,arm,{horizon=H,allowActive=false}={}){
 const {d,first,stop,target,cost}=p??{},recheck=Object.hasOwn(RECHECK_ARMS401,arm);
 if(![30,60,120,240].includes(horizon)||(!PROFIT_ARMS.includes(arm)&&!recheck)||(recheck&&horizon!==120)||![1,-1].includes(d)||!Number.isSafeInteger(first)||first%M||![stop,target].every(pos)||!Number.isFinite(cost)||cost<0||!Array.isArray(bars)||(allowActive?bars.length<1||bars.length>horizon:bars.length!==horizon)||!bars.every((b,i)=>valid(b,first+i*M)))return null;
 const entry=bars[0].o;
 if(d*(entry-stop)<=0||d*(target-entry)<=0)return null;
 const net=price=>10000*d*(price/entry-1)-cost;
 let activeStop=stop,peak=-Infinity,peakAt=null,adverseCloses=0,pendingExit=false,extended=false;
 const out=(exit,exitAt,reason)=>({entry,exit,exitAt,reason,netBps:net(exit),peakCloseNetBps:Number.isFinite(peak)?peak:null,peakAt,...(recheck?{extended}: {})});
 for(let i=0;i<bars.length;i++){
  const b=bars[i],adverse=d===1?b.l:b.h,favorable=d===1?b.h:b.l;
  // Same gap and ambiguous intrabar ordering as original: stop before target.
  if(d*(b.o-activeStop)<=0)return out(b.o,b.t,'STOP_GAP');
  if(d*(b.o-target)>=0)return out(target,b.t,'TARGET');
  if(pendingExit)return out(b.o,b.t,recheck&&!extended?'RECHECK_EXIT_NEXT_OPEN':'REVERSAL_NEXT_OPEN');
  if(d*(adverse-activeStop)<=0)return out(activeStop,b.t+M,activeStop===stop?'STOP':'PROTECTED_STOP');
  if(d*(favorable-target)>=0)return out(target,b.t+M,'TARGET');
  if(i===horizon-1)return out(b.c,b.t+M,'TIME');
  const n=net(b.c);if(n>peak){peak=n;peakAt=b.t+M;}
  adverseCloses=d*(b.c-(i?bars[i-1].c:entry))<0?adverseCloses+1:0;
  // H30 is a decision point, not a forced close for this separate arm.
  // Up to 30 minutes the original bracket is immutable. At the close of
  // minute 30 require positive net, ongoing 5-minute progress, room to target
  // beyond a 10bps cost stress, and room for an executable protected stop.
  // All non-bracket exits execute at the following open. Never use a closed
  // decision candle as a retrospective fill. Existing TP/SL stays in force.
  if(recheck){
   if(i<29)continue;
   if(i===29){
    const protect=entry*(1+d*cost/10000);
    if(n<RECHECK_ARMS401[arm]||d*(b.c-bars[i-5].c)<=0||adverseCloses>=2||10000*d*(target-b.c)/entry<=10||d*(b.c-protect)<=0){pendingExit=true;continue;}
    extended=true;
    if(d*(protect-activeStop)>0&&d*(target-protect)>0)activeStop=protect;
   }
   if(extended){
    const candidate=entry*(1+d*(cost+Math.max(0,peak/2))/10000);
    if(d*(candidate-activeStop)>0&&d*(target-candidate)>0&&d*(b.c-candidate)>0)activeStop=candidate;
    if(adverseCloses>=2&&peak-n>=5)pendingExit=true;
   }
   continue;
  }
  // Predetermined research thresholds, not optimized from historical winners.
  // Stop changes take effect only on the following bar.
  if(peak>=10&&(arm==='PROFIT_LOCK'||arm==='TRAILING')){
   const floor=arm==='PROFIT_LOCK'?5:peak/2;
   const candidate=entry*(1+d*(cost+floor)/10000);
   if(d*(candidate-activeStop)>0&&d*(target-candidate)>0&&d*(b.c-candidate)>0)activeStop=candidate;
  }
  if(arm==='SMART_EXIT'&&peak>=10&&adverseCloses>=2&&peak-n>=5)pendingExit=true;
 }
 return allowActive?{...out(bars.at(-1).c,bars.at(-1).t+M,'TIME'),status:'ACTIVE'}:null;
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

// New matched forward cohort only: unlike the legacy trailing arms, this
// policy deliberately forgoes fixed TP2 execution and evaluates continuation.
export function replayTargetExtension(p,bars,{horizon=H}={}){
 const {d,first,stop,target,cost}=p??{};
 if(![30,60,120,240].includes(horizon)||![1,-1].includes(d)||!Number.isSafeInteger(first)||first%M||![stop,target].every(pos)||!Number.isFinite(cost)||cost<0||!Array.isArray(bars)||bars.length!==horizon||!bars.every((b,i)=>valid(b,first+i*M)))return null;
 const entry=bars[0].o;
 if(d*(entry-stop)<=0||d*(target-entry)<=0)return null;
 const net=price=>10000*d*(price/entry-1)-cost;
 let activeStop=stop,extended=false,pending=false,peak=-Infinity;
 const out=(exit,exitAt,reason)=>({entry,exit,exitAt,reason,netBps:net(exit),extended});
 for(let i=0;i<horizon;i++){
  const b=bars[i],adverse=d===1?b.l:b.h,favorable=d===1?b.h:b.l,prev=i?bars[i-1].c:entry;
  if(d*(b.o-activeStop)<=0)return out(b.o,b.t,'STOP_GAP');
  if(pending)return out(b.o,b.t,'TARGET_NO_CONTINUATION_NEXT_OPEN');
  if(d*(adverse-activeStop)<=0)return out(activeStop,b.t+M,extended?'EXTENSION_STOP':'STOP');
  if(i===horizon-1)return out(b.c,b.t+M,'TIME');
  const touched=d*(favorable-target)>=0;
  if(!extended&&touched){
   // Decide only on completed candle. No fictitious fill at the old target
   // after seeing a rejection; exit on the next available open instead.
   if(d*(b.c-target)<=0||d*(b.c-prev)<=0||net(b.c)<=0){pending=true;continue;}
   extended=true;
  }
  if(extended){
   peak=Math.max(peak,net(b.c));
   // Freeze this research rule prospectively: protect half of net peak.
   // The stop is effective from the next candle, never retroactively.
   const candidate=entry*(1+d*(cost+Math.max(0,peak/2))/10000);
   if(d*(candidate-activeStop)>0&&d*(b.c-candidate)>0)activeStop=candidate;
   if(d*(b.c-prev)<0&&peak-net(b.c)>=10)pending=true;
  }
 }
 return null;
}
export function createExtensionStudy(now){return {policy:'scenario-target-extension-v1',since:now,expected:0,missing:0,skipped:0,mismatch:0,cohorts:{},recent:[]};}
export function recordExtensionStudy(s,p,bars,result){
 s.expected++;
 if(!result?.BASE){s.missing++;return;}
 if(result.BASE.skipped){s.skipped++;return;}
 const base=replayProfitExit(p,bars,'ORIGINAL'),ext=replayTargetExtension(p,bars);
 if(!base||!ext||Math.abs(base.netBps-result.BASE.netBps)>1e-8||base.exitAt!==result.BASE.exitAt||base.reason!==result.BASE.reason){s.mismatch++;return;}
 const z=s.cohorts[p.key]??={n:0,baseline:0,extension:0,stress:0,better:0,worse:0,extended:0};
 const delta=ext.netBps-base.netBps;
 z.n++;z.baseline+=base.netBps;z.extension+=ext.netBps;z.stress+=ext.netBps-10;z.better+=Number(delta>1e-8);z.worse+=Number(delta< -1e-8);z.extended+=Number(ext.extended);
 s.recent.push({id:p.id,key:p.key,first:p.first,base,extension:ext});if(s.recent.length>12)s.recent.shift();
}
export function extensionStudyView(s){
 if(s?.policy!=='scenario-target-extension-v1')return null;
 return {...s,cohorts:Object.entries(s.cohorts).map(([key,z])=>({key,...z,meanBaselineBps:z.n?z.baseline/z.n:null,meanExtensionBps:z.n?z.extension/z.n:null,meanLiftBps:z.n?(z.extension-z.baseline)/z.n:null,meanStressBps:z.n?z.stress/z.n:null})),notTrade:true,automaticPromotion:false,ordersSent:0,notes:'New forward triggers only. Same entry and 30m horizon, stop first, target continuation evaluated at candle close, no retroactive fill, next-open rejection exit, half peak trailing, extra 10bps cost stress.'};
}


// #395: fixed 50% at 1R, remainder original TP/SL, cost-aware next-bar BE.
// An opening gap through a stop fills at the open. Ambiguous intrabar
// stop/target/partial touches are resolved stop-first. Costs are modeled
// proportional to original notional (no per-order minimum fee assumed).
export function replayPartial1R395(p,bars,{horizon=H,allowActive=false,firstR=1}={}){
 if(!Number.isFinite(firstR)||firstR<=0)return null;
 const {d,first,stop,target,cost}=p??{};
 const base=replayProfitExit(p,bars,'ORIGINAL',{horizon,allowActive});
 if(!base)return null;
 const entry=base.entry,r=d*(entry-stop),partial=entry+d*r*firstR,be=entry*(1+d*cost/10000);
 if(d*(target-partial)<=0||d*(partial-be)<=0)return {...base,partialTaken:false,partialEligible:false};
 let taken=false,partialAt=null,activeStop=stop;
 const out=(exit,exitAt,reason)=>{
  const grossBps=10000*d*((taken?(partial+exit)/2:exit)/entry-1);
  return {entry,exit,exitAt,reason,grossBps,netBps:grossBps-cost,partialTaken:taken,partialEligible:true,...(allowActive&&taken?{partialAt,partialPrice:partial,partialFraction:.5,effectiveExitPrice:(partial+exit)/2}:{})};
 };
 for(const b of bars){
  if(d*(b.o-activeStop)<=0)return out(b.o,b.t,'STOP_GAP');
  if(d*(b.o-target)>=0){if(!taken)partialAt=b.t;taken=true;return out(target,b.t,'TARGET');}
  const adverse=d===1?b.l:b.h,favorable=d===1?b.h:b.l;
  // A partial limit known filled at the opening price precedes intrabar stop.
  if(d*(b.o-partial)>=0&&!taken){taken=true;partialAt=b.t;}
  if(d*(adverse-activeStop)<=0)return out(activeStop,b.t+M,activeStop===stop?'STOP':'PROTECTED_STOP');
  if(d*(favorable-partial)>=0&&!taken){taken=true;partialAt=b.t+M;}
  if(d*(favorable-target)>=0)return out(target,b.t+M,'TARGET');
  if(taken&&d*(b.c-be)>0&&d*(be-activeStop)>0&&d*(target-be)>0)activeStop=be;
 }
 return {...out(bars.at(-1).c,bars.at(-1).t+M,'TIME'),...(allowActive&&bars.length<horizon?{status:'ACTIVE'}:{})};
}


