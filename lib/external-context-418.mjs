// #418 Public macro context: observations, not signals. No paid API or orders.
// Poll at most one fixed source in an already scheduled news cycle.
import {createHash} from 'node:crypto';
import {MEMORY_SYMBOLS} from '../memory-universe.mjs';
const M=60000,H=60*M,D=24*H,MAX_BYTES=600000,MAX_EVENTS=12;
export const EXTERNAL418='external-context-418-v1';
export const HORIZONS418=Object.freeze([5,15,30,60,240]);
const flags={notTrade:true,ordersSent:0,changesLiveSignals:false,automaticPromotion:false};
const ISO=t=>new Date(t).toISOString().slice(0,10);
const unixDate=s=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return null;const t=Date.parse(s+'T00:00:00Z');return Number.isFinite(t)&&ISO(t)===s?t:null;};
const arc='https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/Daily_Chokepoints_Data/FeatureServer/0/query';
export const SOURCES418=Object.freeze([
 {id:'WHITE_HOUSE',interval:15*M,maxAge:D,url:'https://www.whitehouse.gov/news/'},
 {id:'OPEC',interval:H,maxAge:7*D,url:'https://www.opec.org/press-releases.html'},
 {id:'EIA_STOCKS',interval:H,maxAge:14*D,url:'https://www.eia.gov/dnav/pet/pet_stoc_wstk_dcu_NUS_W.htm'},
 {id:'EIA_PRODUCTION',interval:H,maxAge:14*D,url:'https://www.eia.gov/dnav/pet/pet_sum_sndw_dcus_nus_w.htm'},
 {id:'OIL_SPOT_FRED_EIA',interval:6*H,maxAge:7*D,url:t=>'https://fred.stlouisfed.org/graph/fredgraph.csv?'+new URLSearchParams({id:'DCOILWTICO,DCOILBRENTEU',cosd:ISO(t-14*D)})},
 {id:'PORTWATCH_TANKERS',interval:6*H,maxAge:14*D,url:t=>arc+'?'+new URLSearchParams({where:"date >= DATE '"+ISO(t-21*D)+"' AND (portname LIKE '%Hormuz%' OR portname LIKE '%Suez%' OR portname LIKE '%Mandeb%')",outFields:'date,portname,n_tanker',returnGeometry:'false',orderByFields:'date DESC',resultRecordCount:'100',f:'json'})}
]);
const clean=s=>String(s).replace(/<[^>]*>/g,' ').replace(/&(?:nbsp|#160);/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/\s+/g,' ').trim();
const number=s=>/^[-+]?\d+(?:,\d{3})*(?:\.\d+)?$/.test(String(s).trim())?Number(String(s).replace(/,/g,'')):null;
const cells=s=>[...s.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(m=>clean(m[1]));
function dateUS(s,now){const m=/^(\d\d)\/(\d\d)\/(\d\d|\d{4})$/.exec(s);if(!m)return null;const year=m[3].length===2?2000+Number(m[3]):Number(m[3]);const d=unixDate(year+'-'+m[1]+'-'+m[2]);return d!==null&&d<=now?d:null;}
export function parseWeekly418(html,id,now){
 const label=id==='EIA_STOCKS'?'Commercial Crude Oil (Excl. Lease Stock)':'Domestic Production';
 const rows=[...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(m=>cells(m[1]));
 let dates=null,target=null;
 for(const r of rows){
  const ds=r.map(x=>dateUS(x,now)).filter(x=>x!==null);
  if(ds.length>=2&&ds.length<=8&&ds.every((d,i)=>!i||d-ds[i-1]===7*D))dates=ds;
  if(r.some(x=>x.toLowerCase()===label.toLowerCase())){if(target)throw Error('AMBIGUOUS_ROW');target=r.slice(r.findIndex(x=>x.toLowerCase()===label.toLowerCase())+1);}
 }
 if(!target||!dates)throw Error('SCHEMA');
 // Do not skip missing observations or align to a different week.
 const vals=target.slice(0,dates.length).map(number),min=id==='EIA_STOCKS'?100000:1000,max=id==='EIA_STOCKS'?1000000:25000;
 if(vals.length!==dates.length||vals.some(v=>!Number.isFinite(v)||v<min||v>max))throw Error('INVALID_NUMERIC_ROW');
 const at=dates.at(-1),value=vals.at(-1),previous=vals.at(-2);
 if(now-at>14*D)throw Error('STALE_PERIOD');
 return {period:ISO(at),value,previous,delta:value-previous,unit:id==='EIA_STOCKS'?'THOUSAND_BARRELS':'THOUSAND_BARRELS_PER_DAY'};
}
export function parseOilPrice418(raw,now){
 const lines=raw.trim().split(/\r?\n/),header=lines.shift()?.replace(/^\uFEFF/,'').split(',');
 const dateIndex=header?.findIndex(x=>/^(observation_date|DATE)$/i.test(x))??-1,wi=header?.indexOf('DCOILWTICO')??-1,bi=header?.indexOf('DCOILBRENTEU')??-1;
 if(Math.min(dateIndex,wi,bi)<0||lines.length>40)throw Error('SCHEMA');
 const rows=lines.map(l=>l.split(',')).map(r=>({at:unixDate(r[dateIndex]),w: number(r[wi]),b:number(r[bi])})).filter(r=>r.at!==null&&r.at<=now&&r.w>0&&r.w<500&&r.b>0&&r.b<500).sort((a,b)=>a.at-b.at);
 const x=rows.at(-1),p=rows.at(-2);if(!x||!p||x.at<=p.at||now-x.at>7*D)throw Error('STALE_OR_MISSING');
 return {period:ISO(x.at),wti:x.w,brent:x.b,wtiDelta:Math.round((x.w-p.w)*100)/100,brentDelta:Math.round((x.b-p.b)*100)/100,unit:'USD_PER_BARREL_DAILY_NOT_LIVE'};
}
export function parseTankers418(raw,now){
 const j=JSON.parse(raw);if(j.error||!Array.isArray(j.features)||j.exceededTransferLimit||j.features.length>100)throw Error('SCHEMA');
 const aliases={HORMUZ:/hormuz/i,SUEZ:/suez/i,BAB_EL_MANDEB:/mandeb/i},by={};
 for(const {attributes:a} of j.features){
  const name=Object.keys(aliases).find(k=>aliases[k].test(a?.portname??'')),at=a?.date,n=a?.n_tanker;
  if(!name||!Number.isSafeInteger(at)||at>now||now-at>21*D||!Number.isSafeInteger(n)||n<0||n>1000)continue;
  const day=ISO(at),list=by[name]??={};
  if(Object.hasOwn(list,day)&&list[day]!==n)throw Error('CONFLICTING_DATA');
  list[day]=n;
 }
 const points={};
 for(const k of Object.keys(aliases)){
  const list=by[k]??{},days=Object.keys(list).sort(),period=days.at(-1);
  if(!period||now-unixDate(period)>14*D)continue;
  const baseline=days.slice(-8,-1).map(d=>list[d]);if(baseline.length<3)continue;
  const average=baseline.reduce((a,b)=>a+b,0)/baseline.length;
  points[k]={period,tankers:list[period],previousMean:Math.round(average*100)/100,baselineDays:baseline.length};
 }
 if(Object.keys(points).length!==3)throw Error('INCOMPLETE_CHOKEPOINTS');
 return {period:Object.values(points).map(x=>x.period).sort()[0],points,unit:'ESTIMATED_DAILY_TANKER_TRANSITS_NOT_REALTIME_AIS'};
}
export function parseOfficialLinks418(html,source){
 const host=new URL(source.url).hostname,seen=new Map();
 for(const m of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
  let u;try{u=new URL(m[1],source.url);}catch{continue;}
  if(u.protocol!=='https:'||u.hostname!==host||u.username||u.password||u.port)continue;
  const ok=source.id==='WHITE_HOUSE'?/^\/(?:briefings-statements|presidential-actions|releases|fact-sheets|remarks)\/\d{4}\/\d{2}\/[a-z0-9-]+\/?$/i.test(u.pathname):/^\/pr-detail\/\d+-[a-z0-9-]+\.html$/i.test(u.pathname);
  if(!ok)continue;u.search='';u.hash='';
  const url=u.href,title=clean(m[2]).slice(0,200);
  if(!seen.has(url)||(!seen.get(url).title&&title))seen.set(url,{url,title});
 }
 if(!seen.size)throw Error('NO_OFFICIAL_LINKS');
 return {links:[...seen.values()].slice(0,20)};
}
const digest=s=>createHash('sha256').update(s).digest('hex').slice(0,24);
const freshState=()=>({policy:EXTERNAL418,sources:{},events:[],overflow:0,...flags});
const stateOf=prior=>prior?.policy===EXTERNAL418&&prior.notTrade===true&&prior.sources&&Array.isArray(prior.events)?structuredClone(prior):freshState();
function event(source,key,at){return {id:digest(source+':'+key),source,observedAt:at,anchor:Math.ceil(at/M)*M,scope:'RETRIEVAL_OBSERVATION_NOT_EVENT_TIME',base:{},outcomes:{}};}
export function mergeExternal418(prior,source,data,now){
 const s=stateOf(prior),old=s.sources[source.id],oldData=old?.data;
 let next=data,newEvents=[];
 if(data.links){
  const known=new Set(oldData?.seen??[]),newLinks=data.links.filter(x=>!known.has(x.url));
  // Initial population or a long outage is seed only, never a fake fresh headline.
  if(oldData&&Number.isSafeInteger(old.successAt)&&now-old.successAt<=Math.max(3*source.interval,2*H))
   newEvents=newLinks.slice(0,3).map(x=>event(source.id,x.url,now));
  next={...data,seen:[...new Set([...data.links.map(x=>x.url),...known])].slice(0,100)};
 }else{
  if(oldData?.period&&data.period<oldData.period)throw Error('PERIOD_REGRESSION');
  if(oldData?.period&&data.period>oldData.period)newEvents=[event(source.id,data.period,now)];
 }
 s.sources[source.id]={status:'FETCHED',checkedAt:now,successAt:now,data:next};
 const ids=new Set(s.events.map(x=>x.id));for(const e of newEvents){if(ids.has(e.id))continue;ids.add(e.id);s.events.push(e);}
 // Retain a bounded recent sample. Do not evict in-progress observations.
 while(s.events.length>MAX_EVENTS){let i=s.events.findIndex(e=>now>=e.anchor+245*M);if(i<0){s.events.pop();s.overflow++;break;}s.events.splice(i,1);}
 return s;
}
async function boundedBody(r){if(!r.ok)throw Error('HTTP_'+r.status);if(Number(r.headers?.get?.('content-length')||0)>MAX_BYTES)throw Error('SIZE_LIMIT');
 const reader=r.body?.getReader();if(!reader)throw Error('NO_BODY');let n=0,parts=[];try{while(true){const x=await reader.read();if(x.done)break;n+=x.value.length;if(n>MAX_BYTES){await reader.cancel();throw Error('SIZE_LIMIT');}parts.push(Buffer.from(x.value));}}finally{reader.releaseLock();}return Buffer.concat(parts).toString('utf8');}
export async function collectExternal418(prior,slot,clock,fetchImpl){
 const state=stateOf(prior),now=clock();
 if(!Number.isSafeInteger(slot)||slot%(5*M)!==0||state.lastPollSlot===slot)return state;
 // One additional public GET per existing 5-minute cycle, throttled by
 // successful source cadence and a one-hour failure cooldown.
 const due=SOURCES418.filter(x=>{const p=state.sources[x.id];return !p||now-p.checkedAt>=(p.status==='FETCHED'?x.interval:H);}).sort((a,b)=>(state.sources[a.id]?.checkedAt??0)-(state.sources[b.id]?.checkedAt??0));
 if(!due.length)return state;const src=due[0],url=typeof src.url==='function'?src.url(now):src.url;
 state.lastPollSlot=slot;
 try{
  const r=await fetchImpl(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(3500),headers:{Accept:'text/html,text/csv,application/json,text/plain','User-Agent':'WEEX-RADAR public economic research via github.com/Alex-Rodermel-spec/weex-radar'}});
  const raw=await boundedBody(r),at=clock();let data;
  if(src.id.startsWith('EIA_'))data=parseWeekly418(raw,src.id,at);
  else if(src.id==='PORTWATCH_TANKERS')data=parseTankers418(raw,at);
  else if(src.id==='OIL_SPOT_FRED_EIA')data=parseOilPrice418(raw,at);
  else data=parseOfficialLinks418(raw,src);
  return {...mergeExternal418(state,src,data,at),lastPollSlot:slot};
 }catch(e){const old=state.sources[src.id]??{};const reason=String(e?.message??'').match(/^(HTTP_\d{3}|SIZE_LIMIT|NO_BODY|SCHEMA|AMBIGUOUS_ROW|INVALID_NUMERIC_ROW|STALE_PERIOD|STALE_OR_MISSING|CONFLICTING_DATA|INCOMPLETE_CHOKEPOINTS|NO_OFFICIAL_LINKS|PERIOD_REGRESSION)$/)?.[0]??'FETCH_FAILED';state.sources[src.id]={...old,checkedAt:clock(),status:'UNAVAILABLE',reason};return state;}
}
const validPrice=x=>Number.isFinite(x)&&x>0;
export function observeExternal418(prior,rows,slot){
 const s=stateOf(prior),active=s.events.filter(e=>slot>=e.anchor+M&&slot<=e.anchor+245*M);
 if(!active.length)return s;
 const maps=new Map(rows.filter(r=>MEMORY_SYMBOLS.includes(r.symbol)).map(r=>[r.symbol,new Map((r.closedBars??[]).filter(b=>Number.isSafeInteger(b.t)&&b.t+M<=slot).map(b=>[b.t,b]))]));
 for(const e of active)for(const symbol of MEMORY_SYMBOLS){
  const bars=maps.get(symbol);
  if(!Object.hasOwn(e.base,symbol)&&bars){const b=bars.get(e.anchor);if(b&&validPrice(b.o))e.base[symbol]=b.o;}
  for(const h of HORIZONS418){
   if(slot<e.anchor+h*M||slot>e.anchor+(h+5)*M)continue;
   const out=e.outcomes[h]??={};if(Object.hasOwn(out,symbol))continue;
   const target=bars?.get(e.anchor+(h-1)*M),base=e.base[symbol];
   if(validPrice(base)&&validPrice(target?.c))out[symbol]=Math.round(10000*(target.c/base-1)*100)/100;
  }
 }
 return s;
}
export function externalView418(s,now){
 const v=stateOf(s),sources=SOURCES418.map(meta=>{const p=v.sources[meta.id],age=p?.data?.period?now-unixDate(p.data.period):now-(p?.successAt??0);const fresh=p?.status==='FETCHED'&&age>=0&&age<=meta.maxAge&&now-p.successAt<=Math.max(2*meta.interval,2*H);
  return {id:meta.id,state:p?fresh?'FETCHED':p.status==='UNAVAILABLE'?'UNAVAILABLE':'STALE':'AWAITING_FIRST_POLL',lastCheckAt:p?.checkedAt??null,lastSuccessAt:p?.successAt??null,reason:p?.reason??null,data:p?.data? p.data.links?{links:p.data.links.slice(0,4)}:p.data:null};});
 const reactions=[];
 for(const h of HORIZONS418){const cohort=v.events.filter(e=>now>=e.anchor+(h+5)*M),values=[];
  for(const e of cohort)for(const [symbol,bps] of Object.entries(e.outcomes[h]??{}))if(MEMORY_SYMBOLS.includes(symbol)&&Number.isFinite(bps))values.push(bps);
  reactions.push({horizonMinutes:h,events:cohort.length,expected:cohort.length*MEMORY_SYMBOLS.length,measured:values.length,missing:cohort.length*MEMORY_SYMBOLS.length-values.length,meanAbsBps:values.length?Math.round(values.reduce((a,b)=>a+Math.abs(b),0)/values.length*100)/100:null});}
 const bySource={};
 for(const source of SOURCES418.map(x=>x.id)){const events=v.events.filter(e=>e.source===source);if(!events.length)continue;bySource[source]=HORIZONS418.map(h=>{const matured=events.filter(e=>now>=e.anchor+(h+5)*M),values=matured.flatMap(e=>Object.values(e.outcomes[h]??{}).filter(Number.isFinite));return {horizonMinutes:h,events:matured.length,measured:values.length,expected:matured.length*MEMORY_SYMBOLS.length,meanSignedBps:values.length?Math.round(values.reduce((a,b)=>a+b,0)/values.length*100)/100:null};});}
 return {policy:EXTERNAL418,...flags,state:s?.state==='STORAGE_PAUSED'?'STORAGE_PAUSED':s?'RESEARCH':'AWAITING_FIRST_POLL',sources,events:v.events.length,reacted:reactions,bySource,overflow:v.overflow,latest:v.events.slice(-3).map(e=>({source:e.source,observedAt:e.observedAt,anchor:e.anchor,scope:e.scope})),horizons:HORIZONS418,scope:'BOUNDED_POST_OBSERVATION_RAW_PRICE_REACTION_NOT_CAUSAL_OR_NET_PNL',individualAIS:false,optuna:'NOT_ELIGIBLE_WITHOUT_MATCHED_CHRONOLOGICAL_NET_HOLDOUT',maximumRequestsPerCycle:1};
}
// No headlines or URLs enter the model. Raw moves are not profits, predictions,
// or a causal event study. No new ASTRA call or candidate IDs.
export function externalAstra418(s,now){if(!s)return null;const v=externalView418(s,now);if(!v.events)return null;return {scope:'EXTERNAL_POST_RETRIEVAL_RAW_OBSERVATION_NOT_NET_OR_CAUSAL',n:v.events,windows:v.reacted.map(x=>[x.horizonMinutes,x.events,x.measured,x.expected,x.meanAbsBps]),bySource:Object.fromEntries(Object.entries(v.bySource).map(([k,rs])=>[k,rs.map(x=>[x.horizonMinutes,x.events,x.measured,x.expected,x.meanSignedBps])]))};}

// Optional external research cannot force eviction of older portfolio or
// research checkpoints. On a size limit only, retry with an explicit marker.
export function encodeExternalSafe418(batch,encode){
 try{return encode(batch);}catch(e){
  if(!batch.newsMemory?.external418||!/CHECKPOINT_(RAW|WIRE)_LIMIT/.test(String(e?.message)))throw e;
  const marker={policy:EXTERNAL418,state:'STORAGE_PAUSED',...flags};
  return encode({...batch,newsMemory:{...batch.newsMemory,external418:marker}});
 }
}
