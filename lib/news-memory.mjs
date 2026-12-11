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
// Verify primary publisher provenance separately from the time of the underlying
// event and editorial market direction. No inference from headline or domain alone.
export function officialLink(e){
 const source=NEWS_DISCOVERY_SOURCES.find(x=>x.id===e.sourceId&&x.kind==='OFFICIAL_FEED');
 if(!source||e.sourceKind!=='OFFICIAL_FEED')return null;
 try{const u=new URL(e.url),feed=new URL(source.url);
  return u.protocol==='https:'&&u.hostname===feed.hostname&&!u.username&&!u.password&&!u.port?u.href:null;
 }catch{return null;}
}
export function primaryPublication(html){
 // Accept only explicit, zoned publication metadata. No date-only guessing.
 const tags=String(html).match(/<meta\b[^>]{0,1000}>/gi)??[];
 for(const tag of tags){
  const attrs=Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*["']([^"']*)["']/g)].map(m=>[m[1].toLowerCase(),m[2]]));
  if(!['article:published_time','datepublished','datePublished','publishdate'].includes(attrs.property??attrs.name??attrs.itemprop))continue;
  const v=attrs.content??'';
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:\d{2})$/i.test(v))continue;
  const t=Date.parse(v);if(Number.isFinite(t))return t;
 }return null;
}
export async function verifyOfficialPublication(memory,clock,fetchImpl){
 const now=clock(),e=memory.events.find(x=>officialLink(x)&&!x.primaryPageVerified&&(!x.pageCheckedAt||now-x.pageCheckedAt>=30*M));
 if(!e)return memory;
 e.pageCheckedAt=now;e.primaryPageStatus='UNAVAILABLE';
 try{
  const url=officialLink(e),r=await fetchImpl(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(2500),headers:{Accept:'text/html','User-Agent':'WEEX-RADAR public research'}});
  if(!r.ok||Number(r.headers?.get?.('content-length')||0)>500000)return memory;
  const reader=r.body?.getReader();if(!reader)return memory;
  const parts=[];let bytes=0;
  try{while(true){const x=await reader.read();if(x.done)break;bytes+=x.value.length;if(bytes>500000){await reader.cancel();return memory;}parts.push(x.value);}}finally{reader.releaseLock();}
  const raw=Buffer.concat(parts.map(x=>Buffer.from(x))).toString('utf8');
  const at=primaryPublication(raw);e.primaryPageStatus='OFFICIAL_PAGE_REACHED';
  if(at!==null&&at<=now&&Math.abs(at-e.feedPublishedAt)<=M){e.primaryPageVerified=true;e.primaryPagePublishedAt=at;e.primaryPageStatus='PUBLICATION_TIME_MATCHED';}
 }catch{}
 return memory;
}
export function newsMemorySummary(s,now){
 if(!s)return null;
 const fresh=Number.isFinite(s.checkedAt)&&s.checkedAt<=now&&now-s.checkedAt<=25*M;
 const events=(s.events??[]).filter(x=>x.firstSeenAt<=now&&now-x.firstSeenAt<=TTL);
 return {state:fresh?s.state:'STALE',checkedAt:s.checkedAt,fresh,discovered:events.length,verified:0,officialFeedLinks:events.filter(officialLink).length,officialPageReached:events.filter(x=>['OFFICIAL_PAGE_REACHED','PUBLICATION_TIME_MATCHED'].includes(x.primaryPageStatus)).length,publicationTimesMatched:events.filter(x=>x.primaryPageVerified===true).length,sourceCount:s.sources?.length??0,availableSources:s.sources?.filter(x=>x.status==='FETCHED').length??0,sources:s.sources??[],matchedSymbols:MEMORY_SYMBOLS.filter(k=>events.some(x=>x.symbols.includes(k))),notTrade:true,changesLiveSignals:false};
}
export async function collectNewsMemory(prior,clock=Date.now,fetchImpl=fetch){
 // Rotate two media feeds plus one official feed per 5-minute cycle. At most
 // three feed requests plus at most one allowlisted primary page per poll.
 // No claims of complete source coverage.
 const now=clock(),tick=Math.floor(now/(5*M)),official=NEWS_DISCOVERY_SOURCES.filter(s=>s.kind==='OFFICIAL_FEED'),media=NEWS_DISCOVERY_SOURCES.filter(s=>s.kind==='MEDIA_DISCOVERY');
 const sources=[official[tick%official.length],media[(2*tick)%media.length],media[(2*tick+1)%media.length]];
 try{const r=await collectNewsDiscovery({fetchImpl,clock,sources});return await verifyOfficialPublication(mergeNewsMemory(prior,r,clock()),clock,fetchImpl);}
 catch{return mergeNewsMemory(prior,{status:'UNAVAILABLE',candidates:[],sources:[]},clock());}
}
