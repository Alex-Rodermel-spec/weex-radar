// Research-only linear USDT perpetual economics; no exchange calls or orders.
// All bps are normalized to entry reference notional, not leveraged margin.
// Actual fee/fill evidence is distinct from reference rates and simulated fills.
const finite=Number.isFinite;
const positive=x=>finite(x)&&x>0;
const nonnegative=x=>finite(x)&&x>=0;
const time=Number.isSafeInteger;
const missing=reason=>({state:'UNMEASURED',reason,notTrade:true,automaticPromotion:false});
const rate=(fees,role)=>role==='MAKER'?fees.makerBps:role==='TAKER'?fees.takerBps:null;
export function evaluateRealCost(t){
 if(t?.fillState==='NOT_FILLED')return {state:'NOT_FILLED',notTrade:true,automaticPromotion:false};
 if(t?.fillState!=='HYPOTHETICAL'&&t?.fillState!=='OBSERVED')return missing('FILL_UNKNOWN');
 if(![1,-1].includes(t.direction)||!positive(t.entryReference)||!positive(t.exitReference)||!time(t.entryAt)||!time(t.exitAt)||t.exitAt<=t.entryAt)return missing('INVALID_TRADE');
 const {fees,funding}=t,d=t.direction,e=t.entryReference,x=t.exitReference;
 if(!fees||!['ACCOUNT_VERIFIED','CONTRACT_API','PUBLIC_REFERENCE'].includes(fees.source))return missing('FEE_SOURCE_UNKNOWN');
 const er=rate(fees,t.entryRole),xr=rate(fees,t.exitRole);
 if(!nonnegative(er)||!nonnegative(xr))return missing('FEE_RATE_UNKNOWN');
 let ep,xp;
 if(t.fillState==='OBSERVED'){
  ep=t.entryFill;xp=t.exitFill;
  if(!positive(ep)||!positive(xp))return missing('FILL_PRICE_UNKNOWN');
 }else{
  const c=t.execution;
  if(!c||![c.entrySpreadBps,c.exitSpreadBps,c.entrySlippageBps,c.exitSlippageBps].every(nonnegative))return missing('EXECUTION_COST_UNKNOWN');
  ep=e*(1+d*(c.entrySpreadBps+c.entrySlippageBps)/10000);
  xp=x*(1-d*(c.exitSpreadBps+c.exitSlippageBps)/10000);
  if(!positive(ep)||!positive(xp))return missing('INVALID_EXECUTION_PRICE');
 }
 if(!funding||funding.complete!==true||!time(funding.from)||!time(funding.to)||funding.from>t.entryAt||funding.to<t.exitAt||!Array.isArray(funding.events))return missing('FUNDING_COVERAGE_UNKNOWN');
 let fundingBps=0;const seen=new Set();
 for(const f of funding.events){
  if(!f||!time(f.at)||!finite(f.rateBps)||!positive(f.markPrice)||seen.has(f.at))return missing('INVALID_FUNDING_RECORD');
  seen.add(f.at);
  if(f.at<funding.from||f.at>funding.to)return missing('FUNDING_OUTSIDE_COVERAGE');
  // Minute-based replay cannot establish which side of a settlement an equal timestamp falls on.
  if(f.at===t.entryAt||f.at===t.exitAt)return missing('FUNDING_BOUNDARY_AMBIGUOUS');
  if(f.at>t.entryAt&&f.at<t.exitAt)fundingBps+=d*f.rateBps*f.markPrice/e;
 }
 const grossBps=10000*d*(x-e)/e;
 const executionCostBps=10000*d*((ep-e)+(x-xp))/e;
 const feeBps=(er*ep+xr*xp)/e;
 const totalCostBps=executionCostBps+feeBps+fundingBps;
 const netBps=grossBps-totalCostBps;
 const legacyNetBps=nonnegative(t.legacyCostBps)?grossBps-t.legacyCostBps:null;
 const stressBps=netBps-10;
 if(![grossBps,executionCostBps,feeBps,fundingBps,totalCostBps,netBps,stressBps].every(finite))return missing('INVALID_RESULT');
 return {state:'MEASURED',evidence:t.fillState==='OBSERVED'&&fees.source==='ACCOUNT_VERIFIED'?'OBSERVED_INPUTS':'RESEARCH_ESTIMATE',grossBps,executionCostBps,feeBps,fundingBps,totalCostBps,netBps,legacyNetBps,pairedLiftBps:legacyNetBps===null?null:netBps-legacyNetBps,stressBps,notTrade:true,automaticPromotion:false};
}
// No-fill is not an error and does not become an imaginary trade. Missing records
// are counted separately and cannot improve the paired average via zero imputation.
export function summarizeRealCost(trades){
 const s={expected:0,measured:0,notFilled:0,unmeasured:0,paired:0,netSum:0,stressSum:0,pairedLiftSum:0,observedInputs:0,reasons:{}};
 for(const t of trades){
  const v=evaluateRealCost(t);s.expected++;
  if(v.state==='NOT_FILLED'){s.notFilled++;continue;}
  if(v.state!=='MEASURED'){s.unmeasured++;s.reasons[v.reason]=(s.reasons[v.reason]??0)+1;continue;}
  s.measured++;s.netSum+=v.netBps;s.stressSum+=v.stressBps;s.observedInputs+=Number(v.evidence==='OBSERVED_INPUTS');
  if(v.pairedLiftBps!==null){s.paired++;s.pairedLiftSum+=v.pairedLiftBps;}
 }
 return {...s,meanNetBps:s.measured?s.netSum/s.measured:null,meanStressBps:s.measured?s.stressSum/s.measured:null,meanPairedLiftBps:s.paired?s.pairedLiftSum/s.paired:null,meanPerKnownOpportunityBps:s.measured+s.notFilled?s.netSum/(s.measured+s.notFilled):null,notTrade:true,automaticPromotion:false};
}

