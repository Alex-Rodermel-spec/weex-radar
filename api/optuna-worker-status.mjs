// Public read-only status, only sanitized control state, no private market data.
import {getCloudControl385,publicCloud385} from '../lib/optuna-cloud-385.mjs';
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET')return res.status(405).json({state:'METHOD_NOT_ALLOWED'});
 try{
  const enabled=process.env.VERCEL_ENV==='production'&&process.env.WEEX_OPTUNA_CLOUD_ENABLED==='true'&&process.env.WEEX_MEMORY_ENABLED==='true';
  return res.status(200).json(publicCloud385(enabled?await getCloudControl385():null,enabled));
 }catch{return res.status(503).json({state:'UNAVAILABLE',notTrade:true,ordersSent:0,automaticPromotion:false});}
}
