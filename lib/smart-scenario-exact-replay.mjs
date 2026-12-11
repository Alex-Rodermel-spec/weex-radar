// Exact server state machine replay with historical close proxy, not historical live fills.
import {stepScenario,scenarioOutcomes} from './smart-scenario.mjs';
import {freezeScenario,scenarioAggregate} from './video-scenario-study.mjs';
import {adaptiveMarketStructure,causalMarketStructure} from './replay-desktop-overlays.mjs';
import {acceleration} from './memory-core.mjs';
const M=60000;
const chart=a=>a.map(b=>({time:b.t,open:b.o,high:b.h,low:b.l,close:b.c}));
export function exactScenarioReplay(symbol,one,four){
 let previous=null,evaluation=null,context=null,bucket=null,adaptive=null,fixed=null;
 const counts={},reasons={},events=[],outcomes=[],zigzag={buckets:0,fixedTrend:0,adaptiveTrend:0,agree:0,scenarioTrend:0,scenarioMatchesAdaptive:0},seen=new Set();
 const inc=(o,k)=>o[k]=(o[k]??0)+1;
 for(let i=219;i<one.length;i++){
  const b=one[i],at=b.t+M,now=at+50000,hour=Math.floor(at/(240*M))*240*M;
  const closedBars=one.slice(i-219,i+1);
  if(!closedBars.every((v,j)=>v.t===at-(220-j)*M))continue;
  if(bucket!==hour){
   bucket=hour;const h=four.filter(v=>v.t+240*M<=at),s=freezeScenario(h,at);
   context=s?{...s,impulseId:[s.d,s.origin,s.extreme,s.confirmedAt].join(':')}:null;
   const good=h.length>=14&&h.at(-1).t+240*M===hour&&h.every((v,j)=>!j||v.t===h[j-1].t+240*M);
   adaptive=good?adaptiveMarketStructure(chart(h),240*M):null;fixed=good?causalMarketStructure(chart(h),240*M):null;
   zigzag.buckets++;if(fixed?.bias&&fixed.bias!=='NEUTRAL')zigzag.fixedTrend++;
   if(adaptive?.bias&&adaptive.bias!=='NEUTRAL')zigzag.adaptiveTrend++;
   if(fixed&&adaptive&&fixed.bias===adaptive.bias)zigzag.agree++;
   if(context){zigzag.scenarioTrend++;if(adaptive?.bias===(context.d===1?'LONG':'SHORT'))zigzag.scenarioMatchesAdaptive++}
  }
  const row={symbol,at:now,live:{time:at,close:b.c},closedBars,core:{acceleration:acceleration(closedBars,at)}};
  row.scenario=stepScenario(previous,context?{...context,asOf:Math.floor(at/(15*M))*15*M}:null,row,now);
  const a=row.scenario;
  inc(counts,a.stage);inc(reasons,a.reason);
  const id=a.state?.impulseId;
  if(id&&!seen.has(id)){seen.add(id);events.push({type:'ARMED',at,d:a.state.d,origin:a.state.origin,extreme:a.state.extreme,zones:a.state.zones});}
  for(const type of a.events??[])events.push({type,at,d:a.state.d});
  if(a.hits?.length){
   const hits=a.hits.map(hit=>{const frame=scenarioAggregate(closedBars,1,hit.minutes,at),z=adaptiveMarketStructure(chart(frame),hit.minutes*M);
    return {...hit,book:null,adaptiveBias:z.bias,adaptivePivotCount:z.pivots.length,adaptiveBreak:z.breaks.at(-1)??null}});
   events.push({type:'BREAK',at,d:a.state.d,hits});
  }
  if(a.reason==='TIME_LIMIT'||a.reason==='IMPULSE_ORIGIN_BROKEN'||a.reason==='HIGHER_DIRECTION_CHANGED'||a.reason==='OBSERVATION_GAP'||a.reason==='HIGHER_CONTEXT_UNAVAILABLE')events.push({type:a.reason,at,d:a.state?.d});
  evaluation=scenarioOutcomes(evaluation,row,now);
  outcomes.push(...evaluation.outcomes.map(x=>({...x,book:null})));
  previous=a;
 }
 return {symbol,minutes:Object.values(counts).reduce((a,b)=>a+b,0),stages:counts,reasons,zigzag,events,outcomes,pending:evaluation?.pending?.length??0,limitations:['Last closed price proxy for live reference','Historical order book and Elephant unavailable','One first break per impulse; timeframe comparison not independent','No actual fills or funding'],notTrade:true};
}
