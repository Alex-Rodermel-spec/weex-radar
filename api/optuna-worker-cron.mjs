// Dedicated authenticated production cron. No exchange access or real orders.
import {memoryAuthorized} from './market-memory-cron.mjs';
import {cloudCron385} from '../lib/optuna-cloud-385.mjs';
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET')return res.status(405).json({state:'METHOD_NOT_ALLOWED'});
 if(!memoryAuthorized(req.headers.authorization,process.env.CRON_SECRET))return res.status(401).json({state:'UNAUTHORIZED'});
 try{const x=await cloudCron385();console.info('WEEX_OPTUNA_CLOUD_385 '+JSON.stringify(x));return res.status(200).json(x);}
 catch{console.warn('WEEX_OPTUNA_CLOUD_385_UNAVAILABLE');return res.status(503).json({state:'UNAVAILABLE',notTrade:true,ordersSent:0,automaticPromotion:false});}
}
