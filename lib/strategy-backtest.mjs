// RESEARCH ONLY: closed-candle historical replay, never an order or alert.
// Uses exactly the live radar's candidate conditions and live filter function;
// the historical "current quote" is approximated by the NEXT 5m open.
// This is not an executable simulation, calibrated win probability or forecast.
import {_test as radar} from '../api/signals.mjs';
import {studyOneAlert,summarizeEconomicAlerts,STUDY_ASSUMPTIONS} from './entry-economics.mjs';
import {studyFiveMinutePullback,summarizePullbacks} from './entry-replay.mjs';
import {closestOpposingPivot,checkEntryLevels} from './entry-quality.mjs';
import {assessNetCosts} from './net-costs.mjs';
import {adviseSymbol} from './advisor.mjs';
import {phoneGate} from './directional-notification-policy.mjs';
import {ACTIVE_STRATEGY} from './strategy-profile.mjs';
import {classifyV110MarketRegime,V110_REGIME_POLICY} from './v110-regime-shadow.mjs';
import {
 estimateV110ExecutionContext,summarizeV110ExecutionContext,V110_EXECUTION_POLICY
} from './v110-execution-shadow.mjs';

export const FIVE_MINUTES=300_000;
export const FIFTEEN_MINUTES=900_000;
export const HOLD_BARS=12;
export const DEFAULT_FEE_BPS=8; // illustrative taker 0.08% each way
export const DEFAULT_SLIPPAGE_BPS=3; // assumed 0.03% each way
const valid=x=>typeof x==='number'&&Number.isFinite(x);
const round=(x,d=3)=>x===null?null:Number(x.toFixed(d));
const dirs=['LONG','SHORT'];
// Shadow-only profiles. These numbers never change live scan, ntfy, or orders.
export const RESEARCH_PROFILES=Object.freeze([
 {name:'PREVIOUS',takeAtr:2.4,minNetRR:1.5},
 {name:'MODERATE',takeAtr:3.0,minNetRR:1.3},
 {name:'WIDE_TP',takeAtr:3.4,minNetRR:1.5},
 {name:'LESS_STRICT',takeAtr:2.8,minNetRR:1.25}
]);

export function normalizeBacktestCandles(rows,interval,now=Date.now()){
 const duration=interval==='5m'?FIVE_MINUTES:
   interval==='15m'?FIFTEEN_MINUTES:null;
 if(!duration||!Array.isArray(rows)||rows.length>1000)throw Error('BAD_KLINES');
 const byTime=new Map();
 for(const row of rows){
  if(!Array.isArray(row)||row.length<6)continue;
  const [time,open,high,low,close,volume]=row.slice(0,6).map(Number);
  if(![time,open,high,low,close,volume].every(valid)||
    !Number.isSafeInteger(time)||time<=0||time>now-duration||
    time<now-60*86_400_000||time+duration>now-1000||
    open<=0||high<Math.max(open,close)||low>Math.min(open,close)||
    low<=0||volume<0)continue;
  byTime.set(time,{time,closeTime:time+duration,open,high,low,close,volume});
 }
 return [...byTime.values()].sort((a,b)=>a.time-b.time);
}

function historicalCandidate(five,fifteen){
 if(five.length<60||fifteen.length<60)return null;
 const last=five.at(-1),c5=five.map(c=>c.close),c15=fifteen.map(c=>c.close);
 const e20=radar.ema(c5,20),e50=radar.ema(c5,50);
 const t20=radar.ema(c15,20),t50=radar.ema(c15,50);
 const r=radar.rsi(c5);
 const previous=five.slice(-13,-1);
 const upper=Math.max(...previous.map(c=>c.high)),
  lower=Math.min(...previous.map(c=>c.low));
 const longTrend=e20>e50&&t20>t50&&fifteen.at(-1).close>t20;
 const shortTrend=e20<e50&&t20<t50&&fifteen.at(-1).close<t20;
 const longBreak=last.close>upper&&last.close>e20&&r>=55&&r<=77;
 const shortBreak=last.close<lower&&last.close<e20&&r>=23&&r<=45;
 return longTrend&&longBreak?'LONG':shortTrend&&shortBreak?'SHORT':null;
}

