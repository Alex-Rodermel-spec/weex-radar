// Expose only current selected-symbol public-market derived states, never raw private archive.
import {entryDiagnosticsSummary} from './minute-entry-diagnostics.mjs';
import {memoryGroup} from '../memory-universe.mjs';
import {masterSummary} from './master-quality.mjs';
import {qualitySummary} from './retest-quality.mjs';
import {dynamicEntryPlan,dynamicLifecycleView} from './dynamic-entry-plan.mjs';
import {MEMORY_SYMBOLS,readBatch} from './market-memory.mjs';
const M=60000;
const stages=new Set(['WAIT_PULLBACK','WAIT_STRUCTURE','BREAK_OBSERVED','EXPIRED','INVALIDATED','UNAVAILABLE']);
export function scenarioStatus(batch,symbol,now){
 const base={symbol,group:memoryGroup(symbol),notTrade:true,tradeReady:false,ordersSent:0,newsJoined:false,followerJoined:false,forecastJoined:false};
 if(!batch||!Number.isSafeInteger(batch.slot)||batch.slot>now||now-batch.slot>180000)return {...base,state:'UNAVAILABLE'};
 const r=batch.rows?.find(x=>x.symbol===symbol);
 if(!r||!Number.isSafeInteger(r.at)||r.at>now||now-r.at>180000)return {...base,state:'UNAVAILABLE',reason:batch.missing?.find(x=>x.symbol===symbol)?.reason??'NO_FRESH_SAMPLE',batchSlot:batch.slot};
 const s=r.scenario,stage=stages.has(s?.stage)?s.stage:'UNAVAILABLE';
 const frames=Object.fromEntries([1,3,5,15,30,60,240].map(n=>[n,[-1,0,1].includes(r.mtf?.frames?.[n]?.dir)?r.mtf.frames[n].dir:null]));
 return {...base,state:'OBSERVATION_ONLY',entryDiagnostics:entryDiagnosticsSummary(batch.entryDiagnostics,symbol),entryDiagnosticsAll:entryDiagnosticsSummary(batch.entryDiagnostics),observedAt:r.at,sessionPreference:r.sessionPreference??null,modelHoldMinutes:r.modelHoldMinutes??null,stage,dynamicPlan:dynamicEntryPlan(r,now),lifecycle:dynamicLifecycleView(r.lifecycle,r,now),direction:[1,-1].includes(s?.state?.d)?s.state.d:null,frames,master:masterSummary(batch.masterQuality,symbol,now),quality:qualitySummary(r.quality),fib:Object.fromEntries([30,60,240].map(n=>{const z=r.fib?.[n];return [n,z?{state:z.state,d:z.d??null,bounds:z.bounds??null,touchAt:z.touchAt??null}:null]})),triangles:Object.fromEntries([3,5,15].map(n=>[n,r.wedge?.triangles?.[n]?.state??'UNAVAILABLE'])),earlyWedge:Object.fromEntries([3,5,15].map(n=>[n,r.wedge?.early?.[n]?.state??'UNAVAILABLE'])),wedge:Object.fromEntries([3,5,15].map(n=>{const w=r.wedge?.frames?.[n];return [n,{state:['NO_PATTERN','FORMING','BREAK_OBSERVED','LATE_OR_OUTSIDE'].includes(w?.state)?w.state:'UNAVAILABLE',kind:w?.break?.kind??w?.pattern?.kind??null,choch:w?.break?.choch??null,pressure:w?.break?.pressure??null}]})),timingExit:{pending:r.timingExit?.pending?.length??0,measured:r.timingExit?.outcomes?.filter(x=>x.status==='MEASURED').length??0},checkpoints:[0,3,5,10,15]};
}
export async function handleScenarioStatus(req,res,{now=Date.now(),read=readBatch}={}){
 res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');
 const symbol=req.query?.symbol;
 if(!MEMORY_SYMBOLS.includes(symbol))return res.status(400).json({state:'UNSUPPORTED',notTrade:true});
 const slot=Math.floor(now/M)*M;
 for(const t of [slot,slot-M,slot-2*M]){
  const batch=await read(t);const v=scenarioStatus(batch,symbol,now);
  if(v.state==='OBSERVATION_ONLY')return res.status(200).json(v);
  if(v.batchSlot===t&&v.reason)return res.status(503).json(v);
 }
 return res.status(503).json({symbol,group:memoryGroup(symbol),state:'UNAVAILABLE',reason:'NO_FRESH_SAMPLE',notTrade:true,tradeReady:false});
}