// Fixed-trade sensitivity from the already persisted independent review.
// Current public contract fees are scenario assumptions, never historical/account fee proof.
// No entry/exit recalculation, no changes to risk, no portfolio or journal writes.
export function paperCostSensitivity(review,costReference){
 if(!review?.signals)return null;
 const contracts=new Map((costReference?.contracts??[]).map(c=>[c.symbol,c]));
 const cases=[0,5,10,20].map(extraExecutionBps=>({extraExecutionBps,n:0,netEur:0,stressEur:0,oldNetEur:0}));
 const reasons={},unique=new Set();let expected=0,measured=0;
 const exclude=reason=>reasons[reason]=(reasons[reason]??0)+1;
 for(const [id,g] of Object.entries(review.signals))for(const a of Object.values(g.accounts??{})){
  expected++;
  if(!positive(a.notional)||!positive(g.entryPrice)||!positive(a.exitPrice)||!finite(a.net)||!nonnegative(a.cost)||!['LONG','SHORT'].includes(g.direction)){exclude('TRADE_INPUT_UNKNOWN');continue;}
  const d=g.direction==='LONG'?1:-1,gross=a.notional*d*(a.exitPrice/g.entryPrice-1);
  if(Math.abs(gross-a.cost-a.net)>0.00001){exclude('BASELINE_MISMATCH');continue;}
  const c=contracts.get(g.symbol);
  // Public manual rate is a sensitivity scenario only; never assume a missing rate is zero.
  if(!c?.contractFresh||!nonnegative(c.manualTakerBps)){exclude('PUBLIC_FEE_UNKNOWN');continue;}
  const f=g.funding;
  if(f?.state!=='PUBLIC_HISTORY'||!Array.isArray(f.records)){exclude('FUNDING_HISTORY_UNKNOWN');continue;}
  if(f.records.some(r=>r.time===g.entryAt||r.time>=a.exitAt-60000&&r.time<=a.exitAt)){exclude('FUNDING_BOUNDARY_AMBIGUOUS');continue;}
  const funding={complete:true,from:g.entryAt,to:a.exitAt,events:f.records.filter(r=>r.time>=g.entryAt&&r.time<=a.exitAt).map(r=>({at:r.time,rateBps:r.rate*10000,markPrice:r.mark}))};
  const results=cases.map(({extraExecutionBps:e})=>evaluateRealCost({direction:d,entryReference:g.entryPrice,exitReference:a.exitPrice,entryAt:g.entryAt,exitAt:a.exitAt,entryRole:'TAKER',exitRole:'TAKER',fillState:'HYPOTHETICAL',fees:{makerBps:c.manualMakerBps,takerBps:c.manualTakerBps,source:'PUBLIC_REFERENCE'},execution:{entrySpreadBps:e/2,exitSpreadBps:e/2,entrySlippageBps:0,exitSlippageBps:0},funding,legacyCostBps:a.cost/a.notional*10000}));
  const bad=results.find(v=>v.state!=='MEASURED');if(bad){exclude(bad.reason);continue;}
  measured++;unique.add(id);const k=a.notional/10000;
  for(let i=0;i<cases.length;i++){const z=cases[i],r=results[i];z.n++;z.netEur+=k*r.netBps;z.stressEur+=k*r.stressBps;z.oldNetEur+=a.net;}
 }
 return {policy:'fixed-trade-cost-sensitivity-v1',expected,measured,unmeasured:expected-measured,uniqueSignals:unique.size,reasons,cases,notTrade:true,automaticPromotion:false,notAccountFees:true,notActualFills:true,fundingCoverageVerified:false,notes:'Public fee scenario, hypothetical extra round-trip execution costs; funding uses reported public history assuming coverage. Same closed trades, no strategy changes; leverage copies correlated. No executable P&L or independent holdout.'};
}