function sideOf(direction){return direction==='LONG'?1:-1;}
export function simulatedFill(direction,entry,exit,feeBps=DEFAULT_FEE_BPS,
 slippageBps=DEFAULT_SLIPPAGE_BPS,riskAbs){
 if(!dirs.includes(direction)||![entry,exit,feeBps,slippageBps,riskAbs].every(valid)||
   Math.min(entry,exit,riskAbs)<=0||feeBps<0||feeBps>25||
   slippageBps<0||slippageBps>50)throw Error('INVALID_COST_ASSUMPTIONS');
 const side=sideOf(direction),slip=slippageBps/10000,fee=feeBps/10000;
 const paidEntry=entry*(1+side*slip),paidExit=exit*(1-side*slip);
 const grossR=side*(exit-entry)/riskAbs;
 const commission=fee*(paidEntry+paidExit);
 const netR=(side*(paidExit-paidEntry)-commission)/riskAbs;
 return {grossR:round(grossR,4),netR:round(netR,4)};
}

export function simulateOutcome({direction,entry,stop,take,future,
 feeBps=DEFAULT_FEE_BPS,slippageBps=DEFAULT_SLIPPAGE_BPS}){
 if(!dirs.includes(direction)||![entry,stop,take].every(valid)||
  Math.min(entry,stop,take)<=0||
  (direction==='LONG'&&!(stop<entry&&entry<take))||
  (direction==='SHORT'&&!(take<entry&&entry<stop))||
  !Array.isArray(future)||future.length!==HOLD_BARS)
  return {status:'NO_DATA',grossR:null,netR:null};
 const riskAbs=Math.abs(entry-stop);
 let outcome='TIMEOUT',exit=future.at(-1).close;
 for(const bar of future){
  if(!bar||![bar.open,bar.high,bar.low,bar.close].every(valid)||
      bar.high<Math.max(bar.open,bar.close)||bar.low>Math.min(bar.open,bar.close))
   return {status:'NO_DATA',grossR:null,netR:null};
  const side=sideOf(direction);
  // A gap through the stop is executed at the 5m opening price, not the
  // theoretical stop. Gaps through TP are modeled at opening price too.
  if(side*(bar.open-stop)<=0){outcome='SL';exit=bar.open;break}
  if(side*(bar.open-take)>=0){outcome='TP';exit=bar.open;break}
  const hitStop=side===1?bar.low<=stop:bar.high>=stop;
  const hitTake=side===1?bar.high>=take:bar.low<=take;
  if(hitStop&&hitTake)return {status:'AMBIGUOUS',grossR:null,netR:null};
  if(hitStop){outcome='SL';exit=stop;break}
  if(hitTake){outcome='TP';exit=take;break}
 }
 const costs=simulatedFill(direction,entry,exit,feeBps,slippageBps,riskAbs);
 return {status:outcome,...costs};
}

