// Separate news transport. Never calls scanner or trade code.
import {createHash} from 'node:crypto';
const PREFIX='NEWS_RADAR_NTFY_V1 ';
const OWNER='Alex-Rodermel-spec';
const AGE=90*60_000;
const TOPIC=/^[A-Za-z0-9_-]{16,64}$/;
const assets=new Set(['BTC','ETH','XRP','SOL','DOGE','BNB','TRX','HYPE','ZEC','ALGO','ADA','LINK','SUI','AVAX','SHIB','PEPE','GOLD','TSLA','CRYPTO','ALL']);
const idFor=s=>createHash('sha256').update('news-v1|'+s).digest('hex').slice(0,32);
export function selectNews(comments,now=Date.now()){
 const result=new Map();
 for(const c of comments){
  if(c?.user?.login!==OWNER||c.author_association!=='OWNER'||typeof c.body!=='string'||c.body.length>16000)continue;
  const posted=Date.parse(c.created_at);
  if(!Number.isFinite(posted)||posted>now||now-posted>AGE)continue;
  for(const line of c.body.split(/\r?\n/)){
   if(!line.startsWith(PREFIX)||line.length>2000)continue;
   try{
    const x=JSON.parse(line.slice(PREFIX.length)),p=Date.parse(x.publishedAt);
    const u=new URL(x.sourceUrl);
    if(x.primaryTimeVerified!==true||x.material!==true||!/^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(x.publishedAt)||!Number.isFinite(p)||p>posted||now-p>AGE||u.protocol!=='https:'||u.username||u.password||u.href.length>500||!u.hostname.includes('.')||/^(news\.google\.com|localhost)$/i.test(u.hostname)||typeof x.summaryRu!=='string'||x.summaryRu.length<15||x.summaryRu.length>500||/[\r\n]/.test(x.summaryRu)||!Array.isArray(x.assets)||!x.assets.length||x.assets.length>6||!x.assets.every(a=>assets.has(a))||typeof x.eventId!=='string'||!/^[A-Za-z0-9_-]{8,70}$/.test(x.eventId))continue;
    u.hash='';u.search='';const sequenceId=idFor(x.eventId),sourceKey=u.href+'|'+x.publishedAt;
    if(!result.has(sourceKey)&&![...result.values()].some(e=>e.sequenceId===sequenceId))result.set(sourceKey,{sequenceId,url:x.sourceUrl,summary:x.summaryRu,assets:x.assets,publishedAt:p});
   }catch{}
  }
 }
 return [...result.values()].slice(0,3);
}
export async function dispatchNews({topic=process.env.NEWS_NTFY_TOPIC||process.env.NTFY_TOPIC,fetchImpl=fetch,now=Date.now(),officialCandidates=[]}={}){
 if(!TOPIC.test(topic||''))return {status:'TOPIC_NOT_CONFIGURED',sent:0};
 const response=await fetchImpl('https://api.github.com/repos/Alex-Rodermel-spec/weex-radar/issues/62/comments?per_page=100&page=1',{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(6000),headers:{Accept:'application/vnd.github+json','User-Agent':'WEEX-News-Radar'}});
 if(!response.ok)throw Error('COMMENT_READ_FAILED');
 const raw=await response.text();if(raw.length>400000)throw Error('COMMENT_LIMIT');
 const comments=JSON.parse(raw);if(!Array.isArray(comments)||comments.length>=100)throw Error('COMMENT_LIMIT');
 const candidates=selectNews(comments,now);
 // Official-feed publication is NOT a verified original event timestamp.
 // These separate, labeled notices never enter the legacy verified-event set.
 const official=Array.isArray(officialCandidates)?officialCandidates.slice(0,3):[];
 const selected=[...new Map([...candidates,...official].map(x=>[x.sequenceId,x])).values()].slice(0,3);
 if(!selected.length)return {status:'NO_VERIFIED_NEWS',sent:0};
 const history=await fetchImpl('https://ntfy.sh/'+encodeURIComponent(topic)+'/json?poll=1&since=2h',{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)});
 if(!history.ok)throw Error('HISTORY_UNAVAILABLE');
 const h=await history.text();if(h.length>500000)throw Error('HISTORY_LIMIT');
 const seen=new Set();
 for(const line of h.split(/\r?\n/)){if(!line.trim())continue;const row=JSON.parse(line);if(row.event==='message'&&row.topic===topic&&typeof row.sequence_id==='string')seen.add(row.sequence_id);}
 let sent=0,duplicates=0;
 for(const x of selected){
  if(seen.has(x.sequenceId)){duplicates++;continue}
  const stamp=new Date(x.publishedAt).toLocaleString('ru-RU',{timeZone:'Europe/Berlin'});
  const r=await fetchImpl('https://ntfy.sh/',{method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),headers:{'Content-Type':'application/json'},body:JSON.stringify({topic,title:x.officialPublication?'NEWS RADAR · ОФИЦИАЛЬНАЯ ПУБЛИКАЦИЯ':'NEWS RADAR · VIP',message:x.summary+'\nАктивы: '+x.assets.join(', ')+'\nПубликация: '+stamp+' (Берлин)\nНе торговый сигнал.',priority:3,click:x.url,sequence_id:x.sequenceId})});
  if(!r.ok)throw Error('NEWS_SEND_FAILED');
  sent++;seen.add(x.sequenceId);
 }
 return {status:'OK',sent,duplicates};
}
