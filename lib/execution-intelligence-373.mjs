// #373 isolated offline research only. No imports, network, scheduler, account, promotion or production hooks.
const finite=Number.isFinite,integer=Number.isSafeInteger;
export function makerReplay373(order,feed){
 const out={policy:'maker-queue-proxy-373-v1',notTrade:true,automaticPromotion:false,eligible:false,fillUnits:0,queueAheadUnits:null,status:'UNKNOWN'};
 const fail=reason=>({...out,reason});
 if(!order||!['LONG','SHORT'].includes(order.side)||typeof order.symbol!=='string'||!order.symbol||![order.limitTicks,order.qtyUnits,order.startAt,order.ttlMs].every(integer)||order.limitTicks<=0||order.qtyUnits<=0||order.startAt<0||order.ttlMs<=0||order.ttlMs>900000||!integer(order.startAt+order.ttlMs))return fail('INVALID_ORDER');
 const end=order.startAt+order.ttlMs,b=feed?.book;
 // feed is a normalized, externally attested capture, not a candle or REST poll.
 if(!b||b.symbol!==order.symbol||!integer(b.at)||b.at>order.startAt||order.startAt-b.at>1000||![b.bidTicks,b.askTicks,b.levelTicks,b.levelUnits].every(integer)||b.bidTicks<=0||b.askTicks<=b.bidTicks||b.levelTicks!==order.limitTicks||b.levelUnits<0||b.levelKnown!==true||b.side!==order.side)return fail('BOOK_UNKNOWN');
 if(order.side==='LONG'?order.limitTicks>=b.askTicks:order.limitTicks<=b.bidTicks)return {...out,status:'REJECTED',reason:'POST_ONLY_MARKETABLE'};
 if(!feed.coverage||feed.coverage.complete!==true||!integer(feed.coverage.from)||!integer(feed.coverage.to)||feed.coverage.from>order.startAt||feed.coverage.to<end||!Array.isArray(feed.events)||feed.events.length>50000)return fail('CAPTURE_INCOMPLETE');
 let ahead=b.levelUnits,filled=0,last=order.startAt,firstFillAt=null,lastFillAt=null,through=0;const ids=new Set();
 const result=(status,reason,at)=>({...out,status,reason,at,fillUnits:filled,queueAheadUnits:ahead,firstFillAt,lastFillAt,tradeThroughIgnored:through});
 // Validate the full capture before crediting any result; gaps and ambiguous ordering invalidate it.
 for(const e of feed.events){
  if(!e||e.symbol!==order.symbol||!integer(e.at)||e.at<last||e.at<=order.startAt||e.at>=end||typeof e.id!=='string'||!e.id||ids.has(e.id))return fail('EVENT_ORDER_OR_ID_INVALID');
  last=e.at;ids.add(e.id);
  if(e.kind==='GAP')return fail('CAPTURE_GAP');
  if(e.kind==='INVALIDATE')continue;
  if(e.kind!=='TRADE'||!integer(e.priceTicks)||e.priceTicks<=0||!integer(e.qtyUnits)||e.qtyUnits<=0||!['BUY','SELL'].includes(e.aggressor))return fail('TRADE_UNVERIFIED');
 }
 for(const e of feed.events){
  if(e.kind==='INVALIDATE')return result(filled?'PARTIAL_CANCELLED':'CANCELLED','SCENARIO_INVALIDATED',e.at);
  if(e.aggressor!==(order.side==='LONG'?'SELL':'BUY'))continue;
  if(e.priceTicks!==order.limitTicks){
   if(order.side==='LONG'?e.priceTicks<order.limitTicks:e.priceTicks>order.limitTicks)through++;
   continue;
  }
  const consumed=Math.min(ahead,e.qtyUnits);ahead-=consumed;
  const got=Math.min(order.qtyUnits-filled,e.qtyUnits-consumed);
  if(got>0){filled+=got;firstFillAt??=e.at;lastFillAt=e.at;}
  if(filled===order.qtyUnits)return result('FILLED_PROXY','QUEUE_VOLUME_CONSUMED',e.at);
 }
 return result(filled?'PARTIAL_EXPIRED':'EXPIRED','TTL',end);
}

