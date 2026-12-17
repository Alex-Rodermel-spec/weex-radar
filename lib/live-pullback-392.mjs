// #392 prospective live OBSERVATION ONLY, isolated from the existing paper
// ledger, ASTRA plan, #370 TRAIN and Optuna. Same minute snapshot, no requests.
import {POLICY391,MINUTE as M,SPAN391,createStudy391,stepStudy391} from './pullback-research-391.mjs';
export const LIVE392='weex-live-pullback-observation-392-v1';
export const MAX_PENDING392=8,MAX_BYTES392=100000;
export const ARMS392=Object.freeze(['BREAKOUT_30','PULLBACK_120','FULL_60','FULL_120','FULL_240']);
const FLAGS=Object.freeze({notTrade:true,ordersSent:0,automaticPromotion:false,changesPortfolio:false,actualFillsVerified:false,fundingVerified:false,marketProfitProven:false});
const size=x=>Buffer.byteLength(JSON.stringify(x));
function initialize(slot){
 const s=createStudy391(slot,'TRAIN');
 for(const g of Object.values(s.groups))for(const k of Object.keys(g))if(!ARMS392.includes(k))delete g[k];
 s.recent=[];
 return {policy:LIVE392,study:s};
}
export function stepLivePullback392(prior,batch,{groupOf,session,expectedSymbols}){
 // Only the optional new state can be absent or paused; never reconstruct
 // or modify an existing trading checkpoint from this module.
 if(prior?.policy===LIVE392&&prior.state==='STORAGE_PAUSED')return prior;
 if(prior&&prior.policy!==LIVE392)return prior;
 const slot=batch?.slot;
 if(!Number.isSafeInteger(slot)||slot%M||!Array.isArray(expectedSymbols)||expectedSymbols.length!==30)return prior??null;
 if(prior?.study?.policy&&prior.study.policy!==POLICY391)return prior;
 if(prior?.study&&(!Number.isSafeInteger(prior.study.slot)||!Number.isSafeInteger(prior.study.start)||!Array.isArray(prior.study.pending)))return prior;
 if(prior?.study&&(slot<=prior.study.slot||slot>=prior.study.start+SPAN391))return prior;
 // Clone so this experimental module cannot mutate shared archive state.
 const out=prior?structuredClone(prior):initialize(slot);
 if(out.study.pending.length>MAX_PENDING392||size(out)>MAX_BYTES392)return prior??null;
 try{
  stepStudy391(out.study,batch,{groupOf,session,expectedSymbols,maxPending:MAX_PENDING392,allowGap:true});
  if(size(out)>MAX_BYTES392)return prior??null;
  return out;
 }catch{return prior??null;}
}
export function publicLivePullback392(saved,slot){
 const base={policy:LIVE392,...FLAGS,arms:ARMS392,mode:'PROSPECTIVE_OBSERVATION_ONLY',maxPending:MAX_PENDING392,additionalMarketRequests:0,additionalCron:0};
 if(saved?.policy!==LIVE392)return {...base,state:'AWAITING_FIRST_OBSERVATION'};
 if(saved.state==='STORAGE_PAUSED')return {...base,state:'STORAGE_PAUSED',priorSlot:saved.priorSlot??null};
 const s=saved?.study;if(s?.policy!==POLICY391||!Number.isSafeInteger(s.slot))return {...base,state:'UNAVAILABLE'};
 const totals={};
 for(const k of ARMS392){
  const z={expected:0,measured:0,skipped:0,missing:0,wins:0,netBps:0,stressBps:0,paired:0,pairedNet:0,pairedStress:0,partialExits:0,reasons:{}};
  for(const g of Object.values(s.groups)){
   const a=g[k];if(!a)continue;
   for(const f of Object.keys(z))if(f!=='reasons')z[f]+=a[f]??0;
   for(const [reason,n] of Object.entries(a.reasons??{}))z.reasons[reason]=(z.reasons[reason]??0)+n;
  }
  totals[k]=z;
 }
 return {...base,state:slot>=s.start+SPAN391?'WINDOW_FINISHED':s.slot===slot?'OBSERVING':'OBSERVATION_LAG',since:s.start,slot:s.slot,
  lagMinutes:Math.max(0,(slot-s.slot)/M),cycles:s.cycles,missingCycles:s.missingCycles,inputMissing:s.inputMissing,marketMissing:s.marketMissing,
  boundaryRefused:s.boundaryRefused,spacingRefused:s.spacingRefused,capacityRefused:s.capacityRefused,pending:s.pending.length,
  totals,groups:s.groups,recent:s.recent,
  pendingObservations:s.pending.map(p=>({symbol:p.symbol,key:p.key,first:p.first,arms:Object.fromEntries(Object.entries(p.arms).map(([k,a])=>[k,{state:a.state,reason:a.reason??null,confirmedAt:a.confirmedAt??null,entryAt:a.entryAt??null,entry:a.entry??null,partial:a.partial??false}]))})),
  selection:null,notes:'New prospective shadow only. Same frozen seeds and paired before-unknown-funding bps, no real fills or portfolio allocation; +10bps stress model. Budget/coverage gaps reported, no promotion.'};
}
// The optional root field stays outside the compressed-section registry so
// older checkpoint readers remain compatible. If packing it fails, pause
// the optional study; the core checkpoint still has its original path.
export function packOptionalPullback392(core,saved,encode){
 if(!saved)return encode(core);
 try{return encode({...core,pullback392:saved});}
 catch{
  const marker={policy:LIVE392,state:'STORAGE_PAUSED',priorSlot:saved.study?.slot??saved.priorSlot??null};
  try{return encode({...core,pullback392:marker});}
  catch{return encode(core);}
 }
}
