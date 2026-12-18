// Isolated SMART SCENARIO exit research. Never changes the recorded bracket or orders.
import {evaluateExitPath} from './scenario-timing-exit.mjs';
const M=60000,H=30,COST=26;
export const EXIT_RESEARCH_ARMS=['STRUCTURE_BREAK_3','VOLUME_REVERSAL','TRAIL_10','TRAIL_20'];
const volume=b=>Number.isFinite(b?.v)&&b.v>=0&&Number.isFinite(b?.b)&&b.b>=0&&b.b<=b.v;
export function compareScenarioExits(seed,bars,{horizon=H,costBps=COST,structureTarget=false,allowActive=false,onlyArm=null}={}){
 if(!Array.isArray(bars)||(allowActive?bars.length<1||bars.length>horizon:bars.length!==horizon))return null;
 const baseline=evaluateExitPath(seed,bars,0,'BRACKET',{horizon,costBps});
 if(!baseline||!(baseline.status==='MEASURED'||allowActive&&baseline.status==='ACTIVE'))return null;
 const {d,stop,target,first}=seed,entry=baseline.entry;
 function replay(arm){
  if(arm==='VOLUME_REVERSAL'&&!bars.every(volume))return null;
  let activeStop=stop,activeTarget=target,pending=false,peak=0;
  const out=(exit,exitAt,reason)=>({exit,exitAt,reason,netBps:10000*d*(exit/entry-1)-costBps});
  for(let i=0;i<bars.length;i++){
   const x=bars[i];
   // Same priority as existing bracket, then previously confirmed next-open exit.
   if(d*(x.o-activeStop)<=0)return out(x.o,x.t,'STOP_GAP');
   if(d*(activeTarget-x.o)<=0)return out(activeTarget,x.t,'TARGET');
   if(pending)return out(x.o,x.t,arm+'_NEXT_OPEN');
   if(d*((d===1?x.l:x.h)-activeStop)<=0)return out(activeStop,x.t+M,activeStop===stop?'STOP':'TRAIL_STOP');
   if(d*((d===1?x.h:x.l)-activeTarget)>=0)return out(activeTarget,x.t+M,'TARGET');
   const prev=bars.slice(Math.max(0,i-3),i);
   if(['STRUCTURE_BREAK_3','STRUCTURE_MANAGED'].includes(arm)&&prev.length===3){
    // Close through the prior three completed bars, a causal structure proxy, not a confirmed ZigZag pivot.
    const level=d===1?Math.min(...prev.map(b=>b.l)):Math.max(...prev.map(b=>b.h));
    if(d*(x.c-level)<0)pending=true;
   }
   if(arm==='VOLUME_REVERSAL'&&prev.length===3&&x.v>0){
    const avg=prev.reduce((a,b)=>a+b.v,0)/3,share=x.b/x.v;
    if(avg>0&&x.v>=1.5*avg&&(d===1?share<=.45:share>=.55)&&d*(x.c-prev.at(-1).c)<0)pending=true;
   }
   // Tighten TP to the last causally confirmed local resistance/support
   // (three-bar pivot). Never tighten behind close or below modeled costs.
   if(['STRUCTURE_TARGET','STRUCTURE_MANAGED'].includes(arm)&&i>=2){
    const a=bars[i-2],pivot=bars[i-1],z=d===1?pivot.h:pivot.l;
    const confirmed=d===1?z>a.h&&z>x.h:z<a.l&&z<x.l;
    if(confirmed&&d*(z-x.c)>0&&d*(activeTarget-z)>0&&10000*d*(z/entry-1)>costBps+10)activeTarget=z;
   }
   if(arm.startsWith('TRAIL_')){
    const distance=Number(arm.split('_')[1]),gross=10000*d*(x.c/entry-1);
    peak=Math.max(peak,gross);
    // Activate after a completed close clears costs by 10 bps.
    if(peak>=costBps+10){
     const protect=entry*(1+d*Math.max(costBps,peak-distance)/10000);
     if(d*(protect-activeStop)>0&&d*(target-protect)>0&&d*(x.c-protect)>0)activeStop=protect;
    }
   }
  }
  return {...out(bars.at(-1).c,bars.at(-1).t+M,'TIME'),...(allowActive&&bars.length<horizon?{status:'ACTIVE'}:{})};
 }
 return {baseline,arms:Object.fromEntries((onlyArm&&['STRUCTURE_MANAGED','TRAIL_10','TRAIL_20','STRUCTURE_TARGET','STRUCTURE_BREAK_3'].includes(onlyArm)?[onlyArm]:structureTarget?[...EXIT_RESEARCH_ARMS,'STRUCTURE_TARGET']:EXIT_RESEARCH_ARMS).map(a=>[a,replay(a)]))};
}
export function addScenarioExitResearch(prior,seed,bars,scenario,now){
 const s=prior??{since:now,cohorts:{},recent:[]};
 // Only entries from plans created after initialization; no cherry-picked historical backfill.
 if(!Number.isSafeInteger(scenario?.createdAt)||scenario.createdAt<s.since)return s;
 const r=compareScenarioExits(seed,bars);
 const key=seed.d===1?'LONG':'SHORT',z=s.cohorts[key]??={};
 for(const arm of EXIT_RESEARCH_ARMS){
  const a=z[arm]??={expected:0,paired:0,missing:0,sum:0,baseSum:0,better:0,worse:0,positive:0};
  a.expected++;const v=r?.arms[arm];if(!v){a.missing++;continue;}
  a.paired++;a.sum+=v.netBps;a.baseSum+=r.baseline.netBps;a.better+=Number(v.netBps>r.baseline.netBps+1e-8);a.worse+=Number(v.netBps<r.baseline.netBps-1e-8);a.positive+=Number(v.netBps>0);
 }
 s.recent.push({direction:key,entryAt:seed.first,baseline:r?.baseline??null,arms:r?.arms??null});if(s.recent.length>10)s.recent.shift();
 return s;
}
export function scenarioExitResearchView(s){
 if(!s)return null;
 return {since:s.since,notTrade:true,automaticPromotion:false,cohorts:Object.entries(s.cohorts).map(([direction,z])=>({direction,arms:Object.entries(z).map(([arm,a])=>({arm,expected:a.expected,paired:a.paired,missing:a.missing,meanNetBps:a.paired?a.sum/a.paired:null,meanBaselineBps:a.paired?a.baseSum/a.paired:null,meanLiftBps:a.paired?(a.sum-a.baseSum)/a.paired:null,better:a.better,worse:a.worse,positive:a.positive}))})),recent:s.recent,notes:'New prospective plans only. Frozen 30m bracket, 26bps cost proxy. Structure break is a 3-bar close proxy, not ZigZag CHoCH; volume requires all bars; trails use closed bars and next-bar stops. No orders or policy changes.'};
}