function freshFuture(five,i){
 const start=five[i].time;
 for(let k=1;k<=HOLD_BARS;k++)
  if(five[i+k]?.time!==start+k*FIVE_MINUTES)return null;
 return five.slice(i+1,i+HOLD_BARS+1);
}
// All subsequent price movements are measured AFTER the historical gate.
// The next 5m OPEN is a retrospective price proxy, NOT a quote known at the
// decision; no entry execution, liquidity or Android delivery is assumed.
export function replayForwardAt5m(direction,entry,future,{
 feeBps=DEFAULT_FEE_BPS,slippageBps=DEFAULT_SLIPPAGE_BPS
}={}){
 if(!dirs.includes(direction)||!valid(entry)||entry<=0||
   !Array.isArray(future)||future.length<3||
   ![feeBps,slippageBps].every(valid)||feeBps<0||feeBps>25||
   slippageBps<0||slippageBps>50)
  throw Error('INVALID_REJECTED_REPLAY');
 const side=sideOf(direction),result={};
 for(const [h,index] of [[5,0],[10,1],[15,2]]){
  const close=future[index]?.close;
  if(!valid(close)||close<=0)throw Error('INVALID_REJECTED_FUTURE');
  const gross=side*(close-entry)/entry*10000;
  result[h]={grossBps:round(gross,2),
   modeledNetBps:round(gross-2*(feeBps+slippageBps),2)};
 }
 return result;
}
export function summarizeMissedOpportunityRows(rows){
 if(!Array.isArray(rows))throw Error('INVALID_MISSED_ROWS');
 const out={count:rows.length};
 for(const h of [5,10,15]){
  const observed=rows.map(x=>x.forward?.[h]).filter(x=>
   valid(x?.grossBps)&&valid(x?.modeledNetBps));
  out['at'+h+'m']={n:observed.length,
   grossFavorablePct:observed.length?
    round(observed.filter(x=>x.grossBps>0).length/observed.length*100,1):null,
   modeledNetPositivePct:observed.length?
    round(observed.filter(x=>x.modeledNetBps>0).length/observed.length*100,1):null,
   meanGrossBps:observed.length?
    round(observed.reduce((a,x)=>a+x.grossBps,0)/observed.length,2):null,
   meanModeledNetBps:observed.length?
    round(observed.reduce((a,x)=>a+x.modeledNetBps,0)/observed.length,2):null};
 }
 return out;
}
function aggregate(rows){
 const result={setups:rows.length,TP:0,SL:0,tpNetLoss:0,tpNetPositive:0,TIMEOUT:0,AMBIGUOUS:0,
  NO_DATA:0,resolved:0,winRatePct:null,netAverageR:null,
  netSumR:null,costFreeSumR:null,usable:0};
 let netSum=0,grossSum=0;
 for(const row of rows){
  if(!(row.status in result))continue;
  result[row.status]++;
  if(row.status==='TP'||row.status==='SL')result.resolved++;
  // A candle can touch the TP yet still lose money after notional fees.
  if(row.status==='TP'&&valid(row.netR)){
   if(row.netR<=0)result.tpNetLoss++;
   else result.tpNetPositive++;
  }
  if(valid(row.netR)&&valid(row.grossR)){
   result.usable++;netSum+=row.netR;grossSum+=row.grossR;
  }
 }
 result.winRatePct=result.resolved?
  round(result.TP/result.resolved*100,1):null;
 result.netAverageR=result.usable?round(netSum/result.usable):null;
 result.netSumR=result.usable?round(netSum):null;
 result.costFreeSumR=result.usable?round(grossSum):null;
 return result;
}

