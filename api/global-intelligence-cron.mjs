// Disabled by default, independent authentication/storage. No existing cron is changed.
import {timingSafeEqual} from 'node:crypto';
import {get,put} from '@vercel/blob';
import {readBatch} from '../lib/private-memory-reader-385.mjs';
import {collectGlobal,newState,summary,trainingExport,POLICY,M} from '../lib/global-intelligence-400.mjs';
const ROOT='global-intelligence/400/',PATH=ROOT+'state.json',MAX=4_000_000;
export function authorized(header,secret){
 if(typeof header!=='string'||typeof secret!=='string'||secret.length<32)return false;
 const a=Buffer.from(header),b=Buffer.from('Bearer '+secret);return a.length===b.length&&timingSafeEqual(a,b);
}
async function load(read){
 const blob=await read(PATH,{access:'private'});
 if(blob===null)return null;
 if(!blob?.stream)throw Error('STATE_READ');
 const raw=await new Response(blob.stream).text();if(Buffer.byteLength(raw)>MAX)throw Error('STATE_SIZE');
 const s=JSON.parse(raw);if(s?.policy!==POLICY||!Array.isArray(s.events)||!Array.isArray(s.pending)||!Array.isArray(s.results)||!s.sources||!s.metrics||!s.sec)throw Error('STATE_SCHEMA');return s;
}
export async function runGlobal({env=process.env,clock=Date.now,fetchImpl=fetch,read=get,write=put,marketRead=readBatch,statusOnly=false,trainOnly=false}={}){
 const safe={ordersSent:0,changesLiveSignals:false};
 if(env.GLOBAL_INTELLIGENCE_ENABLED!=='true')return {state:'DISABLED',...safe};
 const now=clock(),slot=Math.floor(now/(5*M))*5*M;
 if(statusOnly||trainOnly){const s=await load(read);return s?(trainOnly?{...trainingExport(s,now),...safe}:summary(s,now)):{state:'EMPTY',...safe};}
 // Only the first 90 seconds of a 5-minute slot, avoiding overlapping writes.
 if(now-slot>=90_000)return {state:'OUTSIDE_SLOT',...safe};
 try{await write(ROOT+'lock/'+slot+'.json',JSON.stringify({slot}),{access:'private',addRandomSuffix:false,allowOverwrite:false,contentType:'application/json'});}
 catch{return {state:'LOCKED_OR_STORAGE_UNAVAILABLE',...safe};}
 const prior=await load(read);
 if(prior?.slot!==null&&prior?.slot>=slot)return {state:'ALREADY_COLLECTED',...safe};
 const minute=Math.floor(now/M)*M;
 let batch=null;for(let i=1;i<=3&&!batch;i++)batch=await marketRead(minute-i*M,read);
 const s=await collectGlobal(prior??newState(now),{clock,fetchImpl,env,batch});
 const payload=JSON.stringify(s);if(Buffer.byteLength(payload)>MAX)throw Error('STATE_SIZE');
 await write(PATH,payload,{access:'private',addRandomSuffix:false,allowOverwrite:true,contentType:'application/json'});
 return summary(s,clock());
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET')return res.status(405).json({state:'METHOD_NOT_ALLOWED'});
 if(!authorized(req.headers.authorization,process.env.CRON_SECRET))return res.status(401).json({state:'UNAUTHORIZED'});
 try{const x=await runGlobal({statusOnly:req.query?.mode==='status',trainOnly:req.query?.mode==='train'});console.info('WEEX_GLOBAL_400 '+JSON.stringify({state:x.state,slot:x.slot,events:x.events,pending:x.pending,ordersSent:0}));return res.status(x.state==='LOCKED_OR_STORAGE_UNAVAILABLE'?503:200).json(x);}
 catch{return res.status(503).json({state:'UNAVAILABLE',ordersSent:0,changesLiveSignals:false});}
}
