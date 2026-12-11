// Independent, bounded snapshot job. Keep existing primary and TradFi cadence unchanged.
import {timingSafeEqual} from 'node:crypto';
const F=300000;
function auth(a,b){if(typeof a!=='string'||typeof b!=='string'||b.length<32)return false;const x=Buffer.from(a),y=Buffer.from('Bearer '+b);return x.length===y.length&&timingSafeEqual(x,y);}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET'||!auth(req.headers.authorization,process.env.CRON_SECRET))return res.status(401).json({state:'UNAUTHORIZED'});
 const now=Date.now(),slot=Math.ceil(now/F)*F,until=Date.parse(process.env.BINGX_PILOT_UNTIL??'');
 if(process.env.VERCEL_ENV!=='production'||!Number.isFinite(until)||now>=until||slot>=until)return res.status(200).json({state:'PILOT_EXPIRED_OR_DISABLED'});
 const target=process.env.BINGX_MICRO_TARGET,token=process.env.BINGX_CYCLE_TOKEN;
 if(!/^https:\/\/weex-radar-[a-z0-9]+-stilvoll-bullet\.vercel\.app$/.test(target??'')||typeof token!=='string'||token.length<32)return res.status(503).json({state:'CONFIG_MISSING'});
 if(slot-now<18000||slot-now>75000)return res.status(200).json({state:'OUTSIDE_SNAPSHOT_WINDOW',slot});
 const results=[];
 for(let shard=0;shard<6;shard++){
  if(Date.now()-now>42000||Date.now()>=slot-2500){results.push({shard,state:'DEADLINE'});continue;}
  try{const x=await fetch(target+'/api/bingx-market-preview?mode=micro-collect&slot='+slot+'&shard='+shard,{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8500),headers:{Authorization:'Bearer '+token}});const b=await x.json();results.push({shard,http:x.status,state:b.state,verified:b.journalVerified===true,books:b.bookCount??0,trades:b.tradeSampleCount??0});}catch{results.push({shard,state:'REQUEST_FAILED'});}
 }
 const report={state:'SCHEDULED_MICRO_RESEARCH',anchor:slot,startedAt:now,finishedAt:Date.now(),results,books:results.reduce((n,r)=>n+(r.books??0),0),tradeSamples:results.reduce((n,r)=>n+(r.trades??0),0),ordersSent:0};
 console.info('BINGX_MICRO_SCHEDULER '+JSON.stringify(report));return res.status(200).json(report);
}