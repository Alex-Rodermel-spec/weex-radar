import {ledger372} from './financial-reporting-372.mjs';
import {MEMORY_SYMBOLS} from '../memory-universe.mjs';
// Observations from the existing virtual history. No causal inference or
// selection authority, no account requests, no additional data collection.
const M=60000,finite=Number.isFinite;
export function lossReview397(pilot,slot){
 const flags={notTrade:true,ordersSent:0,changesPortfolio:false,fundingVerified:false,causalClaims:false};
 if(!Number.isSafeInteger(slot)||pilot?.slot!==slot||!Array.isArray(pilot.history))return {...flags,state:'UNAVAILABLE'};
 const totals=()=>({n:0,losses:0,net:0,modeledCost:0,gross:0,wrongDirection:0,costErased:0,timeLoss:0,stopLoss:0,chasedLoss:0,chaseMeasured:0,chaseMissing:0});
 const all=totals(),hour=totals(),groups={},recent=[];
 for(const h of pilot.history){
  if(![h.netBeforeFunding,h.notional,h.costBps,h.exitAt].every(finite)||h.notional<=0||h.costBps<0||!['LONG','SHORT'].includes(h.direction)||h.exitAt>slot)continue;
  const cost=h.notional*h.costBps/10000,gross=h.netBeforeFunding+cost,loss=h.netBeforeFunding<0,d=h.direction==='LONG'?1:-1,chase=finite(h.entryPrice)&&h.entryPrice>0&&finite(h.plannedLevel)&&h.plannedLevel>0?10000*d*(h.entryPrice/h.plannedLevel-1):null;
  const tags={wrongDirection:loss&&gross<0,costErased:loss&&gross>=0,timeLoss:loss&&h.reason==='TIME',stopLoss:loss&&['STOP','STOP_GAP'].includes(h.reason),chasedLoss:loss&&chase!==null&&chase>8};
  const add=q=>{q.n++;q.losses+=Number(loss);q.net+=h.netBeforeFunding;q.modeledCost+=cost;q.gross+=gross;q.chaseMeasured+=Number(chase!==null);q.chaseMissing+=Number(chase===null);for(const k of Object.keys(tags))q[k]+=Number(tags[k]);};
  add(all);add(groups[h.symbol+'/'+h.direction]??=totals());
  if(h.exitAt>slot-60*M)add(hour);
  if(loss)recent.push({id:h.id,symbol:h.symbol,direction:h.direction,exitAt:h.exitAt,reason:h.reason,net:h.netBeforeFunding,gross,modeledCost:cost,chaseBps:chase,observations:Object.keys(tags).filter(k=>tags[k])});
 }
 return {...flags,state:'OBSERVED',sourceSlot:slot,all,hour,groups,recent:recent.slice(-12),incident:hour.losses>=3&&hour.net<=-.5,incidentThreshold:{losses:3,netUSD:-.5,windowMinutes:60},notes:'Wrong direction means negative gross at modeled exit, not a proven forecast error. Chase is relative to planned entry. Tags overlap; missing entry/plan price only excludes chase analysis, not accounting. Costs modeled, funding unknown.'};
}
const ids=['BASE_30','ATR_COST','ATR_CHASE_ROOM_30','ATR_DIRECT_120','ATR_RETEST_60','ATR_RETEST_120','ATR_RETEST_240','ATR_RETEST_DECAY_120','ATR_RETEST_PROTECT_120'];
export function preliminary397(s){
 const flags={notTrade:true,ordersSent:0,automaticPromotion:false,changesPortfolio:false,independentValidation:false,fundingVerified:false};
 if(s?.policy!=='entry-exit-370-v1'||s.state==='INCOMPLETE'||!s.cohorts?.TRAIN)return {...flags,state:'UNAVAILABLE'};
 const groups={};
 for(const [key,g] of Object.entries(s.cohorts.TRAIN)){
  if(!/^(CRYPTO|METALS|FX|EQUITY)\/(LONG|SHORT)$/.test(key))continue;
  const ranked=[];
  for(const id of ids){
   const q=g[id];if(!q||![q.expected,q.measured,q.paired,q.missing,q.net,q.stress,q.pairedNet,q.pairedStress].every(finite)||q.expected<=0||q.measured<1||q.measured>q.expected||q.paired<.8*q.expected||q.paired>q.expected||q.missing<0||q.missing>.2*q.expected)continue;
   ranked.push({id,expected:q.expected,measured:q.measured,stressPerOpportunity:q.stress/q.expected,pairedStressPerOpportunity:q.pairedStress/q.expected,positive:q.net>0&&q.stress>0&&q.pairedNet>0&&q.pairedStress>0});
  }
  ranked.sort((a,b)=>b.pairedStressPerOpportunity-a.pairedStressPerOpportunity||a.id.localeCompare(b.id));
  groups[key]={state:ranked.length?'PARTIAL_TRAIN_SCREEN':'INSUFFICIENT_SAMPLE',best:ranked[0]??null,positiveHypothesis:ranked.find(x=>x.positive&&x.measured>=10)?.id??null,ranked};
 }
 return {...flags,state:'PARTIAL_TRAIN_ONLY',sourceSlot:s.slot,method:'BOUNDED_GRID_EQUIVALENT',minMeasured:1,minPositiveHypothesis:10,groups,notes:'Exploratory ranking even for one measured fill; require at least ten for a positive hypothesis. Local deterministic ranking of fixed non-maker hypotheses by paired stress per opportunity, not an Optuna worker or independent validation. No changes to full TRAIN.'};
}


