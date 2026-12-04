// Scheduled read-only discovery. Official publication != verified original event.
import {createHash} from 'node:crypto';
import {collectNewsDiscovery} from './v110-news-discovery.mjs';
const AGE=90*60_000;
const officialHosts={FED:'www.federalreserve.gov',SEC:'www.sec.gov',ETH_FOUNDATION:'blog.ethereum.org'};
const materialRules={
 FED:/monetary policy|federal open market committee|interest rate|fomc|financial stability|tariff|bank supervision/i,
 SEC:/crypto|digital asset|bitcoin|ethereum|exchange.traded|stablecoin|token|securities exchange/i,
 ETH_FOUNDATION:/upgrade|hard fork|security|vulnerab|mainnet|protocol|pectra|fusaka|glamsterdam/i
};
export function officialPublicationCandidates(items,now){
 const found=new Map();
 for(const x of items??[]){
  if(x.sourceKind!=='OFFICIAL_FEED'||!Object.hasOwn(officialHosts,x.sourceId)||!materialRules[x.sourceId].test(x.title??''))continue;
  const p=Date.parse(x.feedPublishedAt),observed=Date.parse(x.observedAt);
  if(!Number.isFinite(p)||!Number.isFinite(observed)||p>observed||observed>now||now-p>AGE)continue;
  try{
   const u=new URL(x.url);
   if(u.protocol!=='https:'||u.hostname!==officialHosts[x.sourceId]||u.username||u.password||u.port||u.href.length>500)continue;
   u.hash='';u.search='';
   const id=createHash('sha256').update('official-publication-v1|'+u.href+'|'+p).digest('hex').slice(0,32);
   found.set(id,{sequenceId:id,url:u.href,publishedAt:p,officialPublication:true,
    summary:'Официальная публикация ('+x.sourceId+'). Заголовок оригинала: '+String(x.title).replace(/\s+/g,' ').slice(0,350)+'\nВлияние на рынок и время исходного события не подтверждены.',
    assets:x.sourceId==='FED'?['BTC','XRP','GOLD']:x.sourceId==='SEC'?['BTC','XRP','ETH']:['ETH']});
  }catch{}
 }
 return [...found.values()].sort((a,b)=>b.publishedAt-a.publishedAt).slice(0,3);
}
export async function collectScheduledNews({discover=collectNewsDiscovery,clock=Date.now}={}){
 const discovery=await discover({clock});
 const now=clock(),official=officialPublicationCandidates(discovery.candidates,now);
 return {official,diagnostics:{version:'news-scheduled-collector-v1',observedAt:new Date(now).toISOString(),
  status:discovery.status,sources:discovery.sources,discovered:discovery.candidates.length,
  gtaCandidates:discovery.candidates.filter(x=>x.possibleAssets?.includes('GTA6')).length,
  officialPublicationCandidates:official.length,originalEventsVerified:0,
  impactVerified:false,changesLiveSignals:false,ordersSent:0}};
}
