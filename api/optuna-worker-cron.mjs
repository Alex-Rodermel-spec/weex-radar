import {get,put} from '@vercel/blob';
import {readBatch} from '../lib/private-memory-reader-385.mjs';
import {runOutcomeHour426} from '../lib/opportunity-outcomes-426.mjs';
import {run425} from '../lib/paired-425.mjs';
// Dedicated authenticated production cron. No exchange access or real orders.
import {memoryAuthorized} from './market-memory-cron.mjs';
import {cloudCron385} from '../lib/optuna-cloud-385.mjs';
import {runHistorical419} from '../lib/historical-replay-419.mjs';
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET')return res.status(405).json({state:'METHOD_NOT_ALLOWED'});
 if(!memoryAuthorized(req.headers.authorization,process.env.CRON_SECRET))return res.status(401).json({state:'UNAUTHORIZED'});
 const started=Date.now();
 try{const x=await cloudCron385();console.info('WEEX_OPTUNA_CLOUD_385 '+JSON.stringify(x));let historical419=null;
  // Do not compete with the independent full TRAIN worker.
  if(x.state==='WAITING_COMPLETE_TRAIN'||x.state==='WAITING_FRESH_STATUS'||x.state==='REPORT_VERIFIED'||x.state==='ALREADY_REPORTED'){
   try{await run425();}catch{console.warn("WEEX_PAIRED_425_UNAVAILABLE");}
   try{historical419=await runHistorical419();if(historical419)console.info('WEEX_HISTORICAL_419 '+JSON.stringify(historical419));}
   catch{console.warn('WEEX_HISTORICAL_419_UNAVAILABLE');}
  }
  let opportunities426=null;
  // Cheap hourly price-path evidence only; never race the full TRAIN worker.
  if(Date.now()-started<180000&&x.state!=='WORKER_RUNNING'&&x.state!=='SMOKE_RUNNING')try{
   opportunities426=await runOutcomeHour426({read:get,write:put,readBatch});
   if(!['DISABLED','NOT_DUE'].includes(opportunities426.state))console.info('WEEX_OPPORTUNITY_OUTCOMES_426 '+JSON.stringify(opportunities426));
  }catch{opportunities426={state:'UNAVAILABLE',notTrade:true,ordersSent:0};}
  return res.status(200).json({...x,historical419,...(opportunities426?{opportunities426}:{})});}
 catch{console.warn('WEEX_OPTUNA_CLOUD_385_UNAVAILABLE');return res.status(503).json({state:'UNAVAILABLE',notTrade:true,ordersSent:0,automaticPromotion:false});}
}
