// Independent observational research. No exchange credentials, trades, paid calls
// or changes to the current NEWS, ASTRA, OPTUNA or paper-portfolio policies.
import {createHash} from 'node:crypto';
import {parseDiscoveryFeed} from './v110-news-discovery.mjs';
import {MEMORY_SYMBOLS, memoryGroup} from '../memory-universe.mjs';

export const POLICY='global-intelligence-400-v1', M=60000, DAY=1440*M;
export const HORIZONS=[1,5,10,15,30,60,240];
const sha=x=>createHash('sha256').update(x).digest('hex').slice(0,32);
const rss=(id,group,url,assets,kind='OFFICIAL_FEED')=>({id,group,url,assets,kind});
const discover=(id,group,q,assets)=>rss(id,group,'https://news.google.com/rss/search?'+new URLSearchParams({q:q+' when:1d',hl:'en-US',gl:'US',ceid:'US:en'}),assets,'MEDIA_DISCOVERY');
const semi=['NVDA','AMD','MSFT','GOOGL','CSCO'], risk=['BTC','ETH','XAU','XAUT','NVDA'], energy=['XAU','XAUT','BTC'];
// External subjects are NOT trade symbols. Broadcom is delisted; Samsung, Apple,
// ANT and crude oil remain context-only until an independent universe review.
export const SOURCES=Object.freeze([
 rss('TRUMP_ARCHIVE','POLITICAL','https://www.trumpstruth.org/feed?limit=20',risk,'SECONDARY_ARCHIVE'),
 rss('SAMSUNG','TECH','https://news.samsung.com/global/feed',semi),
 rss('APPLE','TECH','https://www.apple.com/newsroom/rss-feed.rss',semi),
 discover('NVIDIA','TECH','NVIDIA (earnings OR GPU OR data center OR export OR chip OR partnership)',semi),
 rss('BROADCOM','TECH','https://investors.broadcom.com/rss/news-releases.xml',semi),
 discover('ANTHROPIC','AI','Anthropic Claude (announcement OR earnings OR partnership OR funding)',semi),
 discover('AI_SUPPLY_CHAIN','AI','(OpenAI OR Microsoft OR Google OR Amazon OR Meta OR TSMC OR Intel OR AMD) (AI OR HBM OR chip OR data center OR earnings)',semi),
 discover('RWA_BLACKROCK','TOKENIZATION','(BlackRock OR BUIDL OR Securitize OR iShares OR Franklin Templeton OR JPMorgan OR Kinexys) (tokenization OR tokenisation OR RWA OR ETF OR stablecoin OR blockchain)',['BTC','ETH','LINK','AVAX','SOL','ALGO']),
 discover('RWA_INFRA','TOKENIZATION','(Chainlink OR Ethereum OR Avalanche OR Solana OR Algorand OR Ripple OR Circle OR Tether OR DTCC) (tokenization OR tokenisation OR tokenized OR RWA)',['LINK','ETH','AVAX','SOL','ALGO','XRP']),
 discover('WHITE_HOUSE','POLITICAL','site:whitehouse.gov (tariffs OR sanctions OR oil OR crypto OR semiconductors)',risk),
 discover('IRAN','GEOPOLITICS','(Iran OR Hormuz OR Middle East) (oil OR sanctions OR ceasefire OR shipping OR exports)',energy),
 discover('OPEC_IEA','ENERGY','(OPEC OR IEA OR JODI OR EIA) (oil production OR oil supply OR crude oil OR monthly oil market report)',energy),
 discover('MARITIME','MARITIME','(PortWatch OR Kpler OR Vortexa OR MarineTraffic) (oil exports OR tanker OR shipping OR supply)',energy),
 discover('WEEX_LISTINGS','EXCHANGE','site:weex.com (TradFi OR perpetual) (listing OR delisting OR suspension)',[])
]);
export const PAID_NOT_CONNECTED=Object.freeze(['TRUTH_API','KPLER','VESSELFINDER','MARINETRAFFIC','VORTEXA']);
export const SUBJECTS=['SAMSUNG','AAPL','NVDA','ANT','AVGO','AMD','INTC','TSMC','MSFT','GOOGL','AMZN','META','OPENAI','BLACKROCK','BUIDL','SECURITIZE','IBIT','OPEC','IEA','EIA','JODI','WTI','BRENT'];
export const SEC_TICKERS=['AAPL','NVDA','AVGO','ANT','BLK','IBIT','AMD','MSFT','GOOGL','AMZN','META','INTC','TSM'];
const allowed=m=>new Set(MEMORY_SYMBOLS.filter(s=>m.includes(s.replace(/USDT$/,''))));
const n=x=>(typeof x==='number'||typeof x==='string'&&x.trim()!=='')&&Number.isFinite(Number(x))?Number(x):null;
export async function boundedGet(url,fetchImpl=fetch,{json=false,contact='',limit=900000}={}){
 const r=await fetchImpl(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(4500),headers:{Accept:json?'application/json':'application/rss+xml, application/xml, text/xml','User-Agent':contact||'WEEX-RADAR public research (github.com/Alex-Rodermel-spec/weex-radar)'}});
 if(!r.ok)throw Error('HTTP_'+r.status);
 if(Number(r.headers?.get?.('content-length')||0)>limit||!r.body?.getReader)throw Error('SIZE_OR_BODY');
 const reader=r.body.getReader(),parts=[];let size=0;
 try{while(true){const x=await reader.read();if(x.done)break;size+=x.value.length;if(size>limit){await reader.cancel();throw Error('SIZE');}parts.push(Buffer.from(x.value));}}finally{reader.releaseLock();}
 const body=Buffer.concat(parts).toString('utf8');return json?JSON.parse(body):body;
}
export function eventFrom(x,source,now){
 const publication=Date.parse(x.feedPublishedAt),observed=Date.parse(x.observedAt);
 if(!Number.isSafeInteger(observed)||observed>now||!Number.isSafeInteger(publication)||publication>observed||observed-publication>DAY||typeof x.url!=='string')return null;
 let url;try{url=new URL(x.url);if(url.protocol!=='https:'||url.username||url.password||url.port)return null;url.hash='';}catch{return null;}
 const provenance=source.kind==='OFFICIAL_FEED'&&url.hostname===new URL(source.url).hostname?'PUBLISHER_FEED':source.kind==='SECONDARY_ARCHIVE'?'SECONDARY_ARCHIVE':'DISCOVERY_ONLY';
 return {id:sha(url.href),source:source.id,group:source.group,provenance,url:url.href,title:String(x.title??'').slice(0,350),publishedAt:publication,firstSeenAt:observed,delayMs:observed-publication,symbols:[...allowed(source.assets)],marketImpact:'UNKNOWN',publicationTimeIndependentlyVerified:false};
}
export function secMap(raw){
 const out={};for(const x of Object.values(raw??{}))if(SEC_TICKERS.includes(x?.ticker)&&Number.isSafeInteger(x.cik_str)&&x.cik_str>0)out[x.ticker]=String(x.cik_str).padStart(10,'0');
 return out;
}
export function secEvents(raw,ticker,cik,observed){
 if(!SEC_TICKERS.includes(ticker)||!/^\d{10}$/.test(cik)||String(raw?.cik).replace(/^0+/,'')!==cik.replace(/^0+/,''))return [];
 const r=raw.filings?.recent,forms=new Set(['8-K','10-Q','10-K','6-K','20-F','S-1','S-1/A','424B4']);
 if(!Array.isArray(r?.accessionNumber))return [];
 const out=[];for(let i=0;i<Math.min(50,r.accessionNumber.length);i++){
  const a=r.accessionNumber[i],form=r.form?.[i],t=r.acceptanceDateTime?.[i];
  if(!forms.has(form)||!/^\d{10}-\d{2}-\d{6}$/.test(a)||typeof t!=='string'||!/(Z|[+-]\d\d:\d\d)$/.test(t))continue;
  const publishedAt=Date.parse(t);if(!Number.isFinite(publishedAt)||publishedAt>observed||observed-publishedAt>DAY)continue;
  const url='https://www.sec.gov/Archives/edgar/data/'+Number(cik)+'/'+a.replaceAll('-','')+'/'+a+'-index.htm';
  const assets=MEMORY_SYMBOLS.includes(ticker+'USDT')?[ticker]:ticker==='BLK'||ticker==='IBIT'?['BTC','ETH','LINK']:semi;
  out.push({id:sha(url),source:'SEC_'+ticker,group:ticker==='BLK'||ticker==='IBIT'?'TOKENIZATION':'TECH',provenance:'REGULATORY_FILING',url,title:ticker+' SEC '+form,publishedAt,firstSeenAt:observed,delayMs:observed-publishedAt,symbols:[...allowed(assets)],marketImpact:'UNKNOWN',publicationTimeIndependentlyVerified:false});
 }return out;
}
export function parsePortWatch(raw,now){
 // Aggregate daily tanker counts, not cargo quantities or live vessel positions.
 const rows=(raw?.features??[]).map(x=>x.attributes).filter(x=>x?.portname==='Strait of Hormuz'&&Number.isSafeInteger(x.date)&&x.date<=now&&Number.isSafeInteger(x.n_tanker)&&x.n_tanker>=0).sort((a,b)=>a.date-b.date);
 if(!rows.length)throw Error('PORTWATCH_SCHEMA');
 return rows.slice(-14).map(x=>({period:new Date(x.date).toISOString().slice(0,10),value:x.n_tanker,unit:'tankers/day',observedAt:now}));
}
export function parseEia(raw,now,unit){
 const rows=(raw?.response?.data??[]).filter(x=>typeof x.period==='string'&&/^\d{4}-\d\d-\d\d$/.test(x.period)&&Date.parse(x.period)<=now&&n(x.value)!==null&&n(x.value)>=0&&String(x.units??'').toLowerCase()===unit.toLowerCase());
 if(!rows.length)throw Error('EIA_SCHEMA_OR_UNIT');
 return rows.sort((a,b)=>a.period.localeCompare(b.period)).slice(-8).map(x=>({period:x.period,value:n(x.value),unit,observedAt:now}));
}
export function verifyContracts(raw,now){
 const symbols=raw?.data?.symbols??raw?.symbols;
 if(!Array.isArray(symbols))throw Error('WEEX_SCHEMA');
 const wanted=['CRUDEOILUSDT','WTIUSDT','BRENTUSDT','AAPLUSDT','NVDAUSDT','ANTUSDT','AVGOUSDT','SAMSUNGUSDT'];
 return wanted.map(symbol=>{const x=symbols.find(z=>z?.symbol===symbol);return {symbol,present:!!x,exchangeStatus:x&&typeof x.status==='string'?x.status:null,observedAt:now,tradeEnabled:false};});
}
export function newState(now){return {policy:POLICY,createdAt:now,slot:null,events:[],pending:[],results:[],metrics:{},sources:{},sec:{},contracts:[],skipped:0,missing:0,ordersSent:0,changesLiveSignals:false};}
export function ingest(state,events,now){
 const by=new Map(state.events.map(e=>[e.id,e]));
 for(const e of events){if(!e||by.has(e.id))continue;by.set(e.id,e);
  // Start after observation and processing, never at the retrospective timestamp.
  const first=(Math.ceil(now/M)+1)*M;
  for(const symbol of e.symbols.slice(0,4)){
   if(state.pending.length>=240||state.pending.some(p=>p.symbol===symbol&&Math.abs(p.first-first)<5*M)){state.skipped++;continue;}
   state.pending.push({id:e.id,group:e.group,provenance:e.provenance,symbol,first,detectedAt:e.firstSeenAt,entry:null,horizons:{}});
  }
 }
 state.events=[...by.values()].filter(e=>now-e.firstSeenAt<=14*DAY).sort((a,b)=>b.firstSeenAt-a.firstSeenAt).slice(0,1000);return state;
}
const finitePositive=x=>Number.isFinite(x)&&x>0;
export function observe(state,batch,now){
 if(!batch||!Number.isSafeInteger(batch.slot)||batch.slot>now||now-batch.slot>10*M)return state;
 const rows=new Map((batch.rows??[]).map(r=>[r.symbol,r]));
 // One endpoint study, no trade, no causal or net-profit claim; never synthesize gaps.
 for(const p of state.pending){
  const row=rows.get(p.symbol),map=new Map();for(const b of row?.closedBars??[])if(Number.isSafeInteger(b.t)&&b.t+M<=batch.slot&&finitePositive(b.o)&&finitePositive(b.c))map.set(b.t,map.has(b.t)?null:b);
  if(p.entry===null&&map.get(p.first))p.entry=map.get(p.first).o;
  for(const h of HORIZONS){if(p.horizons[h]||batch.slot<p.first+h*M)continue;
   const end=map.get(p.first+(h-1)*M);
   if(p.entry!==null&&end){p.horizons[h]='MEASURED';state.results.push({id:p.id,group:p.group,provenance:p.provenance,symbol:p.symbol,first:p.first,detectedAt:p.detectedAt,h,returnBps:10000*(end.c/p.entry-1),observedAt:now});}
   else if(batch.slot>=p.first+(h+10)*M){p.horizons[h]='MISSING';state.missing=(state.missing??0)+1;}
  }
 }
 state.pending=state.pending.filter(p=>HORIZONS.some(h=>!p.horizons[h])&&now-p.first<2*DAY);
 state.results=state.results.filter(x=>now-x.first<=30*DAY).slice(-6000);return state;
}
export function trainingObservations(state){
 const split=state.createdAt+7*DAY;
 return state.results.filter(x=>x.first<split&&x.first+x.h*M<=split&&x.observedAt<=split).map(({group,provenance,symbol,first,h,returnBps})=>({group,provenance,symbol,first,h,returnBps}));
}
export function researchExport(state,now){
 const split=state.createdAt+7*DAY,holdout=split+4*60*M;
 const train=trainingObservations(state);
 const forward=state.results.filter(x=>x.first>=holdout&&x.first+x.h*M<=now);
 const agg=rows=>{const m={};for(const r of rows){const k=[r.group,memoryGroup(r.symbol),r.h].join('/'),z=m[k]??={n:0,sum:0,absolute:0,up:0,down:0};z.n++;z.sum+=r.returnBps;z.absolute+=Math.abs(r.returnBps);z.up+=Number(r.returnBps>0);z.down+=Number(r.returnBps<0);}return m;};
 return {scope:'OBSERVATIONAL_ONLY',train:agg(train),holdout:agg(forward),trainN:train.length,holdoutN:forward.length,eligibleForPromotion:false,netProfitVerified:false,astraPaidCalls:0,optunaRuns:0};
}
export async function collectGlobal(state,{clock=Date.now,fetchImpl=fetch,env={},batch=null}={}){
 const now=clock(),slot=Math.floor(now/(5*M))*5*M;if(state.slot!==null&&slot<=state.slot)return state;
 const s=structuredClone(state);observe(s,batch,now);
 // At most four requests per cycle; independent, bounded and deliberately inexpensive.
 const tick=Math.floor(slot/(5*M)),rotation=SOURCES.slice(1),selected=[SOURCES[0],rotation[(2*tick)%rotation.length],rotation[(2*tick+1)%rotation.length]];
 const extras=async()=>{
  let id='PORTWATCH';
  try{
   if(!s.sources.PORTWATCH||now-s.sources.PORTWATCH.at>=6*60*M){
    const u='https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/Daily_Chokepoints_Data/FeatureServer/0/query?'+new URLSearchParams({where:"portname='Strait of Hormuz'",outFields:'portname,date,n_tanker',orderByFields:'date DESC',resultRecordCount:'14',returnGeometry:'false',f:'json'});
    s.metrics.PORTWATCH=parsePortWatch(await boundedGet(u,fetchImpl,{json:true}),clock());
   }else if(!s.sources.WEEX_CONTRACTS||now-s.sources.WEEX_CONTRACTS.at>=60*M){id='WEEX_CONTRACTS';s.contracts=verifyContracts(await boundedGet('https://api-contract.weex.com/capi/v3/market/exchangeInfo',fetchImpl,{json:true,limit:2000000}),clock());}
   else if(env.EIA_API_KEY&&(!s.sources.EIA_PRODUCTION||now-s.sources.EIA_PRODUCTION.at>=60*M)){id='EIA_PRODUCTION';
    const u='https://api.eia.gov/v2/seriesid/PET.WCRFPUS2.W?'+new URLSearchParams({api_key:env.EIA_API_KEY,length:'8','sort[0][column]':'period','sort[0][direction]':'desc'});
    s.metrics.EIA_PRODUCTION=parseEia(await boundedGet(u,fetchImpl,{json:true}),clock(),'MBBL/D');
   }else if(env.EIA_API_KEY&&(!s.sources.EIA_STOCKS||now-s.sources.EIA_STOCKS.at>=60*M)){id='EIA_STOCKS';
    const u='https://api.eia.gov/v2/seriesid/PET.WCESTUS1.W?'+new URLSearchParams({api_key:env.EIA_API_KEY,length:'8','sort[0][column]':'period','sort[0][direction]':'desc'});
    s.metrics.EIA_STOCKS=parseEia(await boundedGet(u,fetchImpl,{json:true}),clock(),'MBBL');
   }else if(env.GLOBAL_SEC_CONTACT&&(!s.sec.map||now-s.sec.at>=DAY)){id='SEC_MAP';
    const map=secMap(await boundedGet('https://www.sec.gov/files/company_tickers.json',fetchImpl,{json:true,contact:env.GLOBAL_SEC_CONTACT,limit:3000000}));if(!Object.keys(map).length)throw Error('EMPTY_SEC_MAP');s.sec={map,at:clock()};
   }else if(env.GLOBAL_SEC_CONTACT&&s.sec.map){const tickers=Object.keys(s.sec.map),ticker=tickers[tick%tickers.length],cik=s.sec.map[ticker];id='SEC_'+ticker;
    const raw=await boundedGet('https://data.sec.gov/submissions/CIK'+cik+'.json',fetchImpl,{json:true,contact:env.GLOBAL_SEC_CONTACT,limit:3000000});const events=secEvents(raw,ticker,cik,clock());s.sources[id]={at:clock(),status:'FETCHED',count:events.length};return events;
   }else return [];
   s.sources[id]={at:clock(),status:'FETCHED'};return [];
  }catch{s.sources[id]={at:clock(),status:'UNAVAILABLE'};return [];}
 };
 const events=await Promise.all([...selected.map(async source=>{
  try{const xml=await boundedGet(source.url,fetchImpl),at=clock(),candidates=parseDiscoveryFeed(xml,source,at).map(x=>eventFrom(x,source,at)).filter(Boolean);
   s.sources[source.id]={at,status:'FETCHED',count:candidates.length};return candidates;
  }catch{s.sources[source.id]={at:clock(),status:'UNAVAILABLE'};return [];}
 }),extras()]);
 ingest(s,events.flat(),clock());s.slot=slot;return s;
}
// A future ASTRA request can consume this bounded TRAIN-only summary, not raw
// headlines or HOLDOUT. Optuna gets observations, not synthetic trades.
export function trainingExport(state,now){
 const r=researchExport(state,now);
 return {scope:'TRAIN_ONLY_OBSERVATIONS',astra:{aggregates:r.train,n:r.trainN,warning:'Association only. Do not select real positions.'},optuna:{rows:trainingObservations(state),readyForEconomicOptimization:false},automaticPromotion:false};
}
export function summary(s,now){
 return {state:s.slot===null?'EMPTY':'OBSERVATION',slot:s.slot,sourceStates:s.sources,paidNotConnected:PAID_NOT_CONNECTED,events:s.events.length,pending:s.pending.length,skipped:s.skipped,missing:s.missing??0,metrics:s.metrics,contracts:s.contracts,research:researchExport(s,now),ordersSent:0,changesLiveSignals:false};
}