// Retrospective economic screen of the original closed fills only. Use a fixed
// first 72h boundary (not a moving percentile), never learn from a crossing
// trade or change the execution portfolio. This is not a portfolio replay.
export function cohortEconomics407(pilot,slot){
 const flags={notTrade:true,ordersSent:0,changesPortfolio:false,automaticPromotion:false,independentValidation:false,fundingVerified:false,actualCostsVerified:false};
 const l=ledger372(pilot),day=86400000,min=10,days=3;
 if(!l||l.asOf!==slot||l.records.some(r=>!finite(r.stress)))return {...flags,state:'SOURCE_UNAVAILABLE'};
 const boundary=l.start+3*day,active=new Set(MEMORY_SYMBOLS),train=[],holdout=[];let crossing=0,retired=0;
 for(const r of l.records){
  if(!active.has(r.symbol)){retired++;continue;}
  if(r.exitAt<boundary)train.push(r);else if(r.entryAt>=boundary)holdout.push(r);else crossing++;
 }
 const totals=h=>{let net=0,stress=0,cost=0,gains=0,loss=0;for(const x of h){net+=x.net;stress+=x.stress;cost+=x.cost;gains+=Math.max(0,x.net);loss+=Math.max(0,-x.net);}
  return {trades:h.length,days:new Set(h.map(x=>Math.floor(x.exitAt/day))).size,net,stress,cost,pf:loss>0?gains/loss:null};};
 const pass=q=>q.trades>=min&&q.days>=days&&q.net>0&&q.stress>0&&finite(q.pf)&&q.pf>=1.25;
 const trainComplete=slot>=boundary,holdoutComplete=slot>=boundary+3*day;
 const cohorts={},nominees=[],research=[];
 for(const symbol of MEMORY_SYMBOLS)for(const direction of ['LONG','SHORT']){
  const key=symbol+'/'+direction,match=x=>x.symbol===symbol&&x.direction===direction,t=totals(train.filter(match)),h=totals(holdout.filter(match));
  const nomination=trainComplete&&pass(t),review=nomination&&holdoutComplete&&pass(h);
  if(nomination)nominees.push(key);if(review)research.push(key);
  cohorts[key]={train:t,holdout:h,status:!trainComplete?'TRAIN_OPEN':!nomination?(t.trades<min||t.days<days?'INSUFFICIENT_TRAIN':'TRAIN_REJECTED'):!holdoutComplete?'HOLDOUT_OPEN':h.trades<min||h.days<days?'INSUFFICIENT_HOLDOUT':review?'FORWARD_RESEARCH_ONLY':'HOLDOUT_REJECTED'};
 }
 const selected=new Set(nominees),qualifiedFills=holdout.filter(x=>selected.has(x.symbol+'/'+x.direction));
 return {...flags,state:!trainComplete?'TRAIN_OPEN':!nominees.length?'NO_TRAIN_NOMINEE':!holdoutComplete?'HOLDOUT_OPEN':research.length?'FORWARD_RESEARCH_ONLY':'NO_SCREEN_SURVIVOR',sourceSlot:slot,historyCount:l.records.length,sourceSha256:l.sourceSha256,trainingEnd:boundary,holdoutMinEnd:boundary+3*day,thresholds:{minTradesPerSide:min,minExitDays:days,minPF:1.25,positiveNet:true,positiveStress:true},retired,crossing,train:totals(train),holdout:totals(holdout),selectedHoldout:totals(qualifiedFills),noTradeBenchmark:{trades:0,net:0,stress:0},nominees,research,cohorts,notes:'Exploratory retrospective split, not untouched validation. Only original executed paper fills, no capital reallocation or counterfactual fills. Nominees determined solely by first 72h; no qualification or trading authority. Existing independent portfolio gate remains mandatory.'};
}

