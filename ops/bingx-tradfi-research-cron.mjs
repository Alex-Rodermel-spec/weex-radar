// Deploy only in bingx-radar-tradfi-research-cron. Never call core cycle or WEEX.
import {timingSafeEqual} from 'node:crypto';
const F=300000;
function auth(a,b){if(typeof a!=='string'||typeof b!=='string'||b.length<32)return false;const x=Buffer.from(a),y=Buffer.from('Bearer '+b);return x.length===y.length&&timingSafeEqual(x,y);}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET'||!auth(req.headers.authorization,process.env.CRON_SECRET))return res.status(401).json({state:'UNAUTHORIZED'});
 const now=Date.now(),slot=Math.floor(now/F)*F,until=Date.parse(process.env.BINGX_PILOT_UNTIL??'');
 if(process.env.VERCEL_ENV!=='production'||!Number.isFinite(until)||now>=until)return res.status(200).json({state:'PILOT_EXPIRED_OR_DISABLED'});
 const target=process.env.BINGX_TARGET,token=process.env.BINGX_CYCLE_TOKEN;
 if(!/^https:\/\/weex-radar-[a-z0-9]+-stilvoll-bullet\.vercel\.app$/.test(target??'')||typeof token!=='string'||token.length<32)return res.status(503).json({state:'CONFIG_MISSING'});
 if(now-slot<90000||now-slot>210000)return res.status(200).json({state:'OUTSIDE_SEPARATE_WINDOW',slot});
 const base=target+'/api/bingx-market-preview';
 const post=async(path,timeout=10000)=>{const x=await fetch(base+path,{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(timeout),headers:{Authorization:'Bearer '+token}});return {http:x.status,body:await x.json()};};
 const results=[];
 for(let i=0;i<5;i++){
  if(Date.now()-now>42000){results.push({shard:i,state:'DEADLINE'});continue;}
  try{const x=await post('?mode=tradfi-cycle&slot='+slot+'&shard='+i);const b=x.body;results.push({shard:i,http:x.http,journalVerified:b.journalVerified===true,count:b.rows?.length??0,fresh:b.rows?.filter(r=>r.status==='OBSERVATION'&&r.latestClose===slot).length??0,closed:b.rows?.filter(r=>r.status==='MARKET_CLOSED').length??0,errors:b.rows?.filter(r=>r.status==='UNAVAILABLE').map(r=>({symbol:r.symbol,error:r.error??'NOT_FRESH'}))??[]});}catch{results.push({shard:i,state:'REQUEST_FAILED'});}
 }
 let historical=null,repeat=null;
 // Only one distinct historical test exists. Repeat verifies that the same receipt is returned.
 if(Date.now()-now<42000&&now<Date.parse('2026-12-09T00:00:00Z')){
  try{const x=await post('?mode=history-test',12000),b=x.body;historical={http:x.http,state:b.state,id:b.id??null,ntfyId:b.ntfyId??null,receiptVerified:b.receiptVerified===true,reused:b.reused===true};
   if(b.state==='RELAY_ACCEPTED'&&b.receiptVerified&&Date.now()-now<48000){const y=await post('?mode=history-test',7000),c=y.body;repeat={http:y.http,state:c.state,id:c.id??null,ntfyId:c.ntfyId??null,reused:c.reused===true,identityMatches:c.id===b.id&&c.ntfyId===b.ntfyId};}
  }catch{historical=historical??{state:'REQUEST_FAILED'};}
 }
 const report={state:'SCHEDULED_TRADFI_RESEARCH',slot,startedAt:now,finishedAt:Date.now(),manifests:results.filter(x=>x.journalVerified).length,fresh:results.reduce((a,x)=>a+(x.fresh??0),0),results,historical,repeat,ordersSent:0};
 console.info('BINGX_TRADFI_SCHEDULER '+JSON.stringify(report));return res.status(200).json(report);
}