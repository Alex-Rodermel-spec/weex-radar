import {read425} from '../lib/paired-425.mjs';
// Public read-only status, only sanitized control state, no private market data.
import {getCloudControl385,publicCloud385} from '../lib/optuna-cloud-385.mjs';
import {readHistorical419,publicHistorical419} from '../lib/historical-replay-419.mjs';
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET')return res.status(405).json({state:'METHOD_NOT_ALLOWED'});
 try{
  const enabled=process.env.VERCEL_ENV==='production'&&process.env.WEEX_OPTUNA_CLOUD_ENABLED==='true'&&process.env.WEEX_MEMORY_ENABLED==='true';
  const cloud=publicCloud385(enabled?await getCloudControl385():null,enabled);
  let historical419=null;
  if(enabled)try{historical419=publicHistorical419(await readHistorical419(),req.query?.history419==='1');}catch{historical419={state:'UNAVAILABLE',notTrade:true,ordersSent:0,automaticPromotion:false};}
  const paired425=enabled&&req.query?.paired425==='1'?await read425().catch(()=>null):null;
  return res.status(200).json({...cloud,historical419,...(paired425?{paired425}:{})});
 }catch{return res.status(503).json({state:'UNAVAILABLE',notTrade:true,ordersSent:0,automaticPromotion:false});}
}
