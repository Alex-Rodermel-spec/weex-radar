// Only active BingX quality test. Same pilot cutoff; no pushes/orders.
// Deploy beside unchanged TradFi observation schedule, replacing micro research job.
import {timingSafeEqual} from 'node:crypto';
const F=300000,START=1796757300000,ALGO=1796772900000;
function auth(a,b){if(typeof a!=='string'||typeof b!=='string'||b.length<32)return false;const x=Buffer.from(a),y=Buffer.from('Bearer '+b);return x.length===y.length&&timingSafeEqual(x,y);}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET'||!auth(req.headers.authorization,process.env.CRON_SECRET))return res.status(401).json({state:'UNAUTHORIZED'});
 const now=Date.now(),slot=Math.floor(now/F)*F,until=Date.parse(process.env.BINGX_PILOT_UNTIL??'');
 if(process.env.VERCEL_ENV!=='production'||!Number.isFinite(until)||now>=until)return res.status(200).json({state:'PILOT_EXPIRED_OR_DISABLED'});
 const target=process.env.BINGX_RETEST_TARGET,token=process.env.BINGX_CYCLE_TOKEN;
 if(!/^https:\/\/weex-radar-[a-z0-9]+-stilvoll-bullet\.vercel\.app$/.test(target??'')||typeof token!=='string'||token.length<32)return res.status(503).json({state:'CONFIG_MISSING'});
 if(now-slot<180000||now-slot>285000)return res.status(200).json({state:'OUTSIDE_RESEARCH_WINDOW',slot});
 const results=[],mature=slot-6*F;
 const targets=[mature,mature-F];
 // Fixed known prior confirmation catch-up. Once stored, readback is idempotent.
 // Additional catch-up slots at deployment: scan from ALGO through 01:30 Berlin
 // one past slot per cycle for a bounded 12-cycle sweep, then stop.
 const boot=1796776200000,idx=Math.floor((slot-boot)/F);
 if(idx>=0&&idx<12)targets.push(ALGO+idx*F);
 if(idx===0||idx===1)targets.push(ALGO);
 for(const t of [...new Set(targets)].filter(t=>t>=START&&t+6*F<=now&&t+6*F<=until)){
  if(Date.now()-now>42000){results.push({slot:t,state:'DEADLINE'});continue;}
  try{const x=await fetch(target+'/api/bingx-market-preview?mode=retest-cycle&slot='+t,{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(14000),headers:{Authorization:'Bearer '+token}});const b=await x.json();
   results.push({slot:t,http:x.status,verified:b.verified,confirmed:b.confirmed,rows:b.rows?.map(r=>({id:r.id,symbol:r.symbol,paired:r.paired,resolved:r.resolved,journalVerified:r.journalVerified,reused:r.reused,state:r.state,error:r.error}))??[],error:b.error});}catch{results.push({slot:t,state:'REQUEST_FAILED'});}
 }
 const report={state:'SCHEDULED_RETEST_RESEARCH',slot,startedAt:now,finishedAt:Date.now(),results,ordersSent:0,marketPush:false};
 console.info('BINGX_RETEST_SCHEDULER '+JSON.stringify(report));return res.status(200).json(report);
}