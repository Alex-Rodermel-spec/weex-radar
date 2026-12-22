// #372 report-only accounting over the original #347 USD ledger.
// No trading settings, external quotes, resets, or live orders.
import {createHash} from 'node:crypto';
import {HISTORICAL_MEMORY_SYMBOLS as MEMORY_SYMBOLS,MEMORY_GROUPS,historicalMemoryGroup as memoryGroup} from '../memory-universe.mjs';
export const FINANCE372='weex-financial-reporting-372-v1';
const PILOT='weex-unified-paper-347-v1',ZONE='Europe/Berlin',DAY=86400000,M=60000,MAX_DAYS=366;
const int=Number.isSafeInteger,finite=Number.isFinite,positive=x=>finite(x)&&x>0;
const commitOK=x=>typeof x==='string'&&/^[a-f0-9]{40}$/i.test(x);
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const flags={notTrade:true,ordersSent:0,changesPortfolio:false,fundingVerified:false,actualCostsVerified:false};
const formatter=new Intl.DateTimeFormat('en-CA',{timeZone:ZONE,year:'numeric',month:'2-digit',day:'2-digit'});
function ymd(t){const p=Object.fromEntries(formatter.formatToParts(t).filter(x=>x.type!=='literal').map(x=>[x.type,Number(x.value)]));return [p.year,p.month,p.day];}
const serial=t=>{const [y,m,d]=ymd(t);return Date.UTC(y,m-1,d);};
const dateKey=t=>new Date(serial(t)).toISOString().slice(0,10);
// Berlin midnight is unambiguous (DST shifts occur after midnight).
const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:ZONE,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function midnight(s){let t=s;for(let i=0;i<3;i++){const p=Object.fromEntries(fmt.formatToParts(t).filter(x=>x.type!=='literal').map(x=>[x.type,Number(x.value)]));const local=Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute);if(local===s)return t;t+=s-local;}throw Error('BERLIN_MIDNIGHT');}
export function calendar372(t){
 if(!int(t))throw Error('INVALID_TIMESTAMP');
 const day=serial(t),d=new Date(day),y=d.getUTCFullYear(),m=d.getUTCMonth(),week=day-((d.getUTCDay()+6)%7)*DAY;
 return {DAY:[midnight(day),midnight(day+DAY)],WEEK:[midnight(week),midnight(week+7*DAY)],MONTH:[midnight(Date.UTC(y,m,1)),midnight(Date.UTC(y,m+1,1))],YEAR:[midnight(Date.UTC(y,0,1)),midnight(Date.UTC(y+1,0,1))]};
}
export function ledger372(p){return normalize372(p,false);}
export function account422(epoch){
 if(epoch?.policy!=='weex-paper-epoch-420-v1'||epoch.state!=='MODEL_RUNNING'||epoch.notTrade!==true||epoch.ordersSent!==0||epoch.margin!==50||epoch.currency!=='EUR'||epoch.active?.slot!==epoch.slot)return null;
 const p={...epoch.active,pilot:epoch.policy,notTrade:true,ordersSent:0,currency:'EUR'};
 return normalize372(p,true)?p:null;
}
function normalize372(p,eur){
 if(p?.pilot!==(eur?'weex-paper-epoch-420-v1':PILOT)||p.initial!==(eur?1000:250)||p.notTrade!==true||p.ordersSent!==0||!['MODEL_RUNNING','FINISHED'].includes(p.state)||!positive(p.balance)||!int(p.startAt)||!int(p.slot)||p.slot<p.startAt||!Array.isArray(p.history)||p.history.length>1001)return null;
 const h=p.history;
 if(new Set(h.map(x=>x.id)).size!==h.length||h.some(x=>typeof x.id!=='string'||!x.id||!MEMORY_SYMBOLS.includes(x.symbol)||!['LONG','SHORT'].includes(x.direction)||!int(x.entryAt)||!int(x.exitAt)||x.entryAt<p.startAt||x.exitAt<x.entryAt||x.exitAt>p.slot||!finite(x.netBeforeFunding)||!positive(x.notional)||!finite(x.costBps)||x.costBps<0))return null;
 const records=h.map(x=>({id:x.id,symbol:x.symbol,direction:x.direction,entryAt:x.entryAt,exitAt:x.exitAt,net:x.netBeforeFunding,notional:x.notional,cost:x.notional*x.costBps/10000,stress:finite(x.stressBeforeFunding)?x.stressBeforeFunding:null,arm:x.arm??null,leverage:x.leverage??null}));
 const sum=records.reduce((a,x)=>a+x.net,0);if(Math.abs(p.initial+sum-p.balance)>1e-6)return null;
 return {start:p.startAt,asOf:p.slot,initial:p.initial,balance:p.balance,records,sorted:records.slice().sort((a,b)=>a.exitAt-b.exitAt||a.id.localeCompare(b.id)),sourceSha256:digest(records),missingCycles:int(p.missingCycles)&&p.missingCycles>=0?p.missingCycles:null};
}
function totals(h){
 let net=0,cost=0,wins=0,losses=0,gains=0,lossUSD=0,stress=0,stressKnown=true;
 for(const x of h){net+=x.net;cost+=x.cost;if(x.net>0){wins++;gains+=x.net;}if(x.net<0){losses++;lossUSD-=x.net;}if(x.stress===null)stressKnown=false;else stress+=x.stress;}
 return {trades:h.length,wins,losses,flat:h.length-wins-losses,net,cost,gross:net+cost,stress:stressKnown?stress:null,winRate:h.length?100*wins/h.length:null,profitFactor:lossUSD>0?gains/lossUSD:null,noLosingTrades:gains>0&&lossUSD===0,gains,lossUSD};
}
function details(h){
 return {groups:Object.fromEntries(Object.keys(MEMORY_GROUPS).map(g=>[g,totals(h.filter(x=>memoryGroup(x.symbol)===g))])),directions:Object.fromEntries(['LONG','SHORT'].map(d=>[d,totals(h.filter(x=>x.direction===d))])),symbols:Object.fromEntries(MEMORY_SYMBOLS.map(s=>[s,totals(h.filter(x=>x.symbol===s))]))};
}
export function period372(l,key,from,to,{withDetails=false}={}){
 if(!l||!int(from)||!int(to)||from>=to||to<=l.start||from>l.asOf)return null;
 const start=Math.max(from,l.start),end=Math.min(to,l.asOf),current=to>l.asOf;
 const h=l.sorted.filter(x=>x.exitAt>=start&&x.exitAt<to&&x.exitAt<=l.asOf);
 const open=l.initial+l.sorted.filter(x=>x.exitAt<start).reduce((a,x)=>a+x.net,0),m=totals(h);
 let balance=open,peak=open,dd=0,ddPct=0;const curve=[[start,open]];
 // Aggregate simultaneous exits to avoid inventing an intra-minute ordering.
 for(let i=0;i<h.length;){const t=h[i].exitAt;let delta=0;while(i<h.length&&h[i].exitAt===t)delta+=h[i++].net;balance+=delta;peak=Math.max(peak,balance);dd=Math.max(dd,peak-balance);if(peak>0)ddPct=Math.max(ddPct,100*(peak-balance)/peak);curve.push([t,balance]);}
 if(curve.at(-1)[0]!==end)curve.push([end,balance]);
 return {key,from,to,start,end,current,partialStart:from<l.start,open,close:balance,...m,returnPct:open>0?100*m.net/open:null,drawdown:dd,drawdownPct:ddPct,...(withDetails?{curve,...details(h)}:{})};
}
function periods(l,withDetails=false){
 const bounds=calendar372(l.asOf),current={},previous={};
 for(const [k,[a,b]] of Object.entries(bounds)){current[k]=period372(l,k,a,b,{withDetails});const [pa,pb]=calendar372(a-1)[k];previous[k]=period372(l,k,pa,pb,{withDetails});}
 current.ALL=period372(l,'ALL',l.start,l.asOf+1,{withDetails});return {current,previous};
}
function daily(l){
 const current=serial(l.asOf),first=serial(l.start),begin=Math.max(first,current-(MAX_DAYS-1)*DAY),out=[];
 for(let d=begin;d<=current;d+=DAY){const a=midnight(d),b=midnight(d+DAY),r=period372(l,'DAY',a,b);if(r)out.push({...r,date:dateKey(a)});}
 return out;
}
function validRuns(runs,n){if(!Array.isArray(runs)||runs.length>1001)return false;let i=0;for(const r of runs){if(r.from!==i||!int(r.to)||r.to<=i||r.to>n||!(r.commit===null||commitOK(r.commit)))return false;i=r.to;}return i===n;}
function versionRuns(l,prior,commit){
 const n=l.records.length,old=prior?.count,ok=prior?.policy===FINANCE372&&prior.state==='SAVED'&&prior.start===l.start&&int(old)&&old>=0&&old<=n&&validRuns(prior.runs,old)&&prior.sourceSha256===digest(l.records.slice(0,old));
 const runs=ok?prior.runs.map(r=>({...r})):[],from=ok?old:0;
 // An observed closure is attributable only to this adjacent saved checkpoint.
 // Earlier history and gaps are UNKNOWN. This is observation, not causal release PnL.
 const tag=ok&&prior.slot===l.asOf-M&&commitOK(commit)?commit:null;
 if(n>from){const last=runs.at(-1);if(last&&last.commit===tag)last.to=n;else runs.push({from,to:n,commit:tag});}
 return runs;
}
function versions(l,runs){
 const groups=new Map();for(const r of runs){const k=r.commit??'UNKNOWN';const a=groups.get(k)??[];a.push(...l.records.slice(r.from,r.to));groups.set(k,a);}
 return [...groups].map(([commit,h])=>({commit:commit==='UNKNOWN'?null:commit,...totals(h)}));
}
export function stepFinance372(prior,p,slot,commit){
 const l=ledger372(p);
 if(!l||l.asOf!==slot)return {policy:FINANCE372,state:'SOURCE_UNAVAILABLE',slot,...flags};
 const runs=versionRuns(l,prior,commit),reports=periods(l),days=daily(l).map(d=>({date:d.date,from:d.from,to:d.to,start:d.start,end:d.end,current:d.current,partialStart:d.partialStart,open:d.open,close:d.close,net:d.net,cost:d.cost,trades:d.trades,wins:d.wins,losses:d.losses,returnPct:d.returnPct,drawdownPct:d.drawdownPct}));
 const allowed=new Set(days.filter(d=>!d.current).map(d=>d.date)),archiveIndex=prior?.start===l.start&&prior.archiveIndex&&typeof prior.archiveIndex==='object'?Object.fromEntries(Object.entries(prior.archiveIndex).filter(([k,v])=>allowed.has(k)&&v&&/^[a-f0-9]{64}$/.test(v.sha256??'')&&/^[a-f0-9]{64}$/.test(v.signature??''))):{};
 return {policy:FINANCE372,state:'SAVED',slot,start:l.start,count:l.records.length,sourceSha256:l.sourceSha256,runs,...reports,days,archiveIndex,archiveAttempt:prior?.start===l.start?prior.archiveAttempt??null:null,...flags};
}
export function finance422(epoch,now){
 const p=account422(epoch);
 return view372(p,null,now,true);
}
export function financialView372(p,s,now){return view372(p,s,now,false);}
function view372(p,s,now,eur){
 const l=normalize372(p,eur);if(!l)return {policy:FINANCE372,state:'SOURCE_UNAVAILABLE',...flags};
 const persisted=s?.policy===FINANCE372&&s.state==='SAVED'&&s.slot===l.asOf&&s.sourceSha256===l.sourceSha256&&validRuns(s.runs,l.records.length);
 const fresh=int(now)&&now>=l.asOf&&now-l.asOf<3*M;
 const reports=periods(l,true),days=daily(l),runs=persisted?s.runs:versionRuns(l,s,null);
 const archived=persisted?Object.keys(s.archiveIndex??{}).length:null;
 return {policy:FINANCE372,state:fresh?'OBSERVED':'STALE',slot:l.asOf,start:l.start,count:l.records.length,sourceSha256:l.sourceSha256,persisted,timezone:ZONE,currency:eur?'EUR':'USD',source:eur?'paper420':'unifiedPilot',initial:l.initial,balance:l.balance,missingCycles:l.missingCycles,...reports,days,versions:versions(l,runs),archive:{verifiedDays:archived,eligibleDays:days.filter(d=>!d.current).length,lastAttempt:persisted?s.archiveAttempt??null:null,independentBackup:false},...flags,notes:'Closed balance only, modeled round-trip costs, funding unverified. Calendar Europe/Berlin; incomplete first periods explicitly labeled. Version = observed closure checkpoint, not entry version or causal effectiveness. Closed-balance drawdown excludes intratrade equity drawdown.'};
}
function archiveDoc(l,d){
 const out={DAY:period372(l,'DAY',d.from,d.to,{withDetails:true})},bounds=calendar372(d.to-1);
 for(const k of ['WEEK','MONTH','YEAR'])if(bounds[k][1]===d.to)out[k]=period372(l,k,...bounds[k],{withDetails:true});
 return {policy:FINANCE372,timezone:ZONE,currency:'USD',pilot:PILOT,pilotStart:l.start,date:d.date,periods:out,...flags};
}
export async function archiveFinance372(s,p,{read,write}){
 if(s?.policy!==FINANCE372||s.state!=='SAVED')return s;
 const l=ledger372(p);if(!l||s.slot!==l.asOf||s.sourceSha256!==l.sourceSha256)return s;
 // Once per scheduled five-minute opportunity; at most one immutable archive.
 // Stable hash means late-arriving closed rows create a revision, never overwrite.
 let doc=null,sha=null,signature=null;
 for(const d of s.days){
  if(d.current)continue;
  const bounds=calendar372(d.to-1),from=Math.min(d.from,...['WEEK','MONTH','YEAR'].filter(k=>bounds[k][1]===d.to).map(k=>bounds[k][0]));
  const sig=digest({from,to:d.to,opening:l.initial+l.sorted.filter(x=>x.exitAt<Math.max(from,l.start)).reduce((n,x)=>n+x.net,0),records:l.sorted.filter(x=>x.exitAt>=Math.max(from,l.start)&&x.exitAt<d.to)});
  if(s.archiveIndex[d.date]?.signature===sig)continue;
  doc=archiveDoc(l,d);sha=digest(doc);signature=sig;break;
 }
 if(!doc)return s;
 if(s.archiveAttempt?.state!=='READBACK_VERIFIED'&&s.archiveAttempt?.date===doc.date&&s.archiveAttempt?.sha256===sha&&s.slot-s.archiveAttempt.at<60*M)return s;
 const attempt={date:doc.date,at:s.slot,sha256:sha,state:'STORAGE_UNAVAILABLE'};
 const path='market-memory/financial-372/'+l.start+'/'+doc.date+'/'+sha+'.json',raw=JSON.stringify(doc),opts={access:'private',allowOverwrite:false,addRandomSuffix:false,contentType:'application/json'};
 if(Buffer.byteLength(raw)>300000)return {...s,archiveAttempt:{...attempt,state:'SIZE_LIMIT'}};
 try{
  try{await write(path,raw,opts);}catch(e){if(!/already exists|conflict|409/i.test(String(e?.message??'')))throw e;}
  const b=await read(path,{access:'private'}),copy=b?.stream?await new Response(b.stream).text():null;
  if(copy!==raw)return {...s,archiveAttempt:{...attempt,state:'READBACK_MISMATCH'}};
  return {...s,archiveIndex:{...s.archiveIndex,[doc.date]:{sha256:sha,signature}},archiveAttempt:{...attempt,state:'READBACK_VERIFIED'}};
 }catch{return {...s,archiveAttempt:attempt};}
}
// Safe diagnostic for ASTRA: frozen portfolio observations strictly before
// the #370 study seed. Never include new TRAIN/HOLDOUT/FORWARD outcomes.
export function preStudyFinance372(batch){
 const l=ledger372(batch?.unifiedPilot),cutoff=batch?.entryExit370?.since;
 if(!l||!int(cutoff)||cutoff<=l.start||cutoff>l.asOf)return null;
 const h=l.sorted.filter(x=>x.exitAt<cutoff),m=totals(h);
 const round=x=>finite(x)?Math.round(x*1e6)/1e6:null;
 return {purpose:'RETROSPECTIVE_BEFORE_370_NOT_HOLDOUT',cutoff,n:m.trades,wins:m.wins,netUSD:round(m.net),grossUSD:round(m.gross),costUSD:round(m.cost),pf:round(m.profitFactor),fundingVerified:false,changesPortfolio:false};
}

