// Automatic news discovery memory: immutable first-observation timestamps.
// RSS publication timestamps are not independently verified event times.
// No direction inference, live filter, trade, notification or extra cron.
import {createHash} from 'node:crypto';
import {collectNewsDiscovery,NEWS_DISCOVERY_SOURCES} from './v110-news-discovery.mjs';
import {MEMORY_SYMBOLS,newsMatchesAsset} from '../memory-universe.mjs';
const M=60000,TTL=24*60*M,MAX=100;
const id=x=>createHash('sha256').update(x).digest('hex').slice(0,24);
export function mergeNewsMemory(prior,report,now){
 const by=new Map();
 for(const x of prior?.events??[])if(Number.isSafeInteger(x.firstSeenAt)&&x.firstSeenAt<=now&&now-x.firstSeenAt<=TTL)by.set(x.id,x);
 for(const x of report.candidates??[]){
  const publishedAt=Date.parse(x.feedPublishedAt),observedAt=Date.parse(x.observedAt);
  if(!Number.isFinite(publishedAt)||!Number.isFinite(observedAt)||publishedAt>observedAt||observedAt>now||now-publishedAt>TTL||typeof x.url!=='string')continue;
  const key=id(x.url),old=by.get(key);
  if(old){by.set(key,{...old,lastSeenAt:Math.max(old.lastSeenAt,observedAt)});continue;}
  const symbols=MEMORY_SYMBOLS.filter(s=>(x.possibleAssets??[]).some(a=>newsMatchesAsset(a,s)||a==='SHIB'&&s==='1000SHIBUSDT'||a==='PEPE'&&s==='1000PEPEUSDT'));
  by.set(key,{id:key,sourceId:x.sourceId,title:String(x.title??'').slice(0,350),sourceKind:x.sourceKind,url:x.url,feedPublishedAt:publishedAt,firstSeenAt:observedAt,lastSeenAt:observedAt,symbols,primaryTimeVerified:false,marketImpact:'UNKNOWN'});
 }
 return {policy:'weex-news-memory-v1',checkedAt:now,state:report.status,events:[...by.values()].sort((a,b)=>b.firstSeenAt-a.firstSeenAt).slice(0,MAX),sources:(report.sources??[]).map(s=>({id:s.id,status:s.status,count:s.count})),notTrade:true};
}
export function newsMemorySummary(s,now){
 if(!s)return null;
 const fresh=Number.isFinite(s.checkedAt)&&s.checkedAt<=now&&now-s.checkedAt<=25*M;
 const events=(s.events??[]).filter(x=>x.firstSeenAt<=now&&now-x.firstSeenAt<=TTL);
 return {state:fresh?s.state:'STALE',checkedAt:s.checkedAt,fresh,discovered:events.length,verified:0,sourceCount:s.sources?.length??0,availableSources:s.sources?.filter(x=>x.status==='FETCHED').length??0,sources:s.sources??[],matchedSymbols:MEMORY_SYMBOLS.filter(k=>events.some(x=>x.symbols.includes(k))),notTrade:true,changesLiveSignals:false};
}
export async function collectNewsMemory(prior,clock=Date.now,fetchImpl=fetch){
 // Rotate two media feeds plus one official feed per 5-minute cycle. At most
 // three requests per scheduled poll. No claims of complete source coverage.
 const now=clock(),tick=Math.floor(now/(5*M)),official=NEWS_DISCOVERY_SOURCES.filter(s=>s.kind==='OFFICIAL_FEED'),media=NEWS_DISCOVERY_SOURCES.filter(s=>s.kind==='MEDIA_DISCOVERY');
 const sources=[official[tick%official.length],media[(2*tick)%media.length],media[(2*tick+1)%media.length]];
 try{const r=await collectNewsDiscovery({fetchImpl,clock,sources});return mergeNewsMemory(prior,r,clock());}
 catch{return mergeNewsMemory(prior,{status:'UNAVAILABLE',candidates:[],sources:[]},clock());}
}