export function executionNet373(x){
 const bad=reason=>({state:'UNKNOWN',reason,net:null,eligible:false,notTrade:true});
 if(!x||!['LONG','SHORT'].includes(x.side)||![x.entry,x.exit,x.quantity].every(v=>finite(v)&&v>0)||![x.entryFeeRate,x.exitFeeRate].every(v=>finite(v)&&v>=0&&v<1)||x.feeSourceVerified!==true||x.fundingCoverageVerified!==true||!finite(x.fundingCash)||!finite(x.otherCost)||x.otherCost<0)return bad('COST_OR_FUNDING_UNVERIFIED');
 const gross=(x.side==='LONG'?1:-1)*(x.exit-x.entry)*x.quantity;
 const fees=(x.entry*x.entryFeeRate+x.exit*x.exitFeeRate)*x.quantity;
 const net=gross-fees+x.fundingCash-x.otherCost;
 if(![gross,fees,net].every(finite))return bad('INVALID_TOTAL');
 return {state:'MODELED',gross,fees,fundingCash:x.fundingCash,otherCost:x.otherCost,net,eligible:false,notTrade:true};
}

export function critique373(e){
 const missing=[],flags=[];
 if(!e||typeof e!=='object')return {state:'UNKNOWN',missing:['EVIDENCE'],flags,notTrade:true,automaticPromotion:false};
 for(const [key,flag] of [['fresh','STALE_DATA'],['sessionOpen','SESSION_CLOSED'],['structureIntact','STRUCTURE_INVALIDATED']]){
  if(typeof e[key]!=='boolean')missing.push(key);else if(!e[key])flags.push(flag);
 }
 for(const key of ['netReward','netRisk','roomNet','atrBps','costBps','chaseAtr'])if(!finite(e[key]))missing.push(key);
 if(finite(e.netReward)&&e.netReward<=0)flags.push('TARGET_BELOW_COST');
 if(finite(e.netRisk)&&e.netRisk<=0)flags.push('INVALID_RISK');
 if(finite(e.netRisk)&&e.netRisk>0&&finite(e.netReward)&&e.netReward/e.netRisk<1)flags.push('NET_RR_BELOW_ONE');
 if(finite(e.roomNet)&&e.roomNet<=0)flags.push('ROOM_BELOW_COST');
 if(finite(e.atrBps)&&finite(e.costBps)&&e.atrBps<=e.costBps)flags.push('ATR_BELOW_COST');
 if(finite(e.chaseAtr)&&e.chaseAtr>.25)flags.push('CHASE_ABOVE_RESEARCH_THRESHOLD');
 return {state:missing.length?'UNKNOWN':flags.length?'COUNTEREVIDENCE':'NO_LISTED_COUNTEREVIDENCE',missing,flags,notTrade:true,automaticPromotion:false};
}

export function correlationAlternative373(overlap,requestedRisk,remainingRisk){
 if(!finite(requestedRisk)||requestedRisk<=0||!finite(remainingRisk)||remainingRisk<0)return {state:'UNKNOWN',risk:0,notTrade:true,automaticPromotion:false};
 const state=overlap?.state;
 // Existing production block remains; HALF is a separately testable hypothesis only.
 const risk=state==='MEASURED'?Math.min(requestedRisk,remainingRisk):state==='CONCENTRATED'&&finite(overlap.highest?.r)&&overlap.highest.r>=.75?Math.min(requestedRisk/2,remainingRisk):0;
 return {state:risk>0?(state==='CONCENTRATED'?'SHADOW_HALF':'SHADOW_FULL'):'SHADOW_REJECT',risk,notTrade:true,automaticPromotion:false};
}

