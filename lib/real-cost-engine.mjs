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
