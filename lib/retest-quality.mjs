// Fixed prospective RETEST + ABSORPTION proxy and matched outcome scoreboard.
// Observations only. No actual order-book execution attribution or live promotion.
const M=60000,H=30,COST=26, pos=x=>Number.isFinite(x)&&x>0;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
const flow=b=>Number.isFinite(b?.v)&&b.v>0&&Number.isFinite(b.b)&&b.b>=0&&b.b<=b.v;
const net=(d,p,e)=>10000*d*(p/e-1)-COST;
export function absorptionProxy(bars,at){
 const a=bars.slice(-21),last=a.at(-1),prior=a.slice(0,-1);
 if(a.length!==21||!a.every((b,i)=>valid(b,at-(21-i)*M)&&flow(b)))return {state:'UNAVAILABLE',d:0,notTrade:true};
 const base=prior.reduce((s,b)=>s+b.v,0)/20,range=last.h-last.l,share=last.b/last.v,loc=range>0?(last.c-last.l)/range:.5;
 const vol=last.v/base,move=10000*(last.c/last.o-1),lowWick=range>0?(Math.min(last.o,last.c)-last.l)/range:0,highWick=range>0?(last.h-Math.max(last.o,last.c))/range:0;
 // Opposing aggressive executions plus rejection wick and limited adverse price displacement.
 const d=vol>=1.5&&share<=.35&&loc>=.65&&lowWick>=.3&&move>=-10?1:vol>=1.5&&share>=.65&&loc<=.35&&highWick>=.3&&move<=10?-1:0;
 return {state:d===1?'BUY_ABSORPTION_PROXY':d===-1?'SELL_ABSORPTION_PROXY':'NO_PROXY',d,at,buyShare:share,volumeRatio:vol,closeLocation:loc,moveBps:move,notTrade:true};
}
export function advanceRetest(p,b,observedAt,proxy){
 if(!['WAIT_RETEST','TOUCHED'].includes(p.state))return p;
 const at=b?.t+M;
 if(!Number.isSafeInteger(at)||at!==p.lastSlot+M||!valid(b,at-M))return {...p,state:'MISSING_OBSERVATION'};
 const s={...p,lastSlot:at},tol=p.level*.001, signed=p.d*(b.c-p.level);
 if(signed< -tol)return {...s,state:'FALSE_BREAK_PROXY',terminalAt:at};
 if(at-p.anchor>15*M)return {...s,state:'EXPIRED',terminalAt:at};
 const touch=b.l<=p.level+tol&&b.h>=p.level-tol;
 if(!s.touchAt&&touch){s.touchAt=at;s.state='TOUCHED';}
 // A later closed bar must reclaim the fixed breakout level; never enter on the touch itself.
 if(s.touchAt&&at>s.touchAt&&signed>=tol&&p.d*(b.c-b.o)>0){
  return {...s,state:'RETEST_CONFIRMED',terminalAt:at,retestEntry:Math.ceil(observedAt/M)*M+M,absorptionAtRetest:proxy?.state==='UNAVAILABLE'?null:proxy?.d===p.d};
 }
 return s;
}
export function contextConflict(row,d){
 const f=row.fib??{},same=[],opposed=[],unknown=[];
 for(const n of [30,60,240]){
  const z=f[n];
  if(!z||!['WAIT_PULLBACK','TOUCHED'].includes(z.state)||z.slot!==row.live.time||![1,-1].includes(z.d))unknown.push(n);
  else (z.d===d?same:opposed).push(n);
 }
 return {same,opposed,unknown,state:opposed.length?'CONFLICT':same.length?'ALIGNED_PARTIAL':'UNKNOWN'};
}
export function decisionQuality(p,path){
 if(path.length!==H||!path.every((b,i)=>valid(b,p.first+i*M)))return null;
 const d=p.d,close=path.at(-1).c,baseline=path[0].o;
 const arms=Object.fromEntries([0,3,5,10,15].map(k=>['DELAY_'+k,{entered:true,netBps:net(d,close,path[k].o)}]));
 const index=(p.retestEntry-p.first)/M;
 const re=p.state==='RETEST_CONFIRMED'&&Number.isInteger(index)&&index>=0&&index<H;
 arms.RETEST={entered:re,netBps:re?net(d,close,path[index].o):0};
 arms.RETEST_ABSORPTION={entered:re&&p.absorptionAtRetest===true,netBps:re&&p.absorptionAtRetest===true?arms.RETEST.netBps:0};
 arms.RETEST_NO_CONFLICT={entered:re&&p.context?.state==='ALIGNED_PARTIAL',netBps:re&&p.context?.state==='ALIGNED_PARTIAL'?arms.RETEST.netBps:0};
 const mfe=Math.max(0,...path.map(b=>10000*d*((d===1?b.h:b.l)/baseline-1)));
 const mae=Math.min(0,...path.map(b=>10000*d*((d===1?b.l:b.h)/baseline-1)));
 const bestDelay=[0,3,5,10,15].reduce((best,k)=>arms['DELAY_'+k].netBps>arms['DELAY_'+best].netBps?k:best,0);
 return {arms,mfeBps:mfe,maeBps:mae,exitGivebackBps:mfe-10000*d*(close/baseline-1),bestDelayHindsight:bestDelay,missedMove:!re&&arms.DELAY_0.netBps>0,falseBreakProxy:p.state==='FALSE_BREAK_PROXY',notTrade:true};
}
const blank=()=>({anchors:0,entered:0,positive:0,sumNetBps:0,pairedDeltaBps:0});
function addScore(scores,p,q){
 const key=p.model+'_'+p.minutes;
 const group=scores[key]??{anchors:0,arms:{},falseBreaks:0,missedMoves:0};
 group.anchors++;group.falseBreaks+=Number(q.falseBreakProxy);group.missedMoves+=Number(q.missedMove);
 for(const [name,v] of Object.entries(q.arms)){
  const a=group.arms[name]??blank();a.anchors++;a.entered+=Number(v.entered);a.positive+=Number(v.entered&&v.netBps>0);a.sumNetBps+=v.netBps;a.pairedDeltaBps+=v.netBps-q.arms.DELAY_0.netBps;group.arms[name]=a;
 }
 scores[key]=group;
}
export function stepDecisionQuality(prior,row,now){
 const at=row.live?.time,bars=row.closedBars??[],b=bars.at(-1),proxy=absorptionProxy(bars,at);
 const base={policy:'retest-quality-v1',slot:at,absorption:proxy,pending:[],outcomes:[],scores:structuredClone(prior?.scores??{}),seen:[...new Set(prior?.seen??[])].slice(-256),missingPaths:prior?.missingPaths??0,notTrade:true,readyForPromotion:false,ordersSent:0};
 if(!Number.isSafeInteger(at)||at%M||!valid(b,at-M)||!Number.isSafeInteger(now)||now<at||now>=at+M||!Number.isFinite(row.at)||row.at>now||now-row.at>10000){
  return {...base,state:'UNAVAILABLE',pending:prior?.pending??[]};
 }
 const by=new Map();for(const x of bars){if(by.has(x.t))by.set(x.t,null);else by.set(x.t,x);}
 for(const old of prior?.pending??[]){
  if(old.symbol!==row.symbol||!Number.isSafeInteger(old.first)||at-old.first>90*M)continue;
  const p=advanceRetest(old,b,now,proxy);
  if(at<p.first+H*M){base.pending.push(p);continue}
  const path=Array.from({length:H},(_,i)=>by.get(p.first+i*M));
  const q=decisionQuality(p,path);
  if(!q){base.missingPaths++;base.outcomes.push({id:p.id,status:'MISSING_PATH'});continue}
  // Missing retest observation cannot be counted as a zero-return strategy.
  if(p.state==='MISSING_OBSERVATION'){base.missingPaths++;base.outcomes.push({id:p.id,status:'MISSING_RETEST_OBSERVATION'});continue}
  base.outcomes.push({id:p.id,model:p.model,minutes:p.minutes,status:'MEASURED',state:p.state,...q});addScore(base.scores,p,q);
 }
 const seeds=[];
 for(const [model,frames] of [['WEDGE',row.wedge?.frames],['TRIANGLE',row.wedge?.triangles],['EARLY_WEDGE',row.wedge?.early]]){
  for(const [n,s] of Object.entries(frames??{})){
   const h=s?.break;
   if(h?.confirmedAt!==at||![1,-1].includes(h.d))continue;
   const k=h.d===1?'upper':'lower',level=h[k]+h[k+'Slope']*(at-h.at);
   seeds.push({model,minutes:Number(n),id:[model,n,h.id].join(':'),d:h.d,level});
  }
 }
 const s=row.scenario;
 if(s?.stage==='BREAK_OBSERVED'&&s.slot===at&&[1,-1].includes(s.state?.d)){
  for(const h of s.hits??[])seeds.push({model:'SCENARIO',minutes:h.minutes,id:['SCENARIO',s.state.impulseId,h.zone,h.minutes].join(':'),d:s.state.d,level:h.pattern?.neck});
 }
 for(const p of seeds){
  if(!pos(p.level)||!p.id||base.seen.includes(p.id))continue;
  base.seen.push(p.id);
  // One non-overlapping cohort per symbol/model/timeframe; no cherry-picking.
  if(base.pending.some(x=>x.model===p.model&&x.minutes===p.minutes))continue;
  base.pending.push({...p,symbol:row.symbol,anchor:at,lastSlot:at,first:Math.ceil(now/M)*M+M,state:'WAIT_RETEST',touchAt:null,retestEntry:null,context:contextConflict(row,p.d),absorptionAtBreak:proxy.state==='UNAVAILABLE'?null:proxy.d===p.d});
 }
 return {...base,state:'OBSERVATION_ONLY',seen:base.seen.slice(-256),pending:base.pending.slice(-16)};
}
export function qualitySummary(q){
 if(!q)return null;
 return {state:q.state,absorption:q.absorption?.state??'UNAVAILABLE',pending:q.pending?.length??0,retestStates:(q.pending??[]).reduce((a,p)=>(a[p.state]=(a[p.state]??0)+1,a),{}),measured:Object.values(q.scores??{}).reduce((n,g)=>n+g.anchors,0),missingPaths:q.missingPaths??0,scores:Object.fromEntries(Object.entries(q.scores??{}).map(([k,g])=>[k,{anchors:g.anchors,falseBreaks:g.falseBreaks,missedMoves:g.missedMoves,arms:Object.fromEntries(Object.entries(g.arms).map(([a,v])=>[a,{anchors:v.anchors,entered:v.entered,positive:v.positive,meanNetBps:v.anchors?v.sumNetBps/v.anchors:null,meanPairedDeltaBps:v.anchors?v.pairedDeltaBps/v.anchors:null}]))}])),readyForPromotion:false,notTrade:true};
}
