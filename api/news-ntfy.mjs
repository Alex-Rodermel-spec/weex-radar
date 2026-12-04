import {jwtVerify,createRemoteJWKSet} from 'jose';
import {collectScheduledNews} from '../lib/news-scheduled-collector.mjs';
import {dispatchNews} from '../lib/news-ntfy-transport.mjs';
const JWKS=createRemoteJWKSet(new URL('https://token.actions.githubusercontent.com/.well-known/jwks'));
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST')return res.status(405).json({error:'Method not allowed'});
 try{
  const header=req.headers.authorization||'';
  if(!header.startsWith('Bearer '))return res.status(401).json({error:'Unauthorized'});
  const {payload:p}=await jwtVerify(header.slice(7),JWKS,{issuer:'https://token.actions.githubusercontent.com',audience:'weex-news-ntfy'});
  if(p.repository!=='Alex-Rodermel-spec/weex-radar'||p.ref!=='refs/heads/main'||p.workflow_ref!=='Alex-Rodermel-spec/weex-radar/.github/workflows/news-ntfy.yml@refs/heads/main'||!['schedule','workflow_dispatch','issue_comment'].includes(p.event_name))return res.status(401).json({error:'Unauthorized'});
 }catch{return res.status(401).json({error:'Unauthorized'})}
 try{
  const collection=await collectScheduledNews();
  console.info('NEWS_RADAR_COLLECTOR '+JSON.stringify(collection.diagnostics));
  const r=await dispatchNews({officialCandidates:collection.official});
  console.info('NEWS_RADAR_RELAY '+JSON.stringify({status:r.status,sent:r.sent,duplicates:r.duplicates??0}));
  r.collector=collection.diagnostics;
  return res.status(r.status==='TOPIC_NOT_CONFIGURED'?503:200).json(r);
 }catch{return res.status(503).json({status:'NEWS_TRANSPORT_UNAVAILABLE',sent:null})}
}
