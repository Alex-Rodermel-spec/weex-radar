// Read-only evidence of automatic research, never a strategy or trade permission.
const M=60000,WINDOW=10080,BASE='DYN_RR1';
const n=x=>Number.isFinite(x)?x:null;
const validSlot=x=>Number.isSafeInteger(x)&&x%M===0;
const usd=x=>n(x);
// Conservative corroboration of recorded Gatekeeper decision; never approves paper execution.
const corroborated=(x,b,min)=>!!(x&&b&&x.state==='MODEL_RUNNING'&&b.state==='MODEL_RUNNING'&&!x.halt&&!b.halt&&x.trades>=min&&x.days>=3&&x.net>0&&x.stress>0&&x.net>b.net&&x.stress>b.stress&&x.pf>=1.25&&Number.isFinite(x.drawdown)&&x.drawdown<=12.5&&x.drawdown<=Math.max(1,b.drawdown));
const summarize=(x,b)=>({trades:n(x.trades),netUSD:usd(x.net),stressUSD:usd(x.stress),drawdownUSD:usd(x.drawdown),profitFactor:n(x.pf),missingCycles:n(x.missing),halt:x.halt??null,
 deltaNetUSD:n(x.net)===null||n(b.net)===null?null:x.net-b.net,deltaStressUSD:n(x.stress)===null||n(b.stress)===null?null:x.stress-b.stress});
export function evolutionEvidence382(v){
 const flags={policy:'weex-evolution-evidence-382-v1',notTrade:true,ordersSent:0,changesPortfolio:false,actualProfitProven:false};
 if(v?.state!=='FRESH'||!validSlot(v.slot)||!Number.isFinite(v.completedAt)||!Number.isFinite(v.generatedAt)||v.generatedAt<v.completedAt||v.generatedAt-v.completedAt>3*M)return {...flags,state:'UNAVAILABLE_OR_STALE'};
 const d=v.dynamicDesk,p=v.unifiedPilot,f=v.financial372,s=v.entryExit370,r=v.researchRecovery376?.studies,a=v.astra;
 const current=d?.slot===v.slot&&d.universeSize===v.configured&&['TRAIN','HOLDOUT','MONITOR'].includes(d.phase);
 const b=current?d.arms?.[BASE]:null;
 const arms=Object.fromEntries(Object.entries(current?d.arms??{}:{}).filter(([k,x])=>b&&validSlot(x?.startAt)&&x.startAt===b.startAt&&x.maxConcurrent===b.maxConcurrent&&x.leverage===b.leverage).map(([k,x])=>[k,summarize(x,b)]));
 const candidate=d?.active!==BASE&&typeof d?.active==='string'?d.active:null;
 const paperSelected=!!(current&&candidate&&d.phase==='MONITOR'&&d.status==='PAPER_SELECTED'&&d.nomination===candidate&&corroborated(d.train?.[candidate],d.train?.[BASE],100)&&corroborated(d.holdout?.[candidate],d.holdout?.[BASE],60));
 const paperApplied=paperSelected&&p?.adaptive?.status==='PAPER_SELECTED'&&p.adaptive.active===candidate;
 const lag=[r?.marketProfiles?.lagMinutes,r?.entryExit370?.lagMinutes];
 const researchCurrent=lag.every(x=>x===0)&&r?.marketProfiles?.state==='CURRENT'&&r?.entryExit370?.state==='CURRENT'&&r.marketProfiles.checkpointSlot===v.slot&&r.entryExit370.checkpointSlot===v.slot;
 const hist=f?.current?.WEEK, total=p?.trades;
 return {...flags,state:current&&researchCurrent?'OBSERVED':'PARTIAL',
  slot:v.slot,marketCount:n(v.configured),recorded:n(v.recorded),
  research:{current:researchCurrent,lagMinutes:lag.map(n),phase:s?.phase??null,since:n(s?.since),cycles:n(s?.cycles),missingCycles:n(s?.missingCycles),inputMissing:n(s?.inputMissing),resolved:n(s?.resolved),pending:n(s?.pending)},
  astra:{state:a?.state??'NOT_OBSERVED',reviewAt:n(a?.lastReview?.at),sourceSlot:n(a?.lastReview?.sourceSlot),queued:!!d?.queuedCandidatePlan,activePlan:d?.candidatePlan?.source==='ASTRA'},
  optuna:{state:v.optuna380?.state??'NOT_OBSERVED',checkedSlot:n(v.optuna380?.slot),queued:!!d?.queuedOptunaPlan,activePlan:d?.candidatePlan?.source==='OPTUNA_OFFLINE'},
  comparison:{state:current?'CURRENT_PHASE_ONLY':'UNAVAILABLE',phase:current?d.phase:null,phaseCycles:current?n(d.phaseCycles):null,expectedCycles:WINDOW,missingCycles:current?n(d.phaseMissing):null,phaseEnd:current?n(d.phaseEnd):null,baseline:BASE,arms,nomination:current?d.nomination??null:null,active:current?d.active??null:null,gateStatus:current?d.status??null:null,review:current?d.review??null:null,paperSelected,paperApplied,independentHoldoutPassed:paperSelected,trainingIsNotIndependent:true},
  paper:{state:p?.state??null,halt:p?.halt??null,closed:n(total),balanceUSD:n(p?.balanceBeforeFunding),netUSD:n(p?.netBeforeFunding),modeledCostUSD:hist&&Number.isFinite(total)&&hist.trades===total?n(hist.cost):null,plannedAggregateRiskPct:n(p?.aggregatePlannedRiskPct),actualCostsVerified:f?.actualCostsVerified===true,fundingVerified:f?.fundingVerified===true,financialPersisted:f?.persisted===true,frozenTrial:p?.adaptive?.frozenTrial??null},
  limits:['MODELED_EXECUTION_ONLY','NO_REAL_ORDERS','TRAIN_RESULTS_ARE_NOT_HOLDOUT','ACTUAL_PROFIT_NOT_PROVEN']};
}
