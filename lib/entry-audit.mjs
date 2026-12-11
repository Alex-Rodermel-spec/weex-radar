// #312: prospective paired pressure ablation and cost sensitivity; read-only
// relative to #311. Same frozen next-open / 15-minute close for each arm.
// No orders, alerts, selection or extra market requests.
import {consolidateMaster} from './master-quality.mjs';
import {unifiedRoutes} from './unified-entry-policy.mjs';
import {entryReasons} from './auto-trader-72h.mjs';
const M=60000,H=15,MAX_PENDING=300,MAX_AGE=72*60*M;
export const AUDIT_POLICY='weex-entry-audit-v1';
export const ARMS=['STRICT','WITHOUT_FLOW','WITHOUT_PRESSURE','WITHOUT_BOTH','SAFE_BASE'];
const positive=x=>Number.isFinite(x)&&x>0;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(positive)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
export function pressureArms(p){
 const a=p.arms??{},s=p.receiptSources??[],safe=p.session===true&&!p.receiptConflict&&!p.newsConflict;
 const receipt=s.length>0&&(s.includes('RADAR')||a.RECEIPTS===true),strong=!!(a.STRUCTURE_PRESSURE||a.RETEST||receipt),raw=!!(p.structureNoPressure||p.retestNoPressure||receipt),strict=unifiedRoutes(p);
 return {STRICT:strict.BALANCED||strict.ALL_THREE,WITHOUT_FLOW:safe&&(strong||strict.ALL_THREE),WITHOUT_PRESSURE:safe&&(raw&&a.FLOW===true||strict.ALL_THREE),WITHOUT_BOTH:safe&&(raw||strict.ALL_THREE),SAFE_BASE:safe};
}
const blank=()=>({n:0,net:0,stress:0,spreadStress:0,positive:0,mae:0});
function add(m,gross,mae,cost){m.n++;m.net+=gross-26;m.stress+=gross-36;m.spreadStress+=gross-cost;m.positive+=Number(gross>26);m.mae+=mae;}
function result(p,row){const map=new Map();for(const b of row?.closedBars??[])map.set(b.t,map.has(b.t)?null:b);const bars=Array.from({length:H},(_,i)=>map.get(p.first+i*M));if(!bars.every((b,i)=>valid(b,p.first+i*M)))return null;const entry=bars[0].o;return {gross:10000*p.d*(bars.at(-1).c/entry-1),mae:Math.max(0,...bars.map(b=>-10000*p.d*((p.d===1?b.l:b.h)/entry-1)))};}
export function stepEntryAudit(prior,inputs,rows,slot,now){
 if(prior?.policy===AUDIT_POLICY&&prior.slot>=slot)return prior;
 const s=prior?.policy===AUDIT_POLICY?structuredClone(prior):{policy:AUDIT_POLICY,since:slot,slot:slot-M,lastInput:-1,expected:0,measured:0,missing:0,overflow:0,pending:[],lastSymbol:{},cohorts:{},news:{WITH_CONTEXT:blank(),WITHOUT_CONTEXT:blank()}};
 const by=new Map(rows.map(r=>[r.symbol,r])),pending=[];
 for(const p of s.pending){
  if(slot<p.first+H*M){pending.push(p);continue;}
  const v=result(p,by.get(p.symbol));
  if(!v&&slot<p.first+(H+3)*M){pending.push(p);continue;}
  if(!v){s.missing++;continue;}
  s.measured++;const c=s.cohorts[p.key];
  c.measured++;for(const k of ARMS)if(p.arms[k])add(c.arms[k],v.gross,v.mae,p.cost);
  if(p.arms.SAFE_BASE)add(s.news[p.news?'WITH_CONTEXT':'WITHOUT_CONTEXT'],v.gross,v.mae,p.cost);
 }
 s.pending=pending;
 for(const i of (inputs??[]).filter(Boolean).sort((a,b)=>a.slot-b.slot)){
  if(!Number.isSafeInteger(i.slot)||i.slot<=s.lastInput||i.slot<s.since||i.slot>slot||i.observedAt>now||slot-i.slot>2*M)continue;
  s.lastInput=i.slot;
  for(const p of consolidateMaster(i).anchors){
   const row=by.get(p.symbol),reasons=entryReasons(p,row,slot,now,Number.MAX_SAFE_INTEGER);
   // Identical data freshness, timing, spread and session restrictions; ablate ONLY signal evidence.
   if(reasons.some(k=>['ENTRY_TIME','END_WINDOW','ROW_SESSION','SPREAD_OR_BOOK','ROW_STALE'].includes(k))||!pressureArms(p).SAFE_BASE||p.observedAt-(s.lastSymbol[p.symbol]??-Infinity)<30*M)continue;
   if(s.pending.length>=MAX_PENDING){s.overflow++;continue;}
   const key=p.group+'_'+(p.d===1?'LONG':'SHORT');
   const c=s.cohorts[key]??={expected:0,measured:0,arms:Object.fromEntries(ARMS.map(k=>[k,blank()]))};
   c.expected++;s.expected++;s.lastSymbol[p.symbol]=p.observedAt;
   s.pending.push({key,symbol:p.symbol,d:p.d,first:p.first,arms:pressureArms(p),news:(p.discoveryIds?.length??0)>0,cost:Math.max(26,22+row.book.spreadBps)+10});
  }
 }
 s.slot=slot;return s;
}
const metrics=m=>({n:m.n,meanNetBps:m.n?m.net/m.n:null,meanStressBps:m.n?m.stress/m.n:null,meanSpreadStressBps:m.n?m.spreadStress/m.n:null,positivePct:m.n?100*m.positive/m.n:null,meanMaeBps:m.n?m.mae/m.n:null});
export function entryAuditSummary(s){
 if(!s)return null;
 return {policy:s.policy,since:s.since,slot:s.slot,expected:s.expected,measured:s.measured,missing:s.missing,pending:s.pending.length,overflow:s.overflow,cohorts:Object.entries(s.cohorts).map(([key,c])=>({key,expected:c.expected,measured:c.measured,arms:ARMS.map(k=>({arm:k,...metrics(c.arms[k])}))})),news:Object.entries(s.news).map(([key,v])=>({key,...metrics(v)})),costModel:'26 bps fixed / 36 bps stress / observed spread cost proxy plus 10 bps; not verified fees or funding',newsModel:'Context known before entry; association only, not news causation',notTrade:true,ordersSent:0};
}
// Read-only aggregate analysis of actual closed virtual trades, recomputed from
// the immutable trial history. No automatic changes to trial or trading gates.
export function tradeReview(trial){
 if(!trial?.accounts)return null;
 const groups={};let closed=0,net=0,cost=0;
 for(const a of trial.accounts)for(const h of a.history??[]){
  if(!Number.isFinite(h.netEur))continue;
  closed++;net+=h.netEur;cost+=h.modeledCostEur??0;
  const k=[a.leverage,h.direction,h.route,h.reason].join('/');
  const g=groups[k]??={n:0,net:0,wins:0,modeledCost:0};
  g.n++;g.net+=h.netEur;g.wins+=Number(h.netEur>0);g.modeledCost+=h.modeledCostEur??0;
 }
 return {state:closed?'ANALYZING':'NO_CLOSED_TRADES',closed,net,cost,groups:Object.entries(groups).map(([key,v])=>({key,...v})),notIndependentAcrossLeverage:true,automaticPromotion:false};
}