export function replayHistory(five,fifteen,{
 feeBps=DEFAULT_FEE_BPS,slippageBps=DEFAULT_SLIPPAGE_BPS,symbol=null
}={}){
 if(!Array.isArray(five)||!Array.isArray(fifteen)||
  five.length<80||fifteen.length<60||five.length>1000||
  fifteen.length>1000||![feeBps,slippageBps].every(valid)||
  feeBps<0||feeBps>25||slippageBps<0||slippageBps>50)
   throw Error('INSUFFICIENT_BACKTEST_DATA');
 const base=[],filtered=[],economics=[],pullbacks=[];
 const phoneRows=[],phoneRejected=[],phoneReasons={};
 const omissions=['WICK','RANGE','EXTENSION','EMA_DISTANCE'];
 const audit=Object.fromEntries(omissions.map(k=>[k,{qualityPassed:0,downstream:{},added:[]}]));
 const cutoff=five[Math.floor(five.length*.6)].closeTime;
 const baseAudit=[];
 const auditPhone=(checked,candidate,entry,stamp)=>{
  const half=.0002;
  const row={...checked,symbol,exchange:'WEEX',status:'ok',
   costReview:assessNetCosts({direction:candidate,entryMid:entry,stop:checked.stop,take:checked.take,
    bid:entry*(1-half),ask:entry*(1+half),feeBpsEachSide:feeBps,slippageBpsEachSide:slippageBps})};
  row.advisor=adviseSymbol(row,stamp);
  return phoneGate(row,stamp);
 };
 const auditOutcome=(direction,entry,stop,take,future,at)=>({at,direction,
  ...simulateOutcome({direction,entry,stop,take,future,feeBps,slippageBps:Math.min(50,slippageBps+2)}),
  forward:replayForwardAt5m(direction,entry,future,{feeBps,slippageBps:Math.min(50,slippageBps+2)})});
 const rejectedWithForward=[],acceptedWithForward=[],rejectedStages=new Map();
 const variants=Object.fromEntries(RESEARCH_PROFILES.map(p=>[
  p.name,{checked:0,found:0,netRRPass:0,netRiskPass:0,planEligible:0,
    outcomes:[],rejectedNonRisk:0,rejectedLevels:0,rejectedCosts:0,rejectedRisk:0}
 ]));
 const byDirection={LONG:{base:[],filtered:[]},SHORT:{base:[],filtered:[]}};
 let inspected=0,insufficient15=0,skippedDiscontinuity=0;
 let rejectedQuality=0,excludedEntryGap=0,rawCandidates=0;
 let fifteenCursor=0;
 for(let i=59;i<five.length-HOLD_BARS;i++){
  const signal=five[i],future=freshFuture(five,i);
  if(!future){skippedDiscontinuity++;continue;}
  // Indicator windows need uninterrupted data, or "12 candles ago" might
  // actually mean a much longer period because of an exchange feed hole.
  let uninterrupted=true;
  for(let k=Math.max(1,i-59);k<=i;k++)
   if(five[k].time!==five[k-1].time+FIVE_MINUTES){
    uninterrupted=false;break;
   }
  if(!uninterrupted){skippedDiscontinuity++;continue;}
  while(fifteenCursor<fifteen.length&&
   fifteen[fifteenCursor].closeTime<=signal.closeTime)fifteenCursor++;
  if(fifteenCursor<60){insufficient15++;continue;}
  const fiveWindow=five.slice(Math.max(0,i-124),i+1);
  const fifteenWindow=fifteen.slice(Math.max(0,fifteenCursor-125),fifteenCursor);
  let continuous15=true;
  for(let k=1;k<fifteenWindow.length;k++)
   if(fifteenWindow[k].time!==fifteenWindow[k-1].time+FIFTEEN_MINUTES){
    continuous15=false;break;
   }
  if(!continuous15){skippedDiscontinuity++;continue;}
  inspected++;
  const candidate=historicalCandidate(fiveWindow,fifteenWindow);
  if(!candidate)continue;
  rawCandidates++;
  // Do not assume the next opening quote existed before candle close.
  // For both arms use the SAME next 5m open, stop and take.
  const entry=future[0].open,volatility=radar.atr(fiveWindow);
  const stop=candidate==='LONG'?signal.close-1.2*volatility:signal.close+1.2*volatility;
  const take=candidate==='LONG'?signal.close+ACTIVE_STRATEGY.takeAtr*volatility:signal.close-ACTIVE_STRATEGY.takeAtr*volatility;
  if(candidate==='LONG'?!(stop<entry&&entry<take):
    !(take<entry&&entry<stop)){excludedEntryGap++;continue;}
  const simulated=simulateOutcome({
   direction:candidate,entry,stop,take,future,feeBps,slippageBps
  });
  if(simulated.status==='NO_DATA'){skippedDiscontinuity++;continue;}
  const record={...simulated,direction:candidate};
  base.push(record);
  byDirection[candidate].base.push(record);
  // Reuse EXACTLY the current scanner's quality/sideways/entry gates.
  // Historical next-bar OPEN approximates live bid/ask midpoint, not a
  // time-stamped quote; notification latency is impossible to reconstruct.
  const checked=radar.getAnalysis(fiveWindow,fifteenWindow,entry,
    signal.closeTime+1000);
  const forward=replayForwardAt5m(candidate,entry,future,{feeBps,slippageBps});
  // Evaluate only originally candle-rejected candidates: all other gates, price,
  // costs and entry/exit rules stay identical. Never exposed to live callers.
  if(symbol&&checked.filterDiagnostic?.stage==='candle_quality')for(const omit of omissions){
   const bucket=audit[omit],stamp=signal.closeTime+1000;
   const alternative=radar.getAnalysis(fiveWindow,fifteenWindow,entry,stamp,omit);
   const stage=alternative.filterDiagnostic?.stage??'unknown';
   if(stage==='candle_quality')continue;
   bucket.qualityPassed++;
   const decision=alternative.direction===candidate?auditPhone(alternative,candidate,entry,stamp):stage;
   bucket.downstream[decision]=(bucket.downstream[decision]??0)+1;
   if(decision==='PHONE_LONG_SHORT')bucket.added.push(auditOutcome(candidate,entry,alternative.stop,alternative.take,future,signal.closeTime));
  }
  // Context snapshot is built ONLY from completed candles available at the
  // signal close. Execution-cost/gap observation uses later prices but NEVER
  // feeds back into historical admission or the live №108 strategy.
  const regime=classifyV110MarketRegime(fiveWindow,fifteenWindow,signal.closeTime);
  const execution=estimateV110ExecutionContext({
   direction:candidate,signalClose:signal.close,nextOpen:entry,
   forward,feeBps,slippageBps
  });
  if(checked.direction===candidate){
   acceptedWithForward.push({direction:candidate,forward,regime:regime.regime,execution});
   filtered.push(record);
   if(symbol){
    const stamp=signal.closeTime+1000,half=.0002;
    const candidateAtQuote={...checked,symbol,exchange:'WEEX',status:'ok',
     costReview:assessNetCosts({direction:candidate,entryMid:entry,stop:checked.stop,take:checked.take,
      bid:entry*(1-half),ask:entry*(1+half),feeBpsEachSide:feeBps,slippageBpsEachSide:slippageBps})};
    candidateAtQuote.advisor=adviseSymbol(candidateAtQuote,stamp);
    const gate=phoneGate(candidateAtQuote,stamp);
    const reason=gate==='NOT_REVIEW_APPROVED'&&candidateAtQuote.costReview?.status!=='PASS_ESTIMATE'?
     'ADVISOR_'+(candidateAtQuote.costReview?.status??'COST_UNAVAILABLE'):gate;
    phoneReasons[reason]=(phoneReasons[reason]??0)+1;
    const outcome=simulateOutcome({direction:candidate,entry,stop,take,future,feeBps,
     slippageBps:Math.min(50,slippageBps+2)});
    if(gate==='PHONE_LONG_SHORT')baseAudit.push(auditOutcome(candidate,entry,checked.stop,checked.take,future,signal.closeTime));
    (gate==='PHONE_LONG_SHORT'?phoneRows:phoneRejected).push({...outcome,direction:candidate,
     forward:replayForwardAt5m(candidate,entry,future,{feeBps,slippageBps:Math.min(50,slippageBps+2)})});
   }
   byDirection[candidate].filtered.push(record);
   // Only already-known completed signal close sets the passive target.
   // The future data is used solely to observe if a later bar might
   // have touched it; it never enters the signal/entry decision.
   economics.push(studyOneAlert({
    direction:candidate,entry,stop,take,decisionAtAlert:'UNKNOWN'
   }));
   pullbacks.push(studyFiveMinutePullback({
    direction:candidate,signalClose:signal.close,stop,take,future
   }));
  }else{
   rejectedQuality++;
   const stage=checked.filterDiagnostic?.stage||'unknown';
   const rejected={direction:candidate,forward,regime:regime.regime,execution};
   rejectedWithForward.push(rejected);
   if(!rejectedStages.has(stage))rejectedStages.set(stage,[]);
   rejectedStages.get(stage).push(rejected);
  }
  // Same completed 5m/15m trend and candle-quality conditions; only
  // price reward targets and modeled NET R/R are changed in shadow.
  // Never use a favorable future candle to qualify a present entry.
  const nonRiskGate=checked.direction===candidate||
   (checked.filterDiagnostic?.stage==='risk_reward'&&
    checked.sidewaysGate?.blocked!==true);
  for(const profile of RESEARCH_PROFILES){
   const bucket=variants[profile.name];
   bucket.checked++;
   if(!nonRiskGate){bucket.rejectedNonRisk++;continue;}
   const variantTake=candidate==='LONG'?
    signal.close+profile.takeAtr*volatility:
    signal.close-profile.takeAtr*volatility;
   const nearestLevel=closestOpposingPivot(fiveWindow,candidate,entry,variantTake);
   const levels=checkEntryLevels({
    direction:candidate,entry,stop,take:variantTake,nearestLevel
   });
   if(!levels.ok){bucket.rejectedLevels++;continue;}
   bucket.found++;
   const cost=assessNetCosts({exchange:'WEEX',direction:candidate,entryMid:entry,
    bid:entry,ask:entry,stop,take:variantTake,feeBpsEachSide:feeBps,
    slippageBpsEachSide:slippageBps});
   if(!cost||cost.netRR<profile.minNetRR||cost.netTargetBps<=0){
    bucket.rejectedCosts++;continue;
   }
   bucket.netRRPass++;
   const grossStopRisk=500*Math.abs(entry-stop)/entry;
   const netStopRisk=500*cost.netStopLossBps/10000;
   if(grossStopRisk>10||netStopRisk>10||grossStopRisk<=0||netStopRisk<=0){
    bucket.rejectedRisk++;continue;
   }
   bucket.netRiskPass++;bucket.planEligible++;
   const outcome=simulateOutcome({
    direction:candidate,entry,stop,take:variantTake,future,feeBps,slippageBps
   });
   if(outcome.status!=='NO_DATA')bucket.outcomes.push({...outcome,direction:candidate});
  }
 }
 const panel=rows=>{
  const summarize=rs=>({...aggregate(rs),forward:summarizeMissedOpportunityRows(rs)});
  return {all:summarize(rows),training:summarize(rows.filter(r=>r.at+HOLD_BARS*FIVE_MINUTES<=cutoff)),holdout:summarize(rows.filter(r=>r.at>=cutoff))};
 };
 return {
  provider:'WEEX futures public 5m and 15m OHLCV',
  mode:'RESEARCH_SHADOW',
  timeframe:'5m',confirmation:'15m',horizonMinutes:60,
  candles5m:five.length,candles15m:fifteen.length,
  evaluatedCandles:inspected,rawCandidates,excludedEntryGap,
  skippedDiscontinuity,insufficient15,rejectedQuality,
  phoneGateReplay:symbol?{
   status:'HISTORICAL_PROXY_ONLY',symbol,spreadProxyBps:4,gateReasons:phoneReasons,
   accepted:{...aggregate(phoneRows),forward:summarizeMissedOpportunityRows(phoneRows)},
   rejected:{...aggregate(phoneRejected),forward:summarizeMissedOpportunityRows(phoneRejected)},
   byDirection:Object.fromEntries(dirs.map(d=>[d,{accepted:aggregate(phoneRows.filter(r=>r.direction===d)),rejected:aggregate(phoneRejected.filter(r=>r.direction===d))}])),
   limitations:'Actual advisor and phoneGate at hypothetical fresh quote; no historical book, real latency, global dedup, delivery or execution. No strategy changes.'
  }:null,
  candleQualityAudit:symbol?{
   version:'single-candle-rule-omission-v1',cutoff,costProxyBps:2*(feeBps+Math.min(50,slippageBps+2)),
   baseline:panel(baseAudit),
   variants:Object.fromEntries(omissions.map(k=>{const b=audit[k];return [k,{
    qualityPassed:b.qualityPassed,downstream:b.downstream,newlyAdmitted:panel(b.added),
    combined:panel([...baseAudit,...b.added])}]})),
   readyForPromotion:false,liveChanges:0,ordersSent:0,
   limitations:'Single-symbol historical next-open proxy, synthetic 4bps spread, no actual quote, delivery, dedup, funding or fills. Fixed 60% time split with 60m purge. Overlapping setups are not a portfolio. Omit exactly one candle heuristic; all downstream gates remain.'
  }:null,
  missedOpportunityStudy:{
   mode:'HISTORICAL_REJECTED_CANDIDATE_SHADOW',
   status:'BACKTEST_ONLY_NOT_PROSPECTIVE',
   rejected:summarizeMissedOpportunityRows(rejectedWithForward),
   passedExistingEntryGates:summarizeMissedOpportunityRows(acceptedWithForward),
   byRejectedStage:Object.fromEntries([...rejectedStages.entries()]
    .sort((a,b)=>a[0].localeCompare(b[0])).map(([stage,items])=>
     [stage,summarizeMissedOpportunityRows(items)])),
   byDirection:Object.fromEntries(dirs.map(direction=>[direction,{
    rejected:summarizeMissedOpportunityRows(rejectedWithForward.filter(
     x=>x.direction===direction)),
    passedExistingEntryGates:summarizeMissedOpportunityRows(acceptedWithForward.filter(
     x=>x.direction===direction))
   }])),
   priceProxy:'Next 5m candle OPEN — unavailable at live signal decision time',
   costProxy:'Fixed fee+slippage each side; no real bid/ask or fill timestamps',
   scope:'Only historical trend+breakout candidates that passed 5m/15m candidate definition. Trend mismatch/no breakout are NOT considered missed directional entries.',
   caveat:'Rejected candidate moving favorably afterward does NOT mean a safely executable trade existed; this retrospective estimate is not actual filtered alerts, win rate, or profit. Never promote to production without prospective confirmed LONG/SHORT evidence.',
   changesLiveSignals:false,ordersSent:0
  },
  regimeStudy:{
   mode:'V110_CLOSED_CANDLE_REGIME_SHADOW',
   policyVersion:V110_REGIME_POLICY.version,
   status:'HISTORICAL_RESEARCH_ONLY',
   byRegime:Object.fromEntries(V110_REGIME_POLICY.validRegimes.map(name=>[name,{
    rejected:summarizeMissedOpportunityRows(rejectedWithForward.filter(x=>x.regime===name)),
    passedExistingEntryGates:summarizeMissedOpportunityRows(acceptedWithForward.filter(x=>x.regime===name))
   }])),
   nextStep:'Validate prospective regimes across symbols, market sessions and unseen days before use in entry rules.',
   noLookaheadRegimeInputs:true,liveChanges:0,ordersSent:0
  },
  executionShadowStudy:{
   mode:'V110_RETROSPECTIVE_ENTRY_COST_STRESS',
   policyVersion:V110_EXECUTION_POLICY.version,
   rejected:summarizeV110ExecutionContext(rejectedWithForward.map(x=>x.execution)),
   passedExistingEntryGates:summarizeV110ExecutionContext(
    acceptedWithForward.map(x=>x.execution)),
   byDirection:Object.fromEntries(dirs.map(direction=>[direction,{
    rejected:summarizeV110ExecutionContext(rejectedWithForward.filter(
     x=>x.direction===direction).map(x=>x.execution)),
    passedExistingEntryGates:summarizeV110ExecutionContext(acceptedWithForward.filter(
     x=>x.direction===direction).map(x=>x.execution))
   }])),
   warning:'Next 5m OPEN and future close are retrospective proxies. Fixed fees, spreads unknown, no executable quotes, fill probability, latency, funding, or actual PnL.',
   liveChanges:0,ordersSent:0
  },
  sensitivity:{
   assumptions:'SHADOW ONLY: same pre-existing technical gates + hypothetical zero-spread market execution and max 10 USDT modeled loss on 500 USDT. No real order book, fills, funding or delays. Current profile is included for comparison.',
   variants:Object.fromEntries(RESEARCH_PROFILES.map(p=>{
    const r=variants[p.name];
    return [p.name,{takeAtr:p.takeAtr,minNetRR:p.minNetRR,
     checked:r.checked,found:r.found,netRRPass:r.netRRPass,
     planEligible:r.planEligible,rejectedNonRisk:r.rejectedNonRisk,
     rejectedLevels:r.rejectedLevels,rejectedCosts:r.rejectedCosts,
     rejectedRisk:r.rejectedRisk,results:aggregate(r.outcomes)}];
   }))
  },
  historicalEconomicStudy:{
   ...summarizeEconomicAlerts(economics),
   assumptions:STUDY_ASSUMPTIONS,
   population:'Filtered historical candidate signals, not sent ntfy alerts',
   disclaimer:'No historical bid/ask, exact account fee, execution or fill data. Economic estimates use optimistic ZERO spread.'
  },
  historicalPullbackStudy:summarizePullbacks(pullbacks),
  assumptions:{
   feeBpsEachSide:feeBps,slippageBpsEachSide:slippageBps,
   entry:'next completed 5m bar OPEN, approximate live quote',
   exit:'first TP/SL level touch within 12 later 5m candles; both in same bar AMBIGUOUS',
   concurrentSignals:'Independently simulated; may overlap; no account capital or portfolio backtest',
   costModel:'taker commission on entry and exit + adverse slippage on both legs; funding omitted'
  },
  sample:{start:five[0].time,end:five.at(-1).closeTime},
  baseline:aggregate(base),
  filtered:aggregate(filtered),
  directions:Object.fromEntries(dirs.map(d=>[d,{
   baseline:aggregate(byDirection[d].base),
   filtered:aggregate(byDirection[d].filtered)
  }]))
 };
}