// The existing market-memory invocation already owns the schedule. Its core
// checkpoint must be durably saved before this optional hook is considered.
// No extra scheduled invocation; a late or failing observer never rewrites
// the core result. Do not use shared production storage from preview.
export async function globalAfterMemory(result,{env=process.env,startedAt,clock=Date.now,run}={}){
 const safe={ordersSent:0,changesLiveSignals:false};
 if(env.VERCEL_ENV!=='production'||env.GLOBAL_INTELLIGENCE_ENABLED!=='true')return {state:'DISABLED',...safe};
 if(result?.state!=='SAVED'||!Number.isSafeInteger(result.slot)||result.slot%(5*M)!==0)return {state:'NOT_DUE',...safe};
 const now=clock();
 if(!Number.isFinite(startedAt)||now<startedAt||now-startedAt>22000||now<result.slot||now>=result.slot+M)return {state:'TIME_BUDGET',...safe};
 try{
  const x=await run();
  return {state:x?.state??'UNAVAILABLE',slot:x?.slot??result.slot,events:x?.events??null,pending:x?.pending??null,sourceStates:Object.fromEntries(Object.entries(x?.sourceStates??{}).map(([k,v])=>[k,v.status])),...safe};
 }catch{return {state:'UNAVAILABLE',slot:result.slot,...safe};}
}
