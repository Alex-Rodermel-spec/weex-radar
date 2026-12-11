// Deploy this source ONLY as api/cron.mjs in the separate bingx-radar-shadow-cron project.
// No WEEX runtime changes. No orders. Scheduled preview journal + one-shot phone test.
import {timingSafeEqual} from 'node:crypto';
const F=300000,sleep=ms=>new Promise(r=>setTimeout(r,ms));
function auth(a,b){if(typeof a!=='string'||typeof b!=='string'||b.length<32)return false;const x=Buffer.from(a),y=Buffer.from('Bearer '+b);return x.length===y.length&&timingSafeEqual(x,y);}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET'||!auth(req.headers.authorization,process.env.CRON_SECRET))return res.status(401).json({state:'UNAUTHORIZED'});
 const now=Date.now(),until=Date.parse(process.env.BINGX_PILOT_UNTIL??''),slot=Math.floor(now/F)*F;
 if(process.env.VERCEL_ENV!=='production'||!Number.isFinite(until)||now>=until)return res.status(200).json({state:'PILOT_EXPIRED_OR_DISABLED'});
 const target=process.env.BINGX_TARGET,token=process.env.BINGX_CYCLE_TOKEN;
 if(!/^https:\/\/weex-radar-[a-z0-9]+-stilvoll-bullet\.vercel\.app$/.test(target??'')||typeof token!=='string'||token.length<32)return res.status(503).json({state:'CONFIG_MISSING'});
 if(now-slot>90000)return res.status(200).json({state:'MISSED_FRESH_SLOT',slot});
 await sleep(Math.max(0,slot+6000-now));
 const base=target+'/api/bingx-market-preview',results=[];
 const post=async(path,timeout=10000)=>{
  const x=await fetch(base+path,{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(timeout),headers:{Authorization:'Bearer '+token}});
  const b=await x.json();return {http:x.status,body:b};
 };
 // Each shard gets its own request budget. Stagger launches rather than
 // waiting for the preceding response: a slow shard cannot starve the sixth.
 const firstLaunch=Date.now();
 const launches=Array.from({length:6},(_,i)=>(async()=>{
  await sleep(Math.max(0,firstLaunch+i*8000-Date.now()));
  const launchedAt=Date.now();
  if(launchedAt>=until||Math.floor(launchedAt/F)*F!==slot||launchedAt-slot>90000)return {shard:i,state:'DEADLINE',launchedAt};
  try{const x=await post('?mode=cycle&slot='+slot+'&shard='+i,35000);const b=x.body;return {shard:i,launchedAt,http:x.http,state:b.state,manifestVerified:b.manifestVerified===true,journaled:b.results?.filter(r=>r.journalVerified===true).length??0,recorded:b.manifestVerified===true?b.results?.length??0:0,confirmed:b.results?.filter(r=>r.status==='CONFIRMED').length??0,marketAccepted:b.results?.filter(r=>r.delivery==='RELAY_ACCEPTED').length??0,errors:b.results?.filter(r=>!r.journalVerified).map(r=>({symbol:r.symbol,error:r.error??r.status}))??[]};}
  catch(e){return {shard:i,launchedAt,state:'REQUEST_FAILED',error:e?.name==='TimeoutError'||e?.name==='AbortError'?'TIMEOUT':'NETWORK_OR_RESPONSE'};}
 })());
 results.push(...await Promise.all(launches));
 let phone=null;
 // Only one test run is permitted by preview's private Blob claim; this checks/sends it separately.
 if(Date.now()-now<45000&&slot<Date.parse('2026-12-08T20:00:00Z')){
  try{const x=await post('?mode=e2e-phone',8500);phone={http:x.http,state:x.body.state,ntfyId:x.body.ntfyId??null,relayAccepted:x.body.relayAccepted===true,phoneVerified:false,reused:x.body.reused===true};}catch{phone={state:'PHONE_REQUEST_FAILED'};}
 }
 const report={state:'SCHEDULED_RUN',slot,startedAt:now,finishedAt:Date.now(),journaled:results.reduce((a,r)=>a+(r.journaled??0),0),manifests:results.filter(r=>r.manifestVerified).length,confirmed:results.reduce((a,r)=>a+(r.confirmed??0),0),marketAccepted:results.reduce((a,r)=>a+(r.marketAccepted??0),0),results,phone,ordersSent:0};
 console.info('BINGX_SHADOW_SCHEDULER '+JSON.stringify(report));return res.status(200).json(report);
}
