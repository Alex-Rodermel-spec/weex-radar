// Research only. Fixed hypotheses, not live gates. All decisions use closed prefixes.
import {independentStructureSnapshot} from './independent-structure-study.mjs';
import {scoreMatchedHorizons,summarizeMatchedHorizons,HORIZONS} from './matched-horizon-study.mjs';
const M=60000,LOOKBACK=250,WINDOW=10,STEP=5;
const keys=['immediate','sequence','withoutRsi','withoutVolume','withoutTrend','withoutPressure','withoutExtension'];
const finite=Number.isFinite;
const signOf=x=>x>0?1:x<0?-1:0;
function rsi(a){let gain=0,loss=0;for(let i=a.length-14;i<a.length;i++){const d=a[i].c-a[i-1].c;gain+=Math.max(0,d);loss+=Math.max(0,-d)}return gain+loss===0?50:100*gain/(gain+loss)}
// The RSI calculation is a fixed simple 14-change proxy, not the live RSI implementation.
export function sequenceDecision(seed,frames,omit=null){
 if(!seed||![1,-1].includes(seed.sign)||!finite(seed.price)||seed.price<=0)return {state:'UNKNOWN'};
 let prev=seed.price;
 for(let i=0;i<frames.length&&i<WINDOW;i++){
  const f=frames[i];if(!f||f.at!==seed.at+(i+1)*M||!finite(f.price)||f.price<=0)return {state:'UNKNOWN'};
  const d=seed.sign,m=10000*d*(f.price/seed.price-1),step=10000*d*(f.price/prev-1);prev=f.price;
  if(m<=-25)return {state:'EXPIRED',reason:'ADVERSE'};
  if(omit!=='extension'&&m>=65)return {state:'EXPIRED',reason:'EXTENDED'};
  if(m<5||step<2)continue;
  const checks={rsi:finite(f.rsi)&&(d===1?f.rsi<=75:f.rsi>=25),volume:finite(f.relVolume)&&f.relVolume>=1,trend:f.fast===d,pressure:finite(f.flow)&&f.flow===d};
  const failed=Object.keys(checks).filter(k=>k!==omit&&!checks[k]);
  if(!failed.length)return {state:'CANDIDATE',at:f.at,delay:i+1};
 }
 return frames.length>=WINDOW?{state:'EXPIRED',reason:'NO_CONFIRMATION'}:{state:'WATCH'};
}
export function sequenceReplay(bars,pressureSnapshot){
 const frames=new Map(),seeds=[],rows=[],counts=Object.fromEntries(keys.map(k=>[k,{CANDIDATE:0,EXPIRED:0,UNKNOWN:0,WATCH:0}]));
 const now=bars.at(-1)?.t+M,cut=bars[Math.floor(bars.length*.6)]?.t??Infinity;
 for(let i=LOOKBACK-1;i<bars.length;i++){
  const a=bars.slice(i-LOOKBACK+1,i+1),at=bars[i].t+M;
  const s=independentStructureSnapshot(a,at,pressureSnapshot(a.slice(-10)));
  if(!s)continue;
  const recent=a.slice(-21,-1),avg=recent.reduce((n,b)=>n+b.v,0)/20;
  const f={at,price:s.price,rsi:rsi(a),relVolume:avg>0?a.at(-1).v/avg:null,fast:signOf(s.ema[9]-s.ema[20]),flow:s.flow};
  frames.set(at,f);
  if(at%(STEP*M)===0&&s.zigzag)seeds.push({at,sign:s.zigzag,price:s.price});
 }
 // Require identical complete outcome support for the latest possible entry.
 // Every variant is assessed on exactly the same completed seed cohort.
 let pending=0,missing=0;
 for(const seed of seeds){
  const end=seed.at+(WINDOW+241)*M;
  if(now<end){pending++;continue}
  const following=Array.from({length:WINDOW},(_,i)=>frames.get(seed.at+(i+1)*M));
  if(following.some(f=>!f)){missing++;continue}
  const outcomes=new Map();
  for(let i=0;i<=WINDOW;i++){const at=seed.at+i*M;outcomes.set(at,scoreMatchedHorizons({at,sign:seed.sign,bars,now}))}
  if([...outcomes.values()].some(o=>o.state!=='OBSERVED')){missing++;continue}
  const results={};
  for(const k of keys){
   const omit={withoutRsi:'rsi',withoutVolume:'volume',withoutTrend:'trend',withoutPressure:'pressure',withoutExtension:'extension'}[k];
   const d=k==='immediate'?{state:'CANDIDATE',at:seed.at,delay:0}:sequenceDecision(seed,following,omit);
   counts[k][d.state]++;results[k]={...d,outcome:d.state==='CANDIDATE'?outcomes.get(d.at):null};
  }
  rows.push({seed,end,results});
 }
 function panel(rs){
  return Object.fromEntries(keys.map(k=>{
   const selected=rs.filter(r=>r.results[k].outcome);
   const comparison=rs.filter(r=>r.results[k].outcome&&r.results.sequence.outcome);
   const round=x=>Math.round(x*100)/100;
   return [k,{anchors:rs.length,selected:selected.length,coveragePct:rs.length?round(100*selected.length/rs.length):null,
    bySide:Object.fromEntries([1,-1].map(s=>[s===1?'LONG':'SHORT',summarizeMatchedHorizons(selected.filter(r=>r.seed.sign===s).map(r=>r.results[k].outcome))])),
    meanDelay:selected.length?round(selected.reduce((n,r)=>n+r.results[k].delay,0)/selected.length):null,
    pairedWithSequence:{n:comparison.length,deltaNetBps:Object.fromEntries(HORIZONS.map(h=>[h,comparison.length?round(comparison.reduce((n,r)=>n+r.results[k].outcome.fixedStopHorizons[h].netProxyBps-r.results.sequence.outcome.fixedStopHorizons[h].netProxyBps,0)/comparison.length):null]))},
    // No decision = zero exposure; compare coverage and costs, not just winning subsets.
    perSeedNetBps:Object.fromEntries(HORIZONS.map(h=>[h,rs.length?round(selected.reduce((n,r)=>n+r.results[k].outcome.fixedStopHorizons[h].netProxyBps,0)/rs.length):null]))}];
  }));
 }
 return {policy:'zigzag-sequence-ablation-v1',status:'HISTORICAL_DESCRIPTIVE_ONLY',seedCount:seeds.length,complete:rows.length,pending,missing,counts,all:panel(rows),training:panel(rows.filter(r=>r.end<=cut)),holdout:panel(rows.filter(r=>r.seed.at>=cut)),overlapPossible:true,proxyCostBps:26,fundingIncluded:false,readyForPromotion:false,ordersSent:0,limitations:'Independent ZigZag seeds, NOT historical FOLLOWER/RADAR receipts; simple RSI proxy, not exact live gate; no live changes or actual fills.'};
}
