// Fixed vocabulary shared by ASTRA and offline Optuna intake. Every candidate
// is an experiment with the existing #363 paper kernel, not a trading order.
const M=60000,DAY=1440*M,MAX=2;
export const CANDIDATE_SCHEMA='dynamic-candidate-plan-378-v1';
export const CANDIDATE_SPECS=Object.freeze({
 DYN_DELAY10:Object.freeze({timer:'DELAY_10'}),
 DYN_DELAY15:Object.freeze({timer:'DELAY_15'}),
 DYN_RETEST_ROOM:Object.freeze({timer:'RETEST_5',room:true}),
 DYN_CHASE8_ROOM:Object.freeze({timer:'DELAY_0',maxChaseBps:8,room:true}),
 DYN_DELAY5_CHASE8:Object.freeze({timer:'DELAY_5',maxChaseBps:8}),
 DYN_DELAY5_REVERSAL:Object.freeze({timer:'DELAY_5',exitPolicy:'REVERSAL'})
});
export const CANDIDATE_IDS=Object.freeze(Object.keys(CANDIDATE_SPECS));
const validSlot=t=>Number.isSafeInteger(t)&&t>=0&&t%M===0;
const validTime=t=>Number.isSafeInteger(t)&&t>=0;
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
export function candidatePlan378(ids,{source,sourceSlot,generatedAt,sourceSha256}={}){
 if(!Array.isArray(ids)||ids.length===0||ids.length>MAX||new Set(ids).size!==ids.length||ids.some(x=>typeof x!=='string'||!Object.hasOwn(CANDIDATE_SPECS,x)))return null;
 if(!['ASTRA','OPTUNA_OFFLINE'].includes(source)||!validSlot(sourceSlot)||!validTime(generatedAt)||generatedAt<sourceSlot)return null;
 if(source==='OPTUNA_OFFLINE'&&!hash(sourceSha256))return null;
 return {schema:CANDIDATE_SCHEMA,source,sourceSlot,generatedAt,ids:[...ids],...(source==='OPTUNA_OFFLINE'?{sourceSha256}:{}),notTrade:true,ordersSent:0,automaticPromotion:false};
}
// A stored plan is validated again; the only strategy values come from the
// catalog. Expiry applies before a prospective TRAIN epoch begins, not after.
export function validateCandidatePlan378(p,slot,{fresh=true}={}){
 if(p?.schema!==CANDIDATE_SCHEMA||p.notTrade!==true||p.ordersSent!==0||p.automaticPromotion!==false||!validSlot(slot))return null;
 const plan=candidatePlan378(p.ids,p);
 if(!plan||plan.sourceSlot>=slot||plan.generatedAt>=slot)return null;
 const maxAge=plan.source==='OPTUNA_OFFLINE'?21*DAY:2*DAY;
 if(fresh&&(slot-plan.sourceSlot>maxAge||slot-plan.generatedAt>maxAge))return null;
 return plan;
}
// #370 Optuna reports concern isolated entry/exit arms, not #363 portfolio
// parity. Translate only shared research concepts into fresh experiments.
// Never transfer a Maker, long-horizon exit, group result or score as a pass.
export function offlineOptunaPlan378(report,generatedAt){
 if(report?.policy!=='entry-exit-optuna-370-v1'||report.phase!=='TRAIN'||report.complete!==true||report.state!=='RESEARCH_ONLY'||report.holdoutExposed!==false||report.ordersSent!==0||report.automaticPromotion!==false||!hash(report.sourceSha256))return null;
 if(!validSlot(report.sourceStart)||!validSlot(report.sourceEnd)||report.sourceEnd-report.sourceStart!==10079*M)return null;
 const groups=['CRYPTO','METALS','FX','EQUITY'].flatMap(g=>['LONG','SHORT'].map(d=>g+'/'+d));
 if(!report.groups||Object.keys(report.groups).length!==groups.length||groups.some(g=>!Object.hasOwn(report.groups,g)))return null;
 const ids=new Set();
 for(const g of groups){
  const n=report.groups[g];
  if(n?.state!=='REQUIRES_HOLDOUT_FORWARD_PORTFOLIO')continue;
  if(!Number.isFinite(n.stressPerOpportunityBps)||n.stressPerOpportunityBps<=0)continue;
  if(n.nomination==='ATR_CHASE_ROOM_30')ids.add('DYN_CHASE8_ROOM');
  if(['ATR_RETEST_60','ATR_RETEST_120','ATR_RETEST_240','ATR_RETEST_DECAY_120','ATR_RETEST_PROTECT_120'].includes(n.nomination))ids.add('DYN_RETEST_ROOM');
 }
 return candidatePlan378([...ids].sort().slice(0,MAX),{source:'OPTUNA_OFFLINE',sourceSlot:report.sourceEnd,generatedAt,sourceSha256:report.sourceSha256});
}