// #408: deterministic fixed-fill exposure audit. Entry-time admission only;
// never read skipped trade outcomes to decide which position is admitted.
// This is not a re-simulation of capital, correlation or open-price drawdown.
export function capacityAudit408(pilot,slot){
 const flags={notTrade:true,ordersSent:0,changesPortfolio:false,automaticPromotion:false,independentValidation:false,fundingVerified:false,actualCostsVerified:false};
 const l=ledger372(pilot),caps=[3,5,8,30],day=86400000;
 if(!l||l.asOf!==slot||l.records.some(r=>!finite(r.stress)))return {...flags,state:'SOURCE_UNAVAILABLE'};
 const boundary=l.start+3*day;
 const replay=(rows,cap)=>{const ordered=rows.slice().sort((a,b)=>a.entryAt-b.entryAt||a.id.localeCompare(b.id)),selected=[],open=[];let peakOpen=0,skipped=0;
  for(const r of ordered){for(let i=open.length-1;i>=0;i--)if(open[i].exitAt<r.entryAt)open.splice(i,1);if(open.length>=cap){skipped++;continue;}open.push(r);selected.push(r);peakOpen=Math.max(peakOpen,open.length);}
  const exits=selected.slice().sort((a,b)=>a.exitAt-b.exitAt||a.id.localeCompare(b.id));let net=0,stress=0,peak=0,dd=0;
  for(let i=0;i<exits.length;){const t=exits[i].exitAt;let delta=0;while(i<exits.length&&exits[i].exitAt===t){delta+=exits[i].net;stress+=exits[i].stress;i++;}net+=delta;peak=Math.max(peak,net);dd=Math.max(dd,peak-net);}
  return {offered:rows.length,trades:selected.length,skipped,peakOpen,net,stress,closedBalanceDrawdown:dd};};
 const train=l.records.filter(r=>r.exitAt<boundary),later=l.records.filter(r=>r.entryAt>=boundary),rows=Object.fromEntries(caps.map(c=>[c,{all:replay(l.records,c),train:replay(train,c),later:replay(later,c)}]));
 return {...flags,state:'HISTORICAL_FIXED_FILL_ONLY',sourceSlot:slot,historyCount:l.records.length,trainingEnd:boundary,crossing:l.records.length-train.length-later.length,currentCap:pilot.maxConcurrent??null,prospectiveCandidate:'DYN_CAP3',prospectiveLimit:3,prospectiveStarts:'NEXT_FROZEN_DYNAMIC_TRAIN',caps:rows,notes:'Same recorded notional and net before funding. Fixed chronological entry order with ID tiebreak; simultaneous exits release only after entries. Missing alternative fills, balance/risk redistribution and mark-to-market DD not reconstructed; no causal PnL or independent proof. Cap 3 is a risk hypothesis, not a selected strategy.'};
}
