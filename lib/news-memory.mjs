// Automatic news discovery memory: immutable first-observation timestamps.
// RSS publication timestamps are not independently verified event times.
// No direction inference, live filter, trade, notification or extra cron.
import {createHash} from 'node:crypto';
import {collectNewsDiscovery,NEWS_DISCOVERY_SOURCES} from './v110-news-discovery.mjs';
import {MEMORY_SYMBOLS,newsMatchesAsset} from '../memory-universe.mjs';
import {externalView418} from './external-context-418.mjs';
const M=60000,TTL=24*60*M,MAX=100,OFFICIAL_RESERVE=20;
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
 const sorted=[...by.values()].sort((a,b)=>b.firstSeenAt-a.firstSeenAt),reserved=sorted.filter(officialLink).slice(0,OFFICIAL_RESERVE),ids=new Set(reserved.map(x=>x.id));
 return {policy:'weex-news-memory-v1',checkedAt:now,state:report.status,events:[...reserved,...sorted.filter(x=>!ids.has(x.id)).slice(0,MAX-reserved.length)].sort((a,b)=>b.firstSeenAt-a.firstSeenAt),sources:(report.sources??[]).map(s=>({id:s.id,status:s.status,count:s.count})),notTrade:true};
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
 const times=[];
 const tags=String(html).match(/<meta\b[^>]{0,1000}>/gi)??[];
 for(const tag of tags){
  const attrs=Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*["']([^"']*)["']/g)].map(m=>[m[1].toLowerCase(),m[2]]));
  if(!['article:published_time','datepublished','datePublished','publishdate'].includes(attrs.property??attrs.name??attrs.itemprop))continue;
  const v=attrs.content??'';
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:\d{2})$/i.test(v))continue;
  const t=Date.parse(v);if(Number.isFinite(t))times.push(t);
 }
 for(const m of String(html).matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]{1,40000}?)<\/script>/gi)){
  try{const parsed=JSON.parse(m[1]),queue=Array.isArray(parsed)?parsed.slice(0,20):[parsed];
   for(let i=0;i<queue.length&&i<40;i++){const x=queue[i];if(!x||typeof x!=='object')continue;if(Array.isArray(x['@graph']))queue.push(...x['@graph'].slice(0,20));
    if(!['Article','NewsArticle','BlogPosting','Report'].some(t=>[x['@type']].flat().includes(t)))continue;
    const v=x.datePublished;if(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:\d{2})$/i.test(v)){const t=Date.parse(v);if(Number.isFinite(t))times.push(t);}
   }
  }catch{}
 }
 // Multiple publisher metadata fields must not disagree beyond the same minute.
 if(!times.length||Math.max(...times)-Math.min(...times)>M)return null;
 return times[0];
}
export async function verifyOfficialPublication(memory,clock,fetchImpl){
 const now=clock(),blocked=new Set(memory.events.filter(x=>['HTTP_403','HTTP_429'].includes(x.primaryPageFailure)&&Number.isFinite(x.pageCheckedAt)&&now-x.pageCheckedAt<6*60*M&&officialLink(x)).map(x=>new URL(officialLink(x)).hostname)),e=memory.events.filter(x=>officialLink(x)&&!blocked.has(new URL(officialLink(x)).hostname)&&!x.primaryPageVerified&&(!x.pageCheckedAt||now-x.pageCheckedAt>=30*M)).sort((a,b)=>(a.pageCheckedAt??0)-(b.pageCheckedAt??0)||a.firstSeenAt-b.firstSeenAt)[0];
 if(!e)return memory;
 e.pageCheckedAt=now;e.primaryPageStatus='UNAVAILABLE';e.primaryPageFailure='FETCH_FAILED';
 try{
  const url=officialLink(e),r=await fetchImpl(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(2500),headers:{Accept:'text/html','User-Agent':'WEEX-RADAR public research'}});
  if(!r.ok){e.primaryPageFailure=Number.isInteger(r.status)?'HTTP_'+r.status:'HTTP_ERROR';return memory;}if(Number(r.headers?.get?.('content-length')||0)>500000){e.primaryPageFailure='SIZE_LIMIT';return memory;}
  const reader=r.body?.getReader();if(!reader){e.primaryPageFailure='NO_BODY';return memory;}
  const parts=[];let bytes=0;
  try{while(true){const x=await reader.read();if(x.done)break;bytes+=x.value.length;if(bytes>500000){await reader.cancel();e.primaryPageFailure='SIZE_LIMIT';return memory;}parts.push(x.value);}}finally{reader.releaseLock();}
  const raw=Buffer.concat(parts.map(x=>Buffer.from(x))).toString('utf8');
  const at=primaryPublication(raw);e.primaryPageStatus='OFFICIAL_PAGE_REACHED';e.primaryPageFailure=at===null?'NO_ZONED_PUBLICATION_TIME':'PUBLICATION_TIME_MISMATCH';
  if(at!==null&&at<=now&&Math.abs(at-e.feedPublishedAt)<=M){e.primaryPageVerified=true;e.primaryPagePublishedAt=at;e.primaryPageStatus='PUBLICATION_TIME_MATCHED';e.primaryPageFailure=null;}
 }catch{}
 return memory;
}
export function newsMemorySummary(s,now){
 if(!s)return null;
 const fresh=Number.isFinite(s.checkedAt)&&s.checkedAt<=now&&now-s.checkedAt<=25*M;
 const events=(s.events??[]).filter(x=>x.firstSeenAt<=now&&now-x.firstSeenAt<=TTL);
 return {state:fresh?s.state:'STALE',checkedAt:s.checkedAt,fresh,externalContext:externalView418(s.external418,now),discovered:events.length,verified:0,eventVerificationState:'NOT_IMPLEMENTED',officialFeedPublished:events.filter(officialLink).length,blockedPublisherHosts:[...new Set(events.filter(x=>officialLink(x)&&['HTTP_403','HTTP_429'].includes(x.primaryPageFailure)&&now-x.pageCheckedAt<6*60*M).map(x=>new URL(officialLink(x)).hostname))],publicationDiagnostics:events.filter(officialLink).reduce((a,x)=>{const k=x.primaryPageFailure??x.primaryPageStatus??'NOT_CHECKED';a[k]=(a[k]??0)+1;return a;},{}),officialFeedLinks:events.filter(officialLink).length,officialPageReached:events.filter(x=>['OFFICIAL_PAGE_REACHED','PUBLICATION_TIME_MATCHED'].includes(x.primaryPageStatus)).length,publicationTimesMatched:events.filter(x=>x.primaryPageVerified===true).length,sourceCount:s.sources?.length??0,availableSources:s.sources?.filter(x=>x.status==='FETCHED').length??0,sources:s.sources??[],matchedSymbols:MEMORY_SYMBOLS.filter(k=>events.some(x=>x.symbols.includes(k))),notTrade:true,changesLiveSignals:false};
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
