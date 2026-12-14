// Prospective SHADOW only. Same canonical entry/exit, no account, notifications,
// order routing or change to #353. Never a verified exchange liquidation model.
import {baselineExecution} from './canonical-timing.mjs';
import {MEMORY_SYMBOLS} from '../memory-universe.mjs';
const M=60000,DAY=1440*M,H=30,POLICY='adaptive-leverage-shadow-354-v1';
export const LEVERAGE_ARMS=Object.freeze([1,5,10,20,30,50]);
const MARGIN=5,RISK=.25,STRESS=10,BUFFER=50;
const int=Number.isSafeInteger,pos=x=>Number.isFinite(x)&&x>0;
const inc=(x,k)=>x[k]=(x[k]??0)+1;
const phases=['TRAIN','HOLDOUT','FORWARD'];
const phase=(s,t)=>t<s.since+7*DAY?'TRAIN':t<s.since+14*DAY?'HOLDOUT':'FORWARD';
function levels(p,entry){
 if(![1,-1].includes(p?.d)||![entry,p.stop,p.target].every(pos)||!Number.isFinite(p.cost)||p.cost<0||p.d*(entry-p.stop)<=0||p.d*(p.target-entry)<=0)return null;
 return {risk:10000*p.d*(1-p.stop/entry)+p.cost,reward:10000*p.d*(p.target/entry-1)-p.cost};
}
function allowed(L,c){return Number.isInteger(L)&&L>=c.min&&L<=c.max;}
function sizing(p,entry,L,c){
 const q=levels(p,entry);if(!q||!allowed(L,c)||q.reward<=0)return null;
 const fixedNotional=MARGIN*L,stopRisk=fixedNotional*(q.risk+STRESS)/10000;
 const bufferOK=q.risk+BUFFER<=5000/L;
 const riskNotional=bufferOK?Math.min(fixedNotional,RISK*10000/(q.risk+STRESS)):0;
 return {leverage:L,bufferOK,riskBps:q.risk,rewardBps:q.reward,fixedNotional,fixedRisk:stopRisk,riskNotional,riskMargin:riskNotional/L,riskPlanned:riskNotional*(q.risk+STRESS)/10000};
}
// Select the LOWEST leverage that fits the risk-sized exposure in the $5
// reference margin; otherwise the best feasible smaller exposure. No price
// outcome, signal strength, future candle or later contract data is consulted.
export function freezeLeverage(p,costReference,now){
 const q=levels(p,p?.level);
 if(!q||q.reward<=0)return {state:'PLAN_INVALID',selected:null};
 const c=costReference?.contracts?.[p.symbol];
 if(costReference?.contractState!=='FETCHED'||!c||!int(c.at)||c.at>now||now-c.at>120*M||!pos(c.minLeverage)||!pos(c.maxLeverage)||c.minLeverage>c.maxLeverage)return {state:'CONTRACT_UNVERIFIED',selected:null};
 const contract={min:Math.max(1,Math.ceil(c.minLeverage)),max:Math.min(50,Math.floor(c.maxLeverage)),at:c.at};
 let best=null;
 for(let L=contract.min;L<=contract.max;L++){
  const a=sizing(p,p.level,L,contract);
  if(a?.riskNotional>0&&(!best||a.riskNotional>best.riskNotional+1e-8))best=a;
 }
 return {state:best?'SHADOW_SELECTED':'NO_FEASIBLE_LEVERAGE',selected:best?.leverage??null,contract,plannedRiskBps:q.risk,plannedRewardBps:q.reward};
}
const blank=()=>({expected:0,measured:0,missing:0,invalidated:0,unavailable:0,bufferRejected:0,fixedMarginRiskExceeded:0,fixedNet:0,fixedWins:0,fixedRiskSum:0,riskNet:0,riskStressNet:0,riskMeasured:0,riskWins:0,riskMarginSum:0,riskNotionalSum:0,gapLossBeyondBudget:0});
const cohort=()=>Object.fromEntries([...LEVERAGE_ARMS.map(x=>'X'+x),'ADAPTIVE'].map(k=>[k,blank()]));
function record(s,p,execution){
 const g=s.cohorts[p.phase],net=execution?.netBps,measured=execution?.state==='MODEL_CLOSED'&&Number.isFinite(net),skipped=execution?.state==='MODEL_SKIPPED';
 const summary={id:p.id,symbol:p.symbol,direction:p.d===1?'LONG':'SHORT',plannedEntryAt:p.first,selected:p.frozen.selected,selectionState:p.frozen.state,result:measured?'MEASURED':skipped?'INVALIDATED':'MISSING_PATH',netBps:measured?net:null,adaptiveNet:null,adaptiveMargin:null,adaptiveRisk:null,portfolioAllocated:false};
 for(const [k,L] of [...LEVERAGE_ARMS.map(x=>['X'+x,x]),['ADAPTIVE',p.frozen.selected]]){
  const z=g[k];z.expected++;
  if(skipped){z.invalidated++;continue;}
  if(!measured){z.missing++;continue;}
  if(!p.frozen.contract||!allowed(L,p.frozen.contract)){z.unavailable++;continue;}
  const a=sizing(p,execution.entryPrice,L,p.frozen.contract);
  if(!a){z.invalidated++;continue;}
  z.measured++;z.fixedNet+=a.fixedNotional*net/10000;z.fixedWins+=Number(net>0);z.fixedRiskSum+=a.fixedRisk;
  if(a.fixedRisk>RISK+1e-8)z.fixedMarginRiskExceeded++;
  if(!a.bufferOK){z.bufferRejected++;continue;}
  if(!(a.riskNotional>0)){z.invalidated++;continue;}
  const usd=a.riskNotional*net/10000;
  z.riskMeasured++;z.riskNet+=usd;z.riskStressNet+=a.riskNotional*(net-STRESS)/10000;z.riskWins+=Number(usd>0);z.riskMarginSum+=a.riskMargin;z.riskNotionalSum+=a.riskNotional;
  if(usd< -RISK-1e-8)z.gapLossBeyondBudget++;
  if(k==='ADAPTIVE'){summary.adaptiveNet=usd;summary.adaptiveMargin=a.riskMargin;summary.adaptiveRisk=a.riskPlanned;}
 }
 s.resolved++;s.recent.push(summary);s.recent=s.recent.slice(-10);
}
export function stepLeverageShadow(prior,timing,rows,costReference,slot,now){
 if(!int(slot)||slot%M||!int(now)||now<slot||now>=slot+M||prior?.slot>=slot)return prior??null;
 const s=prior?.policy===POLICY?structuredClone(prior):{policy:POLICY,since:slot,slot:slot-M,cycles:0,missingCycles:0,inputMissing:0,offered:0,resolved:0,capacityRefused:0,pending:[],cohorts:Object.fromEntries(phases.map(k=>[k,cohort()])),reasons:{},selectedCounts:{},recent:[]};
 s.cycles++;s.missingCycles+=Math.max(0,(slot-s.slot)/M-1);s.slot=slot;
 const by=new Map();for(const r of rows??[])by.set(r.symbol,by.has(r.symbol)?null:r);
 const keep=[];
 for(const p of s.pending){
  if(slot<p.first+H*M){keep.push(p);continue;}
  const v=baselineExecution(p,by.get(p.symbol),slot);
  if(!['MODEL_CLOSED','MODEL_SKIPPED'].includes(v.state)&&slot<p.first+(H+3)*M){keep.push(p);continue;}
  record(s,p,v);
 }
 s.pending=keep;
 if(timing?.slot!==slot){s.inputMissing++;return s;}
 for(const p of timing.pending??[]){
  if(p.checkFrom!==slot||p.observedAt!==now||!MEMORY_SYMBOLS.includes(p.symbol)||!(p.plan?.rewardBps>0)||s.pending.some(x=>x.id===p.id))continue;
  s.offered++;
  if(s.pending.length>=128){s.capacityRefused++;continue;}
  const {id,symbol,d,first,checkFrom,level,stop,take1,target,cost}=p;
  const seed={id,symbol,d,first,checkFrom,level,stop,take1,target,cost};
  const frozen=freezeLeverage(seed,costReference,now);
  inc(s.reasons,frozen.state);if(frozen.selected!==null)inc(s.selectedCounts,'X'+frozen.selected);
  s.pending.push({...seed,frozen,phase:phase(s,slot)});
 }
 return s;
}
export function leverageShadowView(s,now){
 if(s?.policy!==POLICY)return null;
 return {policy:POLICY,state:now-s.slot>=3*M?'STALE':'SHADOW',slot:s.slot,since:s.since,phase:phase(s,s.slot),cycles:s.cycles,missingCycles:s.missingCycles,inputMissing:s.inputMissing,offered:s.offered,resolved:s.resolved,pending:s.pending.length,capacityRefused:s.capacityRefused,referenceMargin:MARGIN,referenceRisk:RISK,stressBps:STRESS,selectionCounts:s.selectedCounts,reasons:s.reasons,cohorts:s.cohorts,recent:s.recent,notTrade:true,ordersSent:0,changesPortfolio:false,automaticPromotion:false,fundingVerified:false,liquidationVerified:false,notes:'Same frozen canonical DELAY_0 path; $5 margin illustration without risk cap versus capped $0.25 planned stop risk with 10bps stress. Raw fixed-margin PnL not executable. X1–X50 integer selector respects fresh public min/max leverage and a conservative half-bankruptcy-distance proxy with 50bps buffer. No actual maintenance tiers, mark-price liquidation, lot rounding or funding verified. No selection promoted. Overlapping independent observations, not portfolio return.'};
}
