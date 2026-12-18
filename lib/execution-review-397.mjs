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
