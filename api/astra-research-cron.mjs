// Authenticated research cron. Separate from minute collection, never places orders.
import {memoryAuthorized} from './market-memory-cron.mjs';
import {readBatch,memoryEnabled} from '../lib/market-memory.mjs';
import {runAstraContinuous417,hourlyAstraDiagnostics} from '../lib/astra-weekly-342.mjs';
import {runClosedExitReplay375} from '../lib/closed-exit-replay-375.mjs';
import {saveHourlyExit376} from '../lib/hourly-exit-report-376.mjs';
import {readHistorical419,astraEvidence419} from '../lib/historical-replay-419.mjs';
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET')return res.status(405).json({state:'METHOD_NOT_ALLOWED'});
 if(!memoryAuthorized(req.headers.authorization,process.env.CRON_SECRET))return res.status(401).json({state:'UNAUTHORIZED'});
 if(process.env.VERCEL_ENV!=='production'||!memoryEnabled(process.env,Date.now()))return res.status(200).json({state:'DISABLED'});
 const now=Date.now(),slot=Math.floor(now/60000)*60000;
 let batch=null;for(let i=1;i<=4&&!batch;i++)batch=await readBatch(slot-i*60000);
 // Vercel injects the runtime OIDC token into the function request header.
 const runtimeToken=req.headers['x-vercel-oidc-token'];
 const hourly=hourlyAstraDiagnostics(batch,now);
 console.info('WEEX_ASTRA_HOURLY_LOCAL '+JSON.stringify(hourly));
 const replayTask=runClosedExitReplay375(batch,now,readBatch).catch(()=>({state:'UNAVAILABLE',reason:'REPLAY_ERROR',notTrade:true,ordersSent:0,automaticPromotion:false})).then(async report=>({report,storage:await saveHourlyExit376(report,now)}));
 const token=typeof runtimeToken==='string'&&runtimeToken?runtimeToken:process.env.VERCEL_OIDC_TOKEN;
 // The existing hourly cron makes at most one paid request; the coordinator
 // checks new evidence, durable UTC-window quotas and the emergency reserve.
 const historical419=await readHistorical419().then(astraEvidence419).catch(()=>null);
 const result=await runAstraContinuous417(batch,now,{token,historical419});
 console.info('WEEX_ASTRA_CONTINUOUS_417 '+JSON.stringify({state:result.state,requests:result.requests,at:result.at,reason:result.reason??null,reviewKind:result.reviewKind??null,normalAttemptsUsed:result.normalAttemptsUsed??null,incidentAttemptsUsed:result.incidentAttemptsUsed??null,usage:result.usage??null,notTrade:true}));
 const {report:closedExitReplay,storage:exitReportStorage}=await replayTask;
 console.info('WEEX_CLOSED_EXIT_REPLAY_375 '+JSON.stringify({closedExitReplay,exitReportStorage}));
 console.info('WEEX_ASTRA_DAILY '+JSON.stringify({state:result.state,requests:result.requests,at:result.at,usage:result.usage??null,cadence:'HOURLY_EVENT_DRIVEN',notTrade:true}));
 const {review,candidatePlan,...safe}=result;return res.status(200).json({...safe,closedExitReplay,exitReportStorage});
}

