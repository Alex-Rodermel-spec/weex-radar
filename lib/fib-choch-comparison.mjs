// Prospective matched CHoCH candidates; research only, no orders, no promotion.
import {scenarioAggregate,localStructureDiagnosis} from './video-scenario-study.mjs';
import {marketContext} from './quality-lab.mjs';
import {stepEarlyComparison,earlyComparisonView} from './early-fib-room.mjs';
const M=60000,H=15,ARMS=['A_FIB_CHOCH','B_CHOCH','C_CHOCH_FLOW_ATR'],POLICY='fib-choch-abc-v1';
const pos=x=>Number.isFinite(x)&&x>0;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
function path(r,t,n){const map=new Map();for(const b of r?.closedBars??[])map.set(b.t,map.has(b.t)?null:b);const a=Array.from({length:n},(_,i)=>map.get(t+i*M));return a.every((b,i)=>valid(b,t+i*M))?a:null;}
const inc=(o,k)=>{o[k]=(o[k]??0)+1;};
const blank=()=>({expected:0,measured:0,missing:0,entered:0,skipped:0,unknown:0,positive:0,sum:0,stress:0,mae:0,mfe:0,pairedA:0,liftA:0});
export function classifyChoch(row,slot,now){
 if(row?.sessionPreference!=='IN_MODEL_SESSION'||row.live?.time!==slot||!Number.isFinite(row.at)||row.at>now||now-row.at>30000||now<slot||now>=slot+M)return {reason:'STALE_OR_SESSION'};
 const spread=row.book?.spreadBps;if(!Number.isFinite(spread)||spread<0||spread>20)return {reason:'SPREAD_UNAVAILABLE_OR_WIDE'};
 const eligible=[3,5].filter(n=>slot%(n*M)===0);if(!eligible.length)return {reason:'WAIT_CANDLE_CLOSE'};
 const hits=[];
 for(const n of eligible){
  const bars=scenarioAggregate(row.closedBars??[],1,n,slot).slice(-60);
  for(const d of [1,-1]){
   const q=localStructureDiagnosis(bars,n,slot,d,n===3?2:1);
   if(q.hit)hits.push({d,n,hit:q.hit,bars});
  }
 }
 if(!hits.length)return {reason:'NO_CONFIRMED_CHOCH'};
 if(new Set(hits.map(x=>x.d)).size>1)return {reason:'DIRECTION_CONFLICT'};
 // Same shared trigger for all arms; deterministic 3m priority if both fire.
 const {d,n,hit,bars}=hits[0],zones=[60,240].map(k=>({tf:k,...row.fib?.[k]})).filter(z=>z?.state==='TOUCHED'&&z.slot===slot&&Number.isSafeInteger(z.touchAt)&&z.touchAt<=slot&&slot-z.touchAt<=15*M&&[1,-1].includes(z.d)&&pos(z.origin)&&typeof z.id==='string');
 const fibKnown=[60,240].every(k=>row.fib?.[k]?.slot===slot&&['TOUCHED','WAIT_PULLBACK','INVALIDATED','EXPIRED'].includes(row.fib[k].state));
 const selected=zones.sort((a,b)=>b.touchAt-a.touchAt||a.tf-b.tf)[0];
 const aligned=selected?.d===d&&hit.at>selected.touchAt,conflict=new Set(zones.map(z=>z.d)).size>1;
 const fib=conflict?false:aligned?true:fibKnown?false:null;
 // Conservative existing 26bps cost floor, plus measured full spread.
 const cost=26+spread,context=marketContext(path(row,slot-20*M,20),d,cost);
 const last=bars.at(-1),prev=bars.slice(-6,-1),avg=prev.length===5?prev.reduce((s,b)=>s+b.v,0)/5:0;
 const ratio=avg>0?last.v/avg:null,pressure=hit.pressure;
 const flow=Number.isFinite(pressure)&&Number.isFinite(ratio)&&context?((d===1?pressure>=.55:pressure<=.45)&&ratio>=1.2&&context.ratio>=1):null;
 return {reason:'CANDIDATE',d,frame:n,level:hit.level,pivotKnownAt:hit.pivotKnownAt,first:Math.ceil(now/M)*M+M,cost,spread,volumeRatio:ratio,pressure,atrRatio:context?.ratio??null,arms:{A_FIB_CHOCH:fib,B_CHOCH:true,C_CHOCH_FLOW_ATR:flow}};
}
export function stepChochComparison(prior,rows,slot,now){
 if(prior?.policy===POLICY&&prior.slot>=slot)return prior;
 const s=prior?.policy===POLICY?structuredClone(prior):{policy:POLICY,since:slot,slot:slot-M,cycles:0,missingCycles:0,pending:[],cohorts:{},recent:[],reasons:{}};
 s.cycles++;s.missingCycles+=Math.max(0,(slot-s.slot)/M-1);
 const by=new Map(rows.map(r=>[r.symbol,r])),pending=[];
 for(const p of s.pending){
  if(slot<p.first+H*M){pending.push(p);continue;}
  const a=path(by.get(p.symbol),p.first,H);
  if(!a&&slot<p.first+(H+3)*M){pending.push(p);continue;}
  const z=s.cohorts[p.key]??={};
  const e=a?.[0].o,close=a?.at(-1).c,net=a?10000*p.d*(close/e-1)-p.cost:null;
  const mae=a?Math.max(0,...a.map(b=>-10000*p.d*((p.d===1?b.l:b.h)/e-1))):null;
  const mfe=a?Math.max(0,...a.map(b=>10000*p.d*((p.d===1?b.h:b.l)/e-1))):null;
  for(const arm of ARMS){
   const q=z[arm]??=blank();q.expected++;
   if(!a){q.missing++;continue;}
   if(p.arms[arm]===null){q.unknown++;continue;}
   q.measured++;
   if(p.arms[arm]){q.entered++;q.positive+=Number(net>0);q.sum+=net;q.stress+=net-10;q.mae+=mae;q.mfe+=mfe;}else q.skipped++;
   if(p.arms.A_FIB_CHOCH!==null){q.pairedA++;q.liftA+=(Number(p.arms[arm])-Number(p.arms.A_FIB_CHOCH))*net;}
  }
  s.recent.push({...p,entry:e??null,exit:close??null,netBps:net,maeBps:mae,mfeBps:mfe});if(s.recent.length>12)s.recent.shift();
 }
 s.pending=pending;
 for(const r of rows){
  const p=classifyChoch(r,slot,now);inc(s.reasons,p.reason);
  if(p.reason!=='CANDIDATE')continue;
  if(s.pending.some(x=>x.symbol===r.symbol)){inc(s.reasons,'WINDOW_BUSY');continue;}
  s.pending.push({...p,symbol:r.symbol,observedAt:now,key:[r.group??'UNKNOWN',p.d===1?'LONG':'SHORT'].join('/')});
 }
 // Keep the original A/B/C study and portfolio untouched.
 try{s.early=stepEarlyComparison(s.early,rows,slot,now);if(JSON.stringify(s.early).length>95000)s.early={...s.early,recent:[]};}catch{s.earlyError='EARLY_COMPARISON_ERROR';}
 s.slot=slot;return s;
}
export function chochComparisonView(s){
 if(s?.policy!==POLICY)return null;
 return {policy:POLICY,since:s.since,slot:s.slot,cycles:s.cycles,missingCycles:s.missingCycles,pending:s.pending.length,reasons:s.reasons,earlyComparison:earlyComparisonView(s.early),earlyError:s.earlyError??null,cohorts:Object.entries(s.cohorts).map(([key,z])=>({key,arms:Object.entries(z).map(([arm,q])=>({arm,expected:q.expected,measured:q.measured,missing:q.missing,unknown:q.unknown,entered:q.entered,skipped:q.skipped,positive:q.positive,meanNetBps:q.entered?q.sum/q.entered:null,meanStressBps:q.entered?q.stress/q.entered:null,meanPerOpportunityBps:q.measured?q.sum/q.measured:null,meanMaeBps:q.entered?q.mae/q.entered:null,meanMfeBps:q.entered?q.mfe/q.entered:null,pairedA:q.pairedA,meanLiftPerPairedOpportunityBps:q.pairedA?q.liftA/q.pairedA:null}))})),recent:s.recent,notTrade:true,automaticPromotion:false,notes:'New causal CHoCH candidates only; same 3/5m trigger, next observed future open and 15m close, no SL/TP or actual fills. A requires fresh aligned FIB 1H/4H, B ignores FIB, C requires executed pressure 55/45%, volume >=1.2x previous five trigger-frame bars and 5m ATR proxy >= 26bps + full spread. Unknown is not a skip. Skipped opportunities contribute zero, not wins. Stress adds 10bps. No real orders.'};
}
