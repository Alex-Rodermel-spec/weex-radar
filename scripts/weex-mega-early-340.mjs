// Research only: predeclared matched-anchor price-path benchmark, NOT production signal reconstruction.
// Node >=22, no network/credentials. Input: one exporter artifact directory or directory of shards.
// CLI: node scripts/weex-benchmark-339.mjs history out.json
import fs from 'node:fs/promises';
import path from 'node:path';
import {evaluateRealCost} from '../lib/real-cost-engine.mjs';
import {scenarioPivots,freezeScenario} from '../lib/video-scenario-study.mjs';
import {sessionContext} from '../lib/global-session-intelligence.mjs';
import {closedSwing,cluster,pullbackEvents} from '../lib/mega-structure-lab.mjs';
const M=60000,DAY=1440*M,SPLIT=Date.parse('2026-11-20T00:00:00Z'),SEEN=Date.parse('2026-12-13T00:00:00Z');
const avg=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
const finite=Number.isFinite;
// Fixed exploratory follow-up. Both previous periods are already seen; neither is independent validation.
const arms=[
 {id:'SETUP_MARKET_120',h:120,kind:'MARKET',exit:'TIME'},
 {id:'SETUP_TOUCH_120',h:120,kind:'MULTI',event:'touchAt',match:'NONE',exit:'TIME'},
 {id:'SETUP_RECLAIM_120',h:120,kind:'MULTI',event:'reclaimAt',match:'NONE',exit:'TIME'},
 {id:'SETUP_CHOCH_120',h:120,kind:'MULTI',event:'breakAt',match:'NONE',exit:'TIME'},
 {id:'SETUP_CHOCH_1M_120',h:120,kind:'MULTI',event:'oneAt',match:'NONE',exit:'TIME'},
 {id:'SETUP_RECLAIM_240',h:240,kind:'MULTI',event:'reclaimAt',match:'NONE',exit:'TIME'},
 ...[1.272,1.618].map(extension=>({id:'SETUP_RECLAIM_TARGET_'+extension,h:240,kind:'MULTI',event:'reclaimAt',match:'NONE',exit:'EXTENSION',extension}))
];
const mapBars=a=>new Map(a.map(b=>[b.t,b]));
function aggregate(rows,tf){
 const m=mapBars(rows),d=tf*M,out=[],offset=tf===10080?4*DAY:0;
 for(let t=Math.ceil((rows[0].t-offset)/d)*d+offset;t+d<=rows.at(-1).t+M;t+=d){
  let a=[];for(let i=0;i<tf;i++){let b=m.get(t+i*M);if(!b)break;a.push(b);}
  if(a.length===tf){const v=a.reduce((s,b)=>s+b.v,0);out.push({t,o:a[0].o,h:Math.max(...a.map(b=>b.h)),l:Math.min(...a.map(b=>b.l)),c:a.at(-1).c,v,b:0});}
 }return mapBars(out);
}
function tail(map,at,tf,n){
 const dt=tf*M,offset=tf===10080?4*DAY:0,e=Math.floor((at-offset)/dt)*dt+offset,a=[];
 for(let t=e-dt;t>=e-n*dt;t-=dt){const b=map.get(t);if(!b)break;a.unshift(b);}
 return a;
}
function atr(a){
 if(a.length<15)return null;
 return avg(a.slice(-14).map((b,i)=>Math.max(b.h-b.l,Math.abs(b.h-a[a.length-15+i].c),Math.abs(b.l-a[a.length-15+i].c))));
}
// Only a previously known structural level may be broken. Freeze at anchor; no later reanchoring.
function structure(a,tf,t,d,right){
 if(a.length<15)return null;
 const piv=scenarioPivots(a,tf,t,right),ex=piv.filter(p=>p.kind===(d===1?'H':'L')).at(-1);
 if(!ex)return null;
 const org=piv.filter(p=>p.kind!==ex.kind&&p.t<ex.t).at(-1);
 if(!org||d*(ex.price-org.price)<=0)return null;
 const previous=piv.filter(p=>p.kind===ex.kind&&p.t<org.t).at(-1);
 if(!previous||!a.some((b,i)=>i>0&&b.t>=Math.max(org.confirmedAt,previous.confirmedAt)&&b.t<=ex.t&&d*(a[i-1].c-previous.price)<=0&&d*(b.c-previous.price)>0))return null;
 if(a.some(b=>b.t>ex.t&&d*((d===1?b.l:b.h)-org.price)<=0))return null;
 return {origin:org.price,extreme:ex.price,span:d*(ex.price-org.price),knownAt:Math.max(org.confirmedAt,ex.confirmedAt),atr:atr(a)};
}
function fundingCoverage(windows,from,to){
 let cursor=from;
 for(const w of windows){if(w.end<=cursor)continue;if(w.start>cursor)return false;
  if(!w.querySucceeded||w.rejected!==0||w.possiblyTruncated||!Number.isFinite(w.accepted))return false;
  cursor=Math.max(cursor,w.end);if(cursor>to)return true;
 }return false;
}
function economics(data,d,fill,t,ep,xp,entryRole,exitRole,slip){
 if(!fundingCoverage(data.windows,fill,t))return null;
 const events=data.funding.filter(f=>f.at>=fill&&f.at<=t);
 const v=evaluateRealCost({direction:d,entryReference:ep,exitReference:xp,entryAt:fill,exitAt:t,fillState:'HYPOTHETICAL',fees:{source:'PUBLIC_REFERENCE',makerBps:2,takerBps:8},entryRole,exitRole,
 execution:{entrySpreadBps:0,exitSpreadBps:0,entrySlippageBps:entryRole==='TAKER'?2:0,exitSlippageBps:exitRole==='TAKER'?slip:0},
 funding:{complete:true,from:fill,to:t,events:events.map(f=>({at:f.at,rateBps:f.rateBps,markPrice:f.markPrice}))}});
 return v.state==='MEASURED'?v:null; // public query coverage is NOT independently verified exchange settlement coverage
}
// At the anchor use only opposite structure known before the last 5m candle closed.
// Freeze its break level. No recalc using post-anchor pivots; retest is a later closed 5m bar.
function causalEvents(h5,t,d){
 const before=tail(h5,t-5*M,5,60),old=freezeScenario(before,t-5*M,5);
 if(!old||old.d!==-d)return {reason:'NO_OPPOSITE_CONFIRMED_STRUCTURE'};
 const piv=scenarioPivots(before,5,t-5*M,2),level=piv.filter(p=>p.kind===(d===1?'H':'L')).at(-1);
 if(!level||level.confirmedAt>t-5*M)return {reason:'NO_CAUSAL_LEVEL'};
 let breakAt=null,retestAt=null;
 for(let close=t;close<=t+30*M;close+=5*M){
  const q=h5.get(close-5*M),prev=h5.get(close-10*M);
  if(!q||!prev)return {reason:'MISSING_EVENT_PATH',breakAt,retestAt,level:level.price,pivotAt:level.t,confirmedAt:level.confirmedAt};
  if(breakAt===null&&d*(prev.c-level.price)<=0&&d*(q.c-level.price)>0){breakAt=close;continue;}
  if(breakAt!==null&&close>breakAt&&(d===1?q.l<=level.price:q.h>=level.price)&&d*(q.c-level.price)>0){retestAt=close;break;}
 }
 return {reason:'COMPLETE',breakAt,retestAt,level:level.price,pivotAt:level.t,confirmedAt:level.confirmedAt};
}
// Reclaim is a separate alternative to CHoCH, not an extra compulsory gate.
// Freeze the zone before touching; a later fully closed 5m candle must reclaim it.
function reclaimEvent(one,five,t,d,zone,origin,tol){
 const first=one.get(t+M);if(!first)return {state:'MISSING_PATH'};
 if(d*(first.o-zone)<=0)return {state:'LEVEL_PASSED'};
 let touchAt=null;
 for(let u=t+M;u<t+60*M;u+=M){
  const b=one.get(u);if(!b)return {state:'MISSING_PATH',touchAt};
  if(d===1?b.l<=origin:b.h>=origin)return {state:'ORIGIN_BROKEN',touchAt};
  const close=u+M;
  if(touchAt===null&&b.l<=zone+tol&&b.h>=zone-tol){touchAt=close;continue;}
  if(touchAt!==null&&close>touchAt&&close%(5*M)===0){
   const q=five.get(close-5*M);if(!q)return {state:'MISSING_PATH',touchAt};
   if(d*(q.c-zone)>tol&&d*(q.c-q.o)>0)return {state:'RECLAIMED',touchAt,reclaimAt:close};
  }
 }
 return {state:touchAt===null?'NO_TOUCH':'NO_RECLAIM',touchAt};
}
function simulate(data,anchor,arm){
 const {t,d,a5,contexts,events,multi}=anchor,placement=t+M,deadline=placement+arm.h*M; let from=placement+(arm.delay??0)*M;
 const no=(status,resolved=false)=>({status,resolved,filled:false,net:resolved?0:null,stress:resolved?0:null});
 if(arm.kind==='CHOCH'||arm.kind==='RETEST'){
 const at=arm.kind==='CHOCH'?events.breakAt:events.retestAt;
 if(at==null)return no(events.reason==='MISSING_EVENT_PATH'?'MISSING_EVENT_PATH':(arm.kind==='CHOCH'?'NO_CHOCH':'NO_RETEST'),events.reason!=='MISSING_EVENT_PATH');
 if(events.confirmedAt>t-5*M||at<t||at>t+30*M)throw Error('CAUSALITY_VIOLATION');
 from=at+M;
 }
 if(arm.kind==='MULTI'){
  if(!multi.local)return no(multi.localMissing?'MISSING_STRUCTURE_HISTORY':'NO_LOCAL_STRUCTURE',!multi.localMissing);
  if(arm.match==='1H'&&!multi.one)return no('MISSING_1H_STRUCTURE',true);
  if(arm.match==='4H'&&!multi.four)return no('MISSING_4H_STRUCTURE',true);
  if(arm.match==='DUAL'&&(!multi.one||!multi.four))return no('MISSING_DUAL_STRUCTURE',true);
  if(arm.match==='1H'&&!multi.cluster.match1||arm.match==='4H'&&!multi.cluster.match4||arm.match==='DUAL'&&!multi.cluster.dual)return no('NO_CONFLUENCE',true);
  const event=multi.events[arm.event];
  if(event==null)return no(multi.events.state==='MISSING_PATH'?'MISSING_EVENT_PATH':multi.events.state==='CONFIRMED'?'NO_1M_CONFIRMATION':multi.events.state,multi.events.state!=='MISSING_PATH');
  if(multi.local.confirmedAt>t||event<=t||event>t+60*M)throw Error('CAUSALITY_VIOLATION');
  from=event+M;
 }
 if(!data.bars.has(from)||!data.bars.has(deadline-M))return no('MISSING_PATH');
 // Require whole comparable path, including order waiting period.
 const bars=[];for(let u=placement;u<deadline;u+=M){const b=data.bars.get(u);if(!b)return no('MISSING_PATH');bars.push(b);}
 const ref=data.bars.get(from).o;
 let ep=ref,stop=ref-d*1.5*a5,idx=(from-placement)/M,role='TAKER',tp=null,trail=null;
 if(arm.kind==='MULTI'&&arm.exit==='EXTENSION'){tp=multi.local.targets.find(x=>x.ratio===arm.extension)?.price;if(!(d*(tp-ep)>0))return no('TARGET_ALREADY_PASSED',true);}
 if(arm.kind==='LIMIT_ATR'){
  ep=ref-d*.25*a5;stop=ep-d*1.5*a5;role='MAKER';
  if(!(ep>0&&stop>0))return no('INVALID_STOP');
  idx=-1;for(let i=0;i<Math.min(arm.ttl,bars.length);i++){
   const b=bars[i],ad=d===1?b.l:b.h;
   if(d*(ad/ep-1)<=-.0001){idx=i;break;}
  }
  if(idx<0)return no('NOT_FILLED',true);
 }
 if(arm.kind==='FIB'){
  const ctx=contexts[arm.tf+'_'+arm.right];
  if(ctx===undefined)return no('MISSING_STRUCTURE_HISTORY');
  if(!ctx)return no('NO_CONFIRMED_BOS_IMPULSE',true);
  ep=ctx.extreme-d*arm.f*ctx.span;stop=arm.atrStop?ep-d*1.5*ctx.atr:ctx.origin-d*.5*ctx.atr;tp=ctx.extreme;trail=1.5*ctx.atr;role='MAKER';
  if(d*(ref-ep)<=0)return no('MARKETABILITY_OR_PASSED_LEVEL',true);
  if(d*(ep-stop)/ep*10000<15||d*(ep-stop)/ep*10000>150)return no('STOP_BOUNDS',true);
  idx=-1;
  for(let i=0;i<Math.min(arm.ttl,bars.length);i++){
   const b=bars[i],ad=d===1?b.l:b.h;
   // A resting order that gaps across the stop has ambiguous fill, never silently count no trade.
   if(d*(ad/ep-1)<=-.0001){idx=i;break;}
   if(d*(ad-stop)<=0)return no('INVALIDATED_BEFORE_FILL',true);
  }
  if(idx<0)return no('NOT_FILLED',true);
 }
 if(!(ep>0&&stop>0&&d*(ep-stop)>0))return no('INVALID_STOP');
 const fill=bars[idx].t,stopBps=d*(ep-stop)/ep*10000;
 let leg=null,half=false,best=ep,reason='TIME',exitAt=deadline,xp=bars.at(-1).c,slip=2;
 function finish(){
  const v=economics(data,d,fill,exitAt,ep,xp,role,'TAKER',slip);
  if(!v||half&&!leg)return {status:'FUNDING_UNMEASURED',resolved:false,filled:true,net:null,stress:null};
  const net=half ? .5*(leg.netBps+v.netBps) : v.netBps,stress=net-10;
  return {status:reason,resolved:true,filled:true,net,stress,netR:net/(stopBps+30),stressR:stress/(stopBps+30),fill,exitAt,stopBps,ep,xp,tp1:half};
 }
 for(let i=idx;i<bars.length;i++){
  const b=bars[i],ad=d===1?b.l:b.h,fav=d===1?b.h:b.l,at=b.t+M;
  if(d*(ad-stop)<=0){
   xp=d*(b.o-stop)<0?b.o:stop;exitAt=at;reason=half?'TRAIL_STOP':'STOP';return finish();
  }
  if(arm.exit==='EXTENSION'&&i>idx&&d*(fav/tp-1)>=.0001){xp=tp;exitAt=at;reason='EXTENSION_TARGET';return finish();}
  if(arm.exit==='TRAIL'&&!half&&i>idx&&d*(fav/tp-1)>=.0001){
   leg=economics(data,d,fill,at,ep,tp,role,'MAKER',0);half=true;
   // Apply only next bar, never move the stop beyond the last close.
   const be=ep*(1+d*.0012),cap=d===1?Math.min(be,b.c):Math.max(be,b.c);
   if(d*(cap-stop)>0)stop=cap;
   best=b.c;continue;
  }
  if(half){
   best=d===1?Math.max(best,b.h):Math.min(best,b.l);
   const v=best-d*trail,cap=d===1?Math.min(v,b.c):Math.max(v,b.c);
   if(d*(cap-stop)>0)stop=cap;
  }
 }
 return finish();
}
const stat=()=>({anchors:0,resolved:0,filled:0,measured:0,netSum:0,stressSum:0,rSum:0,stressRSum:0,wins:0,reasons:{},days:{}});
function add(s,r,t){
 s.anchors++;s.resolved+=Number(r.resolved);s.filled+=Number(r.filled);s.reasons[r.status]=(s.reasons[r.status]??0)+1;
 const day=new Date(t).toISOString().slice(0,10),b=s.days[day]??={n:0,resolved:0,net:0,stress:0,r:0};
 b.n++;b.resolved+=Number(r.resolved);
 if(r.resolved){s.netSum+=r.net;s.stressSum+=r.stress;b.net+=r.net;b.stress+=r.stress;}
 if(r.filled&&r.resolved){s.measured++;s.wins+=Number(r.net>0);s.rSum+=r.netR;s.stressRSum+=r.stressR;b.r+=r.netR;}
}
function report(s){
 return {...s,coverage:s.resolved/s.anchors,participation:s.filled/s.anchors,netMeanBps:s.measured?s.netSum/s.measured:null,stressMeanBps:s.measured?s.stressSum/s.measured:null,
 netPerAnchorBps:s.resolved===s.anchors?s.netSum/s.anchors:null,stressPerAnchorBps:s.resolved===s.anchors?s.stressSum/s.anchors:null,
 netPerResolvedAnchorBps:s.resolved?s.netSum/s.resolved:null,netRPerMeasured:s.measured?s.rSum/s.measured:null};
}
async function load(root){
 const entries=await fs.readdir(root,{withFileTypes:true}),dirs=entries.some(e=>e.name==='manifest.json')?[root]:entries.filter(e=>e.isDirectory()).map(e=>path.join(root,e.name));
 const merged={},manifests=[];
 for(const dir of dirs){
  const m=JSON.parse(await fs.readFile(path.join(dir,'manifest.json'),'utf8'));manifests.push({from:m.fromMs,to:m.toMs,symbols:m.symbols});
  for(const s of Object.keys(m.symbols)){
   const v=JSON.parse(await fs.readFile(path.join(dir,s+'.json'),'utf8')),a=merged[s]??={rows:[],funding:[],windows:[]};
   a.rows.push(...v.bars);a.funding.push(...v.funding);a.windows.push(...v.fundingWindows);
  }
 }
 for(const a of Object.values(merged)){
  a.rows.sort((x,y)=>x.t-y.t);a.funding.sort((x,y)=>x.at-y.at);a.windows.sort((x,y)=>x.start-y.start);
  if(a.rows.some((b,i)=>i>0&&b.t===a.rows[i-1].t)||a.funding.some((b,i)=>i>0&&b.at===a.funding[i-1].at))throw Error('DUPLICATE_SHARD_RECORD');
  a.bars=mapBars(a.rows);
 }return {merged,manifests};
}
async function run(root,out){
 const {merged,manifests}=await load(root),results={},slices={},coverage={},receipts=[],eventPaths={};
 for(const [symbol,data] of Object.entries(merged)){
  if(!data.rows.length){coverage[symbol]={bars:0,anchors:0};continue;}
  const higher=Object.fromEntries([5,15,30,60,240,1440,10080].map(tf=>[tf,aggregate(data.rows,tf)]));
  let last=-Infinity,n=0,commonAvailable=0;const seenSwings=new Set();
  for(const b of higher[5].values()){
   const t=b.t+5*M;
   const a=tail(higher[5],t,5,15);if(a.length<15)continue;
   const known=closedSwing(tail(higher[15],t,15,60),15,t);
   if(!known)continue;
   const d=known.d,keySwing=[d,known.origin,known.extreme].join('/');
   if(seenSwings.has(keySwing))continue;
   // Each distinct confirmed swing gets at most one setup; no post-breakout trigger.
   seenSwings.add(keySwing);
   const a5=atr(a);if(!a5||a5<=0)continue;
   // Exact same 240m path for every arm; preserve all excluded anchors in coverage.
   const end=t+241*M,phase=t>=SEEN?'KNOWN_PILOT':t<SPLIT&&end<=SPLIT?'TRAIN':t>=SPLIT&&end<=SEEN?'HOLDOUT':'PURGE';
   if(phase==='PURGE')continue;
   // A missing full evaluation window is unknown, not a skipped trade. Compare identical paths.
   let commonPath=true;
   for(let u=t+M;u<end;u+=M){if(!data.bars.has(u)){commonPath=false;break;}}
   commonAvailable+=Number(commonPath);
   const contexts={};
   for(const tf of [15,30,60]){
    const z=tail(higher[tf],t,tf,60);
    for(const right of [1,2])contexts[tf+'_'+right]=z.length<15?undefined:structure(z,tf,t,d,right);
    if(tf===15){const old=z.length<15?undefined:freezeScenario(z,t,tf);contexts['15_old']=old===undefined?undefined:old&&old.d===d?{origin:old.origin,extreme:old.extreme,span:d*(old.extreme-old.origin),atr:atr(z),knownAt:old.confirmedAt}:null;}
   }
   last=t;n++;
   const session=sessionContext(t),events=causalEvents(higher[5],t,d);
   const z15=tail(higher[15],t,15,60),z60=tail(higher[60],t,60,60),z240=tail(higher[240],t,240,60);
   const s15=closedSwing(z15,15,t),local=s15?.d===d?s15:null,one=closedSwing(z60,60,t),four=closedSwing(z240,240,t);
   const tol=local?Math.max(.3*atr(z15),.001*b.c):null,cl=cluster(local,one,four,d,tol);
   const touchTol=Math.max(.1*atr(z15),.0002*b.c);
   const ev=local&&commonPath&&Number.isFinite(tol)?pullbackEvents({one:data.bars,five:higher[5],at:t,d,zone:cl.zone,origin:local.origin,tolerance:touchTol,wait:60,tail5:at=>tail(higher[5],at,5,60)}):{state:'NO_LOCAL_OR_PATH'};
   const reclaim=local&&commonPath?reclaimEvent(data.bars,higher[5],t,d,cl.zone,local.origin,touchTol):{};
   ev.reclaimAt=reclaim.reclaimAt;
   const trend=tf=>{const h=tail(higher[tf],t,tf,2);return h.length<2?'UNKNOWN':h[1].c>h[0].c?'UP':h[1].c<h[0].c?'DOWN':'FLAT';};
   const multi={local,localMissing:z15.length<15,one,four,cluster:cl,events:ev,daily:trend(1440),weekly:trend(10080)};
   const anchor={t,d,a5,contexts,events,multi};
   // Gross event-time trajectory diagnostic, before fees and stops. Same complete path per horizon.
   const offsets=[-30,-15,-5,0,1,5,15,30,60,120];
   const points=offsets.map(m=>data.bars.get(t+m*M-M)?.c);
   if(points.every(x=>Number.isFinite(x)&&x>0)){
    const ref=points[3],key=phase+'/'+(d===1?'LONG':'SHORT');
    const g=eventPaths[key]??={n:0,sums:Object.fromEntries(offsets.map(m=>[m,0])),postEntrySums:Object.fromEntries(offsets.filter(m=>m>1).map(m=>[m,0]))};
    g.n++;for(let i=0;i<offsets.length;i++)g.sums[offsets[i]]+=10000*d*(points[i]/ref-1);
    const entry=data.bars.get(t+M)?.o;
    if(Number.isFinite(entry)&&entry>0){for(let i=0;i<offsets.length;i++)if(offsets[i]>1)g.postEntrySums[offsets[i]]+=10000*d*(points[i]/entry-1);g.entryN=(g.entryN??0)+1;}
   }
   // Descriptive regime labels, not optimized admission filters. All use already closed 5m candles.
   const netChange=Math.abs(a.at(-1).c-a[0].c),totalChange=a.slice(1).reduce((s,b,i)=>s+Math.abs(b.c-a[i].c),0);
   const regime=totalChange>0&&netChange/totalChange>=.5?'DIRECTIONAL':'CHOPPY';
   const strata=['SESSION/'+session.session,'BERLIN_HOUR/'+session.berlinHour,'DAY_TYPE/'+session.berlinDay,'REGIME/'+regime,'D1/'+multi.daily,'W1/'+multi.weekly,'ORIENTATION/'+(multi.cluster.orientation??'UNKNOWN')];
   for(const arm of arms){
    const r=commonPath?simulate(data,anchor,arm):{status:'MISSING_COMMON_PATH',resolved:false,filled:false,net:null,stress:null},key=phase+'/'+(d===1?'LONG':'SHORT')+'/'+arm.id;
    add(results[key]??=stat(),r,t);
    if(arm.kind!=='FIB')for(const stratum of strata)add(slices[key+'/'+stratum]??=stat(),r,t);
    if(phase==='KNOWN_PILOT')receipts.push({symbol,t,d,arm:arm.id,session,regime,...r});
   }
  }
  coverage[symbol]={bars:data.rows.length,anchors:n,commonPathAvailable:commonAvailable};
 }
 const summary=Object.fromEntries(Object.entries(results).map(([k,s])=>[k,report(s)]));
 const result={policy:'340-early-structure-setup-v1',eventPaths,validation:'All 60 days already observed. New arms exploratory only; forward holdout required. Multi-timeframe swing clustering, touch, CHoCH and optional 1m confirmation. D1/W1 are descriptive two-closed-bar direction, not hard gates. No orderbook or real news verification; no forecast production dispatch reconstruction.',notTrade:true,automaticPromotion:false,productionBaseline:false,source:'WEEX LAST 1m',anchor:'first observed confirmed 15m swing, deduplicated by direction/origin/extreme; no requirement for 5m breakout. Not actual RADAR signals',feeAssumptions:{makerBps:2,takerBps:8,takerExtraBps:2,stressBps:10},fundingCoverageVerified:false,actualFills:false,accountFeesVerified:false,portfolioDrawdownMeasured:false,split:'TRAIN ends before Nov 20; HOLDOUT Nov 20–Dec 12; known Dec 13 separate; 241m purge',arms,coverage,manifests,summary,stratified:Object.fromEntries(Object.entries(slices).map(([k,s])=>[k,report(s)])),receipts,limitations:'Conditional public funding query coverage only. OHLC fills are hypothetical. Overlapping/correlated anchors are not independent; daily sums are for subsequent block analysis. All horizons run from planned placement, including pending order time, and share complete 240m path. 5m breakout anchor is a research proxy. No acceptance or parameter promotion.'};
 await fs.writeFile(out,JSON.stringify(result));console.log('MEGA340_EARLY_SUMMARY '+JSON.stringify({arms:arms.length,coverage,eventPaths,groups:Object.fromEntries(Object.entries(summary).map(([k,s])=>[k,{anchors:s.anchors,measured:s.measured,coverage:s.coverage,net:s.netMeanBps,stress:s.stressMeanBps,netPerResolvedAnchor:s.netPerResolvedAnchorBps}])),notTrade:true}));
}
if(process.argv.length<4)throw Error('Usage: node scripts/weex-benchmark-339.mjs <artifact root> <report.json>');
await run(process.argv[2],process.argv[3]);
