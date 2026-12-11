// Dedicated Vercel Cron route. No signal dispatcher or private exchange APIs.
import {timingSafeEqual} from 'node:crypto';
import {collectMarketMemory} from '../lib/market-memory.mjs';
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
  const result=await collectMarketMemory();
  console.info('WEEX_MEMORY_CRON '+JSON.stringify(result));
  for(const [group,summary] of Object.entries(result.selfEvolution?.groups??{}))console.info('WEEX_SELF_EVOLUTION_GROUP '+JSON.stringify({group,slot:result.slot,state:result.state,...summary}));
  return res.status(['STORAGE_UNAVAILABLE','NO_VALID_SAMPLES'].includes(result.state)?503:200).json(result);
 }catch{console.warn('WEEX_MEMORY_CRON_UNAVAILABLE');return res.status(503).json({state:'UNAVAILABLE',ordersSent:0,changesLiveSignals:false})}
}
