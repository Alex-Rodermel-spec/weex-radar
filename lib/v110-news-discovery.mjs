// Read-only NEWS RADAR discovery, never a live signal or verified event.
const MIN=60_000, MAX_AGE=24*60*MIN;
const groups=[
 ['BTC-investors',['BTC'], '"Michael Saylor" OR "Warren Buffett" OR "Larry Fink" OR "Cathie Wood" OR "Ray Dalio" OR "Michael Burry" OR "Bill Ackman" OR "George Soros"'],
 ['DOGE-Tesla',['DOGE','TSLA'], '"Elon Musk" (Dogecoin OR DOGE OR Tesla OR Bitcoin)'],
 ['XRP',['XRP'], '"Brad Garlinghouse" OR "Ripple XRP"'],
 ['ETH-SOL',['ETH','SOL'], '"Vitalik Buterin" OR "Anatoly Yakovenko"'],
 ['Crypto-leaders',['BTC','ETH','BNB','TRX','HYPE'], '"Changpeng Zhao" OR "Arthur Hayes" OR "Justin Sun" OR "Brian Armstrong" OR "Jeff Yan" Hyperliquid'],
 ['Whale-ETF',['BTC','ETH','XRP'], '(crypto OR bitcoin OR ethereum OR XRP) (whale OR "ETF inflows" OR "ETF outflows" OR "large transfer")'],
 ['ALGO',['ALGO'], 'Algorand (announcement OR integration OR upgrade OR partnership OR AMA OR quantum)'],
 ['Quantum-security',['ALGO','BTC','ETH','ZEC','CRYPTO'], '(blockchain OR cryptocurrency OR Bitcoin OR Algorand) ("post-quantum" OR "quantum threat" OR "quantum security" OR "quantum computing")'],
 ['Altcoin-projects',['ADA','LINK','SUI','AVAX','ZEC'], '(Cardano OR Chainlink OR "Sui blockchain" OR "Avalanche blockchain" OR Zcash) (announcement OR upgrade OR partnership OR launch OR listing)'],
 ['Meme-projects',['SHIB','PEPE'], '(Shiba Inu OR "Pepe coin" OR SHIB OR PEPE) (crypto OR token) (announcement OR listing OR launch OR upgrade)'],
 ['Binance-listings',['CRYPTO'], 'Binance (listing OR delisting OR futures OR announcement OR maintenance)'],
 ['Macro-policy',['BTC','XRP','GOLD'], '(Trump OR "Federal Reserve" OR SEC) (crypto OR tariffs OR inflation OR interest rates)']
];
const searchUrl=q=>'https://news.google.com/rss/search?'+new URLSearchParams({q:q+' when:1d',hl:'en-US',gl:'US',ceid:'US:en'});
export const NEWS_DISCOVERY_SOURCES=Object.freeze([
 {id:'FED',kind:'OFFICIAL_FEED',assets:['BTC','XRP','GOLD'],url:'https://www.federalreserve.gov/feeds/press_all.xml'},
 {id:'SEC',kind:'OFFICIAL_FEED',assets:['BTC','XRP','ETH'],url:'https://www.sec.gov/news/pressreleases.rss'},
 {id:'ECB-PRESS',kind:'OFFICIAL_FEED',assets:['EUR','GOLD'],url:'https://www.ecb.europa.eu/rss/press.html'},
 {id:'ECB-STATS',kind:'OFFICIAL_FEED',assets:['EUR','GOLD'],url:'https://www.ecb.europa.eu/rss/statpress.html'},
 {id:'BLS-CPI',kind:'OFFICIAL_FEED',assets:['BTC','GOLD','EUR'],url:'https://www.bls.gov/feed/cpi.rss'},
 {id:'BLS-JOBS',kind:'OFFICIAL_FEED',assets:['BTC','GOLD','EUR'],url:'https://www.bls.gov/feed/empsit.rss'},
 ...groups.map(([id,assets,q])=>({id,kind:'MEDIA_DISCOVERY',assets,url:searchUrl(q)}))
]);
const xmlText=s=>s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<[^>]*>/g,'').replace(/&(amp|lt|gt|quot|apos|#39);/g,(_,x)=>({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",'#39':"'"}[x])).trim();
const tag=(item,name)=>xmlText(item.match(new RegExp('<'+name+'(?:\\s[^>]*)?>([\\s\\S]*?)<\\/'+name+'>','i'))?.[1]||'');
const safeUrl=s=>{try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password&&u.href.length<=900?u.href:null}catch{return null}};
export function parseDiscoveryFeed(xml,source,detectedAt){
 if(typeof xml!=='string'||xml.length>600_000||!/<rss[\s>]|<rdf:RDF[\s>]/i.test(xml))throw Error('UNSUPPORTED_FEED');
 const items=[];
 for(const m of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)){
  const title=tag(m[1],'title').slice(0,350),url=safeUrl(tag(m[1],'link'));
  const timestamp=tag(m[1],'pubDate')||tag(m[1],'dc:date');
  // Never interpret an unzoned official publication using the server timezone.
  if(source.kind==='OFFICIAL_FEED'&&!/(?:GMT|UTC|[+-]\d{4}|[+-]\d{2}:\d{2}|Z)$/i.test(timestamp.trim()))continue;
  const published=Date.parse(timestamp);
  if(!title||!url||!Number.isFinite(published)||published>detectedAt||detectedAt-published>MAX_AGE)continue;
  items.push({title,url,sourceId:source.id,sourceKind:source.kind,
   publisher:tag(m[1],'source').slice(0,120)||null,possibleAssets:source.assets,
   feedPublishedAt:new Date(published).toISOString(),observedAt:new Date(detectedAt).toISOString(),
   feedAgeSeconds:Math.floor((detectedAt-published)/1000),
   primaryTimeVerified:false,marketImpact:'UNKNOWN',status:'UNVERIFIED_DISCOVERY',
   researchWindowsMinutes:[1,5,10,15,30]});
  if(items.length>=25)break;
 }
 return items;
}
export async function collectNewsDiscovery({fetchImpl=fetch,clock=Date.now,sources=NEWS_DISCOVERY_SOURCES}={}){
 const results=await Promise.all(sources.map(async source=>{
  try{
   const r=await fetchImpl(source.url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(4500),
    headers:{Accept:'application/rss+xml, application/xml, text/xml','User-Agent':'WEEX-RADAR public news research contact via github.com/Alex-Rodermel-spec/weex-radar'}});
   if(!r.ok)throw Error('HTTP_'+r.status);
   const length=Number(r.headers?.get?.('content-length')||0);
   if(length>600_000)throw Error('FEED_TOO_LARGE');
   const xml=await r.text(), observedAt=clock();
   const items=parseDiscoveryFeed(xml,source,observedAt);
   return {id:source.id,status:'FETCHED',count:items.length,items};
  }catch{return {id:source.id,status:'UNAVAILABLE',count:0,items:[]}}
 }));
 const unique=new Map();
 for(const r of results)for(const item of r.items){
  const key=item.url;
  if(!unique.has(key))unique.set(key,item);
  else{
   const prev=unique.get(key);
   prev.possibleAssets=[...new Set([...prev.possibleAssets,...item.possibleAssets])];
  }
 }
 const candidates=[...unique.values()].sort((a,b)=>b.feedPublishedAt.localeCompare(a.feedPublishedAt)).slice(0,80);
 return {mode:'V110_NEWS_DISCOVERY_RESEARCH',status:results.every(r=>r.status==='FETCHED')?'FETCHED':results.some(r=>r.status==='FETCHED')?'PARTIAL':'UNAVAILABLE',
  sources:results.map(({items,...r})=>r),candidates,
  primaryTimesVerified:0,automaticPolling:false,firstDetectionVerified:false,
  changesLiveSignals:false,ordersSent:0,
  warning:'Feed publication and this request observation are not original event or first-detection proof. Candidates are not market signals. No direct X or on-chain feed; no verified market outcomes.'};
}
export async function handleNewsDiscovery(req,res){
 res.setHeader('Cache-Control','public, s-maxage=60, stale-while-revalidate=60');
 res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
 const data=await collectNewsDiscovery();
 return res.status(data.status==='UNAVAILABLE'?503:200).json(data);
}
