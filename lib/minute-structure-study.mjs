// Shadow-only: evaluate fixed causal timing hypotheses on closed minutes.
import {sharedClosedPressure} from './pressure-research.mjs';
const M=60000,WINDOW=15,COST=26;
const names=['RECOVERY','ZIGZAG','TRIANGLE','RANGE_RELEASE','FLOW_RECOVERY','OPPOSED_FLOW_RECOVERY'];
const pos=x=>Number.isFinite(x)&&x>0;
const rnd=x=>Math.round(x*100)/100;
function pivots(a,key,low){
 const out=[];
 for(let i=1;i<a.length-1;i++){
  const v=a[i][key];
  if(low?v<a[i-1][key]&&v<a[i+1][key]:v>a[i-1][key]&&v>a[i+1][key])out.push({i,v});
 }
 return out;
}
const line=(a,b,i)=>a.v+(b.v-a.v)*(i-a.i)/(b.i-a.i);
function triangle(a){
 const prior=a.slice(0,-1),h=pivots(prior,'hi',false).slice(-2),l=pivots(prior,'lo',true).slice(-2);
 if(h.length!==2||l.length!==2||h[1].v>=h[0].v||l[1].v<=l[0].v)return false;
 const start=Math.max(h[0].i,l[0].i),i=a.length-1,upper=line(h[0],h[1],i),lower=line(l[0],l[1],i);
 const width0=line(h[0],h[1],start)-line(l[0],l[1],start),width=upper-lower;
 if(width0<=0||width<=0||width>width0*.65)return false;
 if(prior.slice(start).some((b,j)=>b.c>line(h[0],h[1],start+j)+2||b.c<line(l[0],l[1],start+j)-2))return false;
 return prior.at(-1).c<=line(h[0],h[1],i-1)+2&&a.at(-1).c>=upper+3;
}
function rangeRelease(a){
 if(a.length<11)return false;
 const recent=a.slice(-6,-1),older=a.slice(-11,-6);
 const bounds=rs=>[Math.min(...rs.map(b=>b.lo)),Math.max(...rs.map(b=>b.hi))];
 const [l,h]=bounds(recent),[ol,oh]=bounds(older);
 // Candle compression is not proof of accumulation or resting orders.
 return oh-ol>0&&h-l>0&&h-l<=.6*(oh-ol)&&a.at(-1).c>=h+3&&a.at(-1).c-a.at(-2).c>=3;
}
export function minuteStructureStudy({receipt:r,bars,now}={}){
 const base={version:'minute-structure-v1',state:'UNKNOWN',ordersSent:0,readyForPromotion:false,bookDepth:'UNKNOWN',accumulationVerified:false};
 if(!r||!['LONG','SHORT'].includes(r.direction)||!pos(r.reference)||!Number.isSafeInteger(r.sentAt)||
  !Number.isSafeInteger(now)||r.sentAt>now||!Array.isArray(bars))return base;
 const first=Math.ceil((r.sentAt+1)/M)*M,side=r.direction==='LONG'?1:-1,map=new Map(),bad=new Set();
 for(const b of bars){
  if(!Number.isSafeInteger(b?.time)||b.time%M||b.time<first||b.closeTime!==b.time+M||b.closeTime>now-1000)continue;
  if(map.has(b.time))bad.add(b.time);else map.set(b.time,b);
 }
 const n=Math.max(0,Math.min(WINDOW+16,Math.floor((now-1000-first)/M))),a=[];
 for(let i=0;i<n;i++){
  const t=first+i*M,b=map.get(t);
  if(!b||bad.has(t)||![b.open,b.high,b.low,b.close].every(pos)||b.high<Math.max(b.open,b.low,b.close)||b.low>Math.min(b.open,b.high,b.close))break;
  const f=p=>side*(p/r.reference-1)*10000;
  a.push({c:f(b.close),lo:f(side===1?b.low:b.high),hi:f(side===1?b.high:b.low),open:b.open,close:b.close});
 }
 const models=Object.fromEntries(names.map(k=>[k,{state:'WATCH'}]));
 let trough=0,prev=0;
 for(let i=0;i<Math.min(WINDOW,a.length);i++){
  const p=a[i].c,visible=a.slice(0,i+1),minute=i+1;
  for(const name of names){
   if(models[name].state!=='WATCH')continue;
   if(p<=-25||p>=35){models[name]={state:'EXPIRED',minute,reason:p<=-25?'ADVERSE_EXTENSION':'LATE_EXTENSION'};continue;}
   const recover=trough<=-10&&p-trough>=5&&p-prev>=3&&p<=10;
   const swing=pivots(visible,'lo',true).at(-1);
   const zz=Boolean(swing&&swing.v<=-10&&p-swing.v>=5&&p-prev>=3&&p<=10&&visible.slice(swing.i+1).every(b=>b.lo>=swing.v));
   const flowModel=name==='FLOW_RECOVERY'||name==='OPPOSED_FLOW_RECOVERY';
   const pressure=flowModel&&recover?sharedClosedPressure(bars,first+minute*M):null;
   if(flowModel&&recover&&!pressure){models[name]={state:'MISSING',minute,reason:'TAKER_FLOW_UNAVAILABLE'};continue;}
   // Separate fixed hypotheses. Opposite aggressive flow with recovery is
   // consistent with absorption, but does not establish a passive participant.
   const qualified=name==='RECOVERY'?recover:name==='ZIGZAG'?zz:name==='TRIANGLE'?triangle(visible):
    name==='RANGE_RELEASE'?rangeRelease(visible):
    recover&&pressure?.sign===(name==='FLOW_RECOVERY'?side:-side);
   if(qualified)models[name]={state:'CANDIDATE',minute,at:first+minute*M,observedClose:a[i].close,
    ...(flowModel?{pressure:{at:pressure.at,buy1:pressure.buy1,buy3:pressure.buy3,buy5:pressure.buy5,
     deltaPp:pressure.deltaPp,priceMove5Bps:pressure.priceMove5Bps,state:pressure.state}}:{})};
   else if(minute===WINDOW)models[name]={state:'EXPIRED',minute,reason:'NO_TRIGGER'};
  }
  trough=Math.min(trough,p);prev=p;
 }
 for(const v of Object.values(models)){
  if(v.state==='WATCH'&&a.length<n)v.state='MISSING';
  if(v.state!=='CANDIDATE')continue;
  const entry=a[v.minute+1],exit=a[v.minute+15];
  const baselineEntry=a[1],baselineExit=a[15];
  v.outcome=entry&&exit?{state:'OBSERVED',netBps:rnd(side*(exit.close/entry.open-1)*10000-COST),
   entryProxy:entry.open,exitProxy:exit.close,completedAt:first+(v.minute+16)*M,
   immediateNetBps:baselineEntry&&baselineExit?rnd(side*(baselineExit.close/baselineEntry.open-1)*10000-COST):null}:
   {state:n>=v.minute+16?'MISSING':'PENDING'};
 }
 return {...base,state:'OBSERVATION_ONLY',models,costProxyBps:COST,delayMinutes:1,holdMinutes:15};
}
export function summarizeMinuteStructure(observations,now=null){
 const events=[];
 const summary=Object.fromEntries(names.map(k=>[k,{watch:0,candidate:0,expired:0,missing:0,unknown:0,observed:0,netSumBps:0}]));
 for(const x of observations.filter(x=>x.source==='FORECAST')){
  for(const name of names){
   const v=x.minuteStructure?.models?.[name],b=summary[name];
   const state=(v?.state??'UNKNOWN').toLowerCase();
   if(Object.hasOwn(b,state))b[state]++;
   if(v?.outcome?.state==='OBSERVED'){b.observed++;b.netSumBps+=v.outcome.netBps;}
   const r=x.receipt;
   if(Number.isSafeInteger(now)&&typeof r?.id==='string'&&/^[a-f0-9]{32}$/.test(r.id)&&v?.state==='CANDIDATE'){
    const base={receiptId:r.id,symbol:r.symbol,direction:r.direction,sentAt:r.sentAt,model:name,decisionAt:v.at,minute:v.minute,observedClose:v.observedClose};
    // A repeated snapshot has the same stable key. Never count it twice.
    if(now>=v.at&&now-v.at<=90000)events.push({...base,phase:'CANDIDATE',key:r.id+'|'+name+'|candidate',pressure:v.pressure??null});
    if(v.outcome?.state==='OBSERVED'&&now>=v.outcome.completedAt&&now-v.outcome.completedAt<=90000)
     events.push({...base,phase:'OUTCOME',key:r.id+'|'+name+'|outcome',...v.outcome});
   }
  }
 }
 for(const b of Object.values(summary)){b.meanNetBps=b.observed?rnd(b.netSumBps/b.observed):null;b.netSumBps=rnd(b.netSumBps);}
 return {version:'minute-structure-v1',shadowOnly:true,readyForPromotion:false,ordersSent:0,models:summary,events:events.slice(0,24),eventOverflow:Math.max(0,events.length-24),bookDepth:'UNKNOWN',accumulationVerified:false,
  flowSource:'WEEX_CLOSED_1M_EXECUTED_TAKER_VOLUME',extraMarketRequests:0,
  note:'Rolling receipt snapshots, not unique prospective trades. Confirmed pivots and actual aggregated executed taker volume, not continuous trade stream, depth or proof of accumulation. Missing flow stays unknown. No phone or gate change.'};
}