export function dailyDiagnosis373(history,from,to){
 if(!Array.isArray(history)||!integer(from)||!integer(to)||from>=to||to-from>26*3600000||history.length>100000)return {state:'UNKNOWN',notTrade:true};
 const rows=history.filter(x=>integer(x?.exitAt)&&x.exitAt>=from&&x.exitAt<to);
 const byReason={},bySide={LONG:{n:0,netBeforeFunding:0},SHORT:{n:0,netBeforeFunding:0}},ids=new Set();let invalid=history.filter(x=>!integer(x?.exitAt)).length,unknownFunding=0,netBeforeFunding=0,funding=0,wins=0,losses=0,flat=0;
 for(const x of rows){
  if(typeof x.id!=='string'||!x.id||ids.has(x.id)||!finite(x.netBeforeFunding)||!['LONG','SHORT'].includes(x.direction)){invalid++;continue;}
  ids.add(x.id);netBeforeFunding+=x.netBeforeFunding;
  const r=typeof x.reason==='string'&&/^[A-Z0-9_]{1,60}$/.test(x.reason)?x.reason:'UNKNOWN';
  byReason[r]??={n:0,netBeforeFunding:0};byReason[r].n++;byReason[r].netBeforeFunding+=x.netBeforeFunding;
  bySide[x.direction].n++;bySide[x.direction].netBeforeFunding+=x.netBeforeFunding;
  if(x.netBeforeFunding>0)wins++;else if(x.netBeforeFunding<0)losses++;else flat++;
  if(x.fundingState==='PUBLIC_HISTORY'&&finite(x.estimatedFunding))funding+=x.estimatedFunding;else unknownFunding++;
 }
 return {state:invalid?'INCOMPLETE':'DIAGNOSTIC',from,to,n:ids.size,invalid,unknownFunding,netBeforeFunding,netWithEstimatedFunding:invalid||unknownFunding?null:netBeforeFunding+funding,wins,losses,flat,byReason,bySide,causalClaims:false,notTrade:true,automaticPromotion:false};
}

export function recoveryEvidence373(e){
 const missing=['archiveHashVerified','externalCopyVerified','restoreReadbackVerified','rollbackTestVerified','paperHaltTestVerified','positionReconciliationVerified'].filter(k=>e?.[k]!==true);
 return {state:missing.length?'NOT_VERIFIED':'EVIDENCE_REPORTED',missing,notTrade:true,automaticPromotion:false,ordersSent:0};
}

// Offline TRAIN-only combined horizon/cost diagnostic; never a trade signal.
export function horizonCostSensitivity373(study){
 const flags={notTrade:true,automaticPromotion:false,changesPortfolio:false,ordersSent:0,actualCostsVerified:false,fundingVerified:false,actualFillsVerified:false,portfolioVerified:false};
 const unavailable=reason=>({...flags,state:'UNAVAILABLE',reason});
 if(study?.phase!=='TRAIN'||!study.cohorts?.TRAIN)return unavailable('TRAIN_ONLY');
 const groups=study.cohorts.TRAIN,arms=['BASE_30','H60','H120','H240'],costs=[4,6,10,16,20,28],baseline=groups.BASE_30;
 if(!baseline)return unavailable('BASELINE_MISSING');
 const output=[];
 for(const arm of arms){
  const m=groups[arm];
  if(!m||![m.expected,m.measured,m.skipped,m.missing,m.paired].every(x=>integer(x)&&x>=0)||m.expected<=0||m.measured<=0||m.measured+m.skipped+m.missing!==m.expected||m.missing!==0||m.paired!==m.expected||![m.gross,m.net,m.cost].every(finite)||m.cost<0||Math.abs(m.net+m.cost-m.gross)>1e-6*Math.max(1,Math.abs(m.gross),Math.abs(m.cost)))return unavailable('INCOMPLETE_OR_UNRECONCILED_'+arm);
  if(['expected','measured','skipped','missing','paired'].some(k=>m[k]!==baseline[k]))return unavailable('UNEQUAL_AGGREGATE_COVERAGE_'+arm);
  const gross=m.gross/m.measured;
  output.push({arm,expected:m.expected,measured:m.measured,skipped:m.skipped,missing:m.missing,observedNetBpsPerTrade:m.net/m.measured,observedCostBpsPerTrade:m.cost/m.measured,breakEvenCostBps:gross,breakEvenWith10BpsStress:gross-10,
   grid:costs.map(cost=>({hypotheticalAllInCostBps:cost,netBpsPerTrade:gross-cost,netBpsPerOpportunity:(m.gross-cost*m.measured)/m.expected,stressNetBpsPerOpportunity:(m.gross-(cost+10)*m.measured)/m.expected}))});
 }
 return {...flags,state:'AGGREGATE_SENSITIVITY_ONLY',phase:'TRAIN',rows:output,notes:'Reprices completed modeled paths at fixed hypothetical round-trip all-in costs; not an actual Maker replay. Same aggregate counts and paired coverage do not independently prove identical order fills. No fee reduction, eligibility, execution, funding, allocation or holding-time changes are simulated. No nomination.'};
}
