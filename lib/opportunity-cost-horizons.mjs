// Forward-only opportunity economics. Research only; no orders or portfolio changes.
const M=60000,POLICY='opportunity-cost-horizons-v1',H=[60,120,240],MAX=512;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(x=>Number.isFinite(x)&&x>0)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
const mapOf=r=>{const m=new Map();for(const b of r?.closedBars??[])m.set(b.t,m.has(b.t)?null:b);return m;};
const path=(m,t,n)=>{const a=Array.from({length:n},(_,i)=>m.get(t+i*M));return a.every((b,i)=>valid(b,t+i*M))?a:null;};
const gross=(p,e,x)=>10000*p.d*(x/e-1);
const adverse=(p,b)=>p.d===1?b.l:b.h;
const favorable=(p,b)=>p.d===1?b.h:b.l;
const stopHit=(p,b)=>p.d*(adverse(p,b)-p.stop)<=0;
const takeHit=(p,b,t=p.target)=>p.d*(favorable(p,b)-t)>=0;
export function bracketChunk(p,bars,ignoreFirstTarget=false){
 for(let i=0;i<bars.length;i++){
  const b=bars[i];
  if(p.d*(b.o-p.stop)<=0)return {exit:b.o,exitAt:b.t,reason:'STOP_GAP'};
  if(!(ignoreFirstTarget&&i===0)&&p.d*(b.o-p.target)>=0)return {exit:p.target,exitAt:b.t,reason:'TARGET'};
  if(stopHit(p,b))return {exit:p.stop,exitAt:b.t+M,reason:'STOP'};
  if(!(ignoreFirstTarget&&i===0)&&takeHit(p,b))return {exit:p.target,exitAt:b.t+M,reason:'TARGET'};
 }
 return null;
}
const timed=b=>({exit:b.c,exitAt:b.t+M,reason:'TIME'});
// Hypothetical passive entry at frozen breakout level. At least one bp trade-through,
// five minutes validity, no marketable order at placement. Same-bar ambiguity is
// handled conservatively: stop may execute; no favorable target credited on fill bar.
export function passive30(p,bars){
 if(p.d*(bars[0].o-p.level)<=0)return {skipped:true,reason:'MARKETABLE_AT_PLACEMENT'};
 for(let i=0;i<5;i++){
  const b=bars[i],through=p.d*(adverse(p,b)/p.level-1)<=-.0001;
  if(through){
   const exit=bracketChunk(p,bars.slice(i),true)??timed(bars.at(-1));
   const cost=p.cost-(p.symbol==='ALGOUSDT'?5:6),g=gross(p,p.level,exit.exit);
   return {...exit,entry:p.level,fillAt:b.t,fillMinute:i+1,grossBps:g,netBps:g-cost,costBps:cost};
  }
  if(stopHit(p,b)||takeHit(p,b,p.take1))return {skipped:true,reason:'INVALID_BEFORE_FILL'};
 }
 return {skipped:true,reason:'NOT_FILLED'};
}
const stat=()=>({expected:0,missing:0,skipped:0,n:0,wins:0,gross:0,net:0,stress:0,paired:0,lift:0});
function add(group,arm,v,base){
 const z=group[arm]??=stat();z.expected++;
 if(!v){z.missing++;return;}
 if(v.skipped)z.skipped++;else{z.n++;z.wins+=Number(v.netBps>0);z.gross+=v.grossBps;z.net+=v.netBps;z.stress+=v.netBps-10;}
 if(base&&!base.skipped){z.paired++;z.lift+=(v.skipped?0:v.netBps)-base.netBps;}
}
const result=(p,entry,x)=>{const g=gross(p,entry,x.exit);return {...x,entry,grossBps:g,netBps:g-p.cost};};
const fresh=now=>({policy:POLICY,since:now,pending:[],cohorts:{},regimes:{},recent:[],overflow:0,missingSeeds:0,seeded:0,slot:null});
export function stepOpportunityStudy(prior,seeds,rows,slot,now,compare){
 const s=prior?.policy===POLICY?prior:fresh(now);if(s.slot!==null&&s.slot>=slot)return s;s.slot=slot;
 const by=new Map(rows.map(r=>[r.symbol,r])),maps=new Map(),keep=[];
 const barsOf=symbol=>{if(!maps.has(symbol))maps.set(symbol,mapOf(by.get(symbol)));return maps.get(symbol);};
 for(const p of s.pending){
  if(slot<p.first+p.due*M){keep.push(p);continue;}
  const group=s.cohorts[p.key]??={};
  if(p.due===30){
   const map=barsOf(p.symbol),pre=path(map,p.checkFrom,(p.first-p.checkFrom)/M),bars=path(map,p.first,30);
   if((!pre||!bars)&&slot<p.first+33*M){keep.push(p);continue;}
   const base=pre&&bars?compare(p,pre,bars)?.BASE:null;
   if(!base||base.skipped){
    for(const k of ['MARKET_15','MARKET_30','PASSIVE_30','ROOM_ATR_30','MARKET_60','MARKET_120','MARKET_240'])add(group,k,base?.skipped?base:null,null);
    continue;
   }
   const first15=bars.slice(0,15),exit15=bracketChunk(p,first15)??timed(first15.at(-1));
   const original=bracketChunk(p,bars)??timed(bars.at(-1));
   const check=result(p,base.entry,original);
   if(Math.abs(check.netBps-base.netBps)>1e-8||check.exitAt!==base.exitAt||check.reason!==base.reason){
    s.missingSeeds++;for(const k of ['MARKET_15','MARKET_30','PASSIVE_30','ROOM_ATR_30','MARKET_60','MARKET_120','MARKET_240'])add(group,k,null,null);continue;
   }
   add(group,'MARKET_15',result(p,base.entry,exit15),base);add(group,'MARKET_30',base,base);
   const limit=passive30(p,bars);add(group,'PASSIVE_30',limit,base);
   const rr=(gross(p,base.entry,p.target)-p.cost)/(-gross(p,base.entry,p.stop)+p.cost);
   add(group,'ROOM_ATR_30',p.atrRatio===null?null:rr>=1&&p.atrRatio>=1?base:{skipped:true},base);
   add(s.regimes[p.key+'/'+(p.regime??'UNKNOWN')]??={},'MARKET_30',base,base);
   p.base=base;p.terminal=original.reason==='TIME'?null:original;p.due=60;p.from=30;
   s.recent.push({id:p.id,base,limit,rr,atrRatio:p.atrRatio,regime:p.regime??'UNKNOWN'});if(s.recent.length>10)s.recent.shift();
  }
  while(p.due<=240&&slot>=p.first+p.due*M){
   let exit=p.terminal;
   if(!exit){
    const bars=path(barsOf(p.symbol),p.first+p.from*M,p.due-p.from);
    if(!bars){
     if(slot<p.first+(p.due+3)*M)break;
     for(const h of H.filter(h=>h>=p.due))add(group,'MARKET_'+h,null,null);
     p.due=Infinity;break;
    }
    const hit=bracketChunk(p,bars);if(hit)p.terminal=hit;exit=hit??timed(bars.at(-1));
   }
   add(group,'MARKET_'+p.due,result(p,p.base.entry,exit),p.base);
   p.from=p.due;p.due=H[H.indexOf(p.due)+1]??Infinity;
  }
  if(p.due<=240)keep.push(p);
 }
 s.pending=keep;
 for(const p of seeds){
  // Crypto only for long horizons: avoid assuming uninterrupted TradFi sessions.
  if(!p.key.startsWith('CRYPTO/')||p.first<=now)continue;
  if(s.pending.some(x=>x.id===p.id))continue;
  if(s.pending.length>=MAX){s.overflow++;continue;}
  s.pending.push({...p,due:30,from:0});s.seeded++;
 }
 return s;
}
export function opportunityStudyView(s){
 if(s?.policy!==POLICY)return null;
 const view=z=>Object.entries(z).map(([key,g])=>({key,arms:Object.entries(g).map(([arm,a])=>({arm,...a,meanGrossBps:a.n?a.gross/a.n:null,meanNetBps:a.n?a.net/a.n:null,meanStressBps:a.n?a.stress/a.n:null,meanPerOpportunityBps:a.expected>a.missing?a.net/(a.expected-a.missing):null,meanPairedLiftBps:a.paired?a.lift/a.paired:null}))}));
 return {policy:POLICY,since:s.since,slot:s.slot,seeded:s.seeded,pending:s.pending.length,overflow:s.overflow,missingSeeds:s.missingSeeds,cohorts:view(s.cohorts),regimes:view(s.regimes),recent:s.recent,notTrade:true,automaticPromotion:false,ordersSent:0,notes:'New crypto SMART anchors only. Frozen original bracket, 15/30/60/120/240 min calendar horizons; later horizons paired with their own 30m baseline. Incremental closed-bar paths; no hindsight. ROOM_ATR combines net RR>=1 and 5m ATR proxy/cost>=1. Passive limit at original level, strictly nonmarketable at modeled open, 1bp trade-through in 5m; hypothetical fill only, no queue data, conservative stop-first, no fill-bar target. Maker/taker reference discount 6bps (ALGO 5), not account fees. 26bps+spread original model, +10bps stress; longer hold funding not included, not executable net P&L. No session assumptions outside crypto. Overlapping signals correlated.'};
}
