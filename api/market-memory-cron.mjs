// Dedicated Vercel Cron route. No signal dispatcher or private exchange APIs.
import {timingSafeEqual} from 'node:crypto';
import {collectMarketMemory} from '../lib/market-memory.mjs';
import {globalAfterMemory} from '../lib/global-intelligence-400.mjs';
export function memoryAuthorized(header,secret){
 if(typeof secret!=='string'||secret.length<32||typeof header!=='string')return false;
 const a=Buffer.from(header),b=Buffer.from('Bearer '+secret);
 return a.length===b.length&&timingSafeEqual(a,b);
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
 if(!memoryAuthorized(req.headers.authorization,process.env.CRON_SECRET))return res.status(401).json({error:'Unauthorized'});
 try{
  const startedAt=Date.now();
  const result=await collectMarketMemory();
  console.info('WEEX_MEMORY_CRON '+JSON.stringify(result));
  for(const [group,summary] of Object.entries(result.selfEvolution?.groups??{}))console.info('WEEX_SELF_EVOLUTION_GROUP '+JSON.stringify({group,slot:result.slot,state:result.state,...summary}));
  const pro=result.selfEvolutionPro;
  if(pro){console.info('WEEX_SELF_EVOLUTION_PRO '+JSON.stringify({state:pro.state,slot:result.slot,epoch:pro.epoch,phase:pro.phase,pending:pro.pending,conflicts:pro.conflicts,late:pro.late,skippedSession:pro.skippedSession,cohorts:Object.fromEntries(Object.entries(pro.cohorts??{}).map(([k,v])=>[k,{selected:v.selected,frozen:v.frozen,expected:v.metrics.D0.expected,measured:v.metrics.D0.measured,newsKnown:v.metrics.D0.newsKnown,newsUnknown:v.metrics.D0.newsUnknown}])),notTrade:true,ordersSent:0}));
   for(const [key,v] of Object.entries(pro.cohorts??{}))if(v.metrics.D0.expected>0)console.info('WEEX_PRO_COHORT '+JSON.stringify({key,slot:result.slot,phase:pro.phase,selected:v.selected,frozen:v.frozen,arms:Object.fromEntries(Object.entries(v.metrics).map(([k,m])=>[k,[m.trades,m.net,m.stress,m.advantage,m.meanMae,m.maxMae]]))}));
  }
  if(result.journalDue){const j=result.journalEvolution??{};console.info('WEEX_JOURNAL_EVOLUTION '+JSON.stringify({state:j.state??'UNAVAILABLE',slot:result.slot,frozenAt:j.frozenAt,endAt:j.endAt,cohorts:Object.fromEntries(Object.entries(j.cohorts??{}).map(([k,v])=>[k,{status:v.status,nomination:v.historical.nomination?.delay??null,trainN:v.historical.baseline.n,trainLift:v.historical.nomination?.liftBps??null,forwardN:v.forward?.n??0,forwardNet:v.forward?.netBps??null}])),strongStatus:j.strong?.status??null,notTrade:true,ordersSent:0}));}
  const auto=result.autoTrial;if(auto)console.info('WEEX_AUTO_TRADER '+JSON.stringify({state:auto.state,startAt:auto.startAt,endAt:auto.endAt,slot:auto.slot,cycles:auto.cycles,missingCycles:auto.missingCycles,opportunities:auto.opportunities,accounts:auto.accounts?.map(a=>({leverage:a.leverage,balance:a.balance,trades:a.trades,pending:!!a.pending,position:!!a.position,blocked:a.blocked,halt:a.halt,unresolved:a.unresolved})),ordersSent:0,realOrders:false}));
  const unified=result.unifiedPolicy;if(unified)console.info('WEEX_UNIFIED_POLICY '+JSON.stringify({state:unified.state,slot:result.slot,phase:unified.phase,pending:unified.pending,conflicts:unified.conflicts,cohorts:unified.cohorts?.map(c=>({key:c.key,selected:c.selected,frozen:c.frozen,decision:c.decision,expected:c.arms[0].expected,measured:c.arms[0].measured})),livePromotion:false,ordersSent:0}));
  if(result.fundingHedge&&result.slot%900000===0)console.info('WEEX_FUNDING_HEDGE '+JSON.stringify(result.fundingHedge));
  if(result.newsDue)console.info('WEEX_NEWS_MEMORY '+JSON.stringify(result.newsMemory??{state:'UNAVAILABLE'}));
  if(result.state==='SAVED')console.info('WEEX_MEMORY_COVERAGE '+JSON.stringify({slot:result.slot,recorded:result.recorded,universe:result.universe,missing:result.missingMarkets??[],partial:result.partialMarkets??[]}));
  // A failure here can never invalidate the already-saved core checkpoint.
  if(result.state==='SAVED'&&result.slot%300000===0){
   const global=await globalAfterMemory(result,{startedAt,run:async()=>{const {runGlobal}=await import('./global-intelligence-cron.mjs');return runGlobal();}});
   console.info('WEEX_GLOBAL_400_HOOK '+JSON.stringify(global));
  }
  return res.status(['STORAGE_UNAVAILABLE','NO_VALID_SAMPLES'].includes(result.state)?503:200).json(result);
 }catch{console.warn('WEEX_MEMORY_CRON_UNAVAILABLE');return res.status(503).json({state:'UNAVAILABLE',ordersSent:0,changesLiveSignals:false})}
}
