// Read-only descriptive ranking of the active WEEX universe.
// Forecast notices and executed paper paths are distinct cohorts.
import {MEMORY_SYMBOLS,memoryGroup} from '../memory-universe.mjs';
import {ledger372} from './financial-reporting-372.mjs';
export const RANKING394='weex-instrument-ranking-394-v1';
export const HORIZONS394=Object.freeze([1,5,10,15,20,30]);
const M=60000,DAY=1440*M,MIN_SAMPLE=20,MIN_DAYS=3,MIN_COVERAGE=.8;
const dirs=['LONG','SHORT'],active=new Set(MEMORY_SYMBOLS),finite=Number.isFinite,int=Number.isSafeInteger;
const flags={notTrade:true,ordersSent:0,automaticPromotion:false,changesLiveSignals:false,actualCostsVerified:false,fundingVerified:false,marketProfitProven:false};
const fx=x=>finite(x)?Math.round(x*100)/100:null;
const day=t=>Math.floor(t/DAY);
const ratio=(x,n)=>n?x/n:null;
// Descriptive Wilson score for sorting, NOT independent statistical confidence:
// forecasts may overlap, markets correlate and comparisons are multiple.
export function wilsonSort394(good,n){
 if(!int(good)||!int(n)||n<=0||good<0||good>n)return null;
 const z=1.96,p=good/n,k=z*z;
 return (p+k/(2*n)-z*Math.sqrt(p*(1-p)/n+k/(4*n*n)))/(1+k/n);
}
const groupMap=f=>Object.fromEntries(MEMORY_SYMBOLS.map(s=>[s,Object.fromEntries(dirs.map(d=>[d,f()]))]));
const horizonSeed=()=>({published:0,observed:0,favorable:0,adverse:0,flat:0,pending:0,missing:0,sum:0,days:new Set()});
const forecastSeed=()=>Object.fromEntries(HORIZONS394.map(h=>[h,horizonSeed()]));
const paperSeed=()=>({n:0,directionObserved:0,directionCorrect:0,wins:0,netUSD:0,costUSD:0,netBps:0,stressBps:0,stressN:0,gains:0,losses:0,days:new Set()});
function finishForecast(z){
 const mature=z.observed+z.missing,coverage=ratio(z.observed,mature);
 const adequate=z.observed>=MIN_SAMPLE&&z.days.size>=MIN_DAYS&&coverage>=MIN_COVERAGE;
 return {published:z.published,observed:z.observed,favorable:z.favorable,adverse:z.adverse,flat:z.flat,pending:z.pending,missing:z.missing,days:z.days.size,
  coveragePct:coverage===null?null:fx(coverage*100),favorablePct:z.observed?fx(100*z.favorable/z.observed):null,meanSignedBps:z.observed?fx(z.sum/z.observed):null,
  sortScore:adequate?wilsonSort394(z.favorable,z.observed):null,sample:adequate?'DESCRIPTIVE_SAMPLE':z.observed?'INSUFFICIENT_SAMPLE':'NO_OBSERVATIONS'};
}
function finishPaper(z){
 const adequate=z.n>=MIN_SAMPLE&&z.days.size>=MIN_DAYS&&z.stressN===z.n&&z.directionObserved===z.n;
 return {n:z.n,wins:z.wins,days:z.days.size,directionObserved:z.directionObserved,directionCorrect:z.directionCorrect,
  favorablePct:z.directionObserved?fx(100*z.directionCorrect/z.directionObserved):null,winPct:z.n?fx(100*z.wins/z.n):null,
  netUSD:fx(z.netUSD),modeledCostUSD:fx(z.costUSD),meanNetBps:z.n?fx(z.netBps/z.n):null,
  meanStressBps:z.n&&z.stressN===z.n?fx(z.stressBps/z.n):null,
  // Equal-notional profit factor; NOT the varying-size account PF.
  normalizedProfitFactor:z.losses>0?fx(z.gains/z.losses):null,
  sortScore:adequate?z.stressBps/z.n:null,sample:adequate?'DESCRIPTIVE_SAMPLE':z.n?'INSUFFICIENT_SAMPLE':'NO_OBSERVATIONS'};
}
export function forecastRanking394(rows,now){
 if(!int(now)||!Array.isArray(rows)||rows.length>5000)return null;
 const by=groupMap(forecastSeed),unique=new Map(),conflicts=new Set();let invalid=0,retired=0,from=null,to=null;
 for(const r of rows){
  if(r?.symbol==='JPYUSDT'){retired++;continue;}
  if(!active.has(r?.symbol)||!dirs.includes(r.direction)||typeof r.id!=='string'||!/^[a-f0-9]{32}$/.test(r.id)||!int(r.sentAt)||r.sentAt<=now-90*DAY||r.sentAt>now||!r.windows){invalid++;continue;}
  // A conflicting duplicate is excluded completely, never double counted.
  if(unique.has(r.id)){
   const prev=unique.get(r.id);
   if(JSON.stringify([prev.symbol,prev.direction,prev.sentAt,HORIZONS394.map(h=>prev.windows[h])])!==JSON.stringify([r.symbol,r.direction,r.sentAt,HORIZONS394.map(h=>r.windows[h])]))conflicts.add(r.id);
   continue;
  }
  unique.set(r.id,r);
 }
 for(const [id,r] of unique){
  if(conflicts.has(id))continue;
  from=from===null?r.sentAt:Math.min(from,r.sentAt);to=to===null?r.sentAt:Math.max(to,r.sentAt);
  const start=Math.ceil((r.sentAt+1)/M)*M;
  for(const h of HORIZONS394){
   const z=by[r.symbol][r.direction][h],w=r.windows[h];z.published++;
   // Matches forecast-journal's first full minute AFTER publication.
   if(start+h*M>now-1000){z.pending++;continue;}
   if(w?.status!=='OBSERVED'||!finite(w.moveBps)||Math.abs(w.moveBps)>1e6){z.missing++;continue;}
   z.observed++;z.sum+=w.moveBps;z.days.add(day(r.sentAt));if(w.moveBps>0)z.favorable++;else if(w.moveBps<0)z.adverse++;else z.flat++;
  }
 }
 return {state:'DESCRIPTIVE_ONLY',scope:'PUBLISHED_FORECAST_ONLY',from,to,records:unique.size-conflicts.size,invalid,retired,conflictingIds:conflicts.size,horizons:HORIZONS394,unmeasuredHorizons:[60,120,240],
  markets:Object.fromEntries(MEMORY_SYMBOLS.map(s=>[s,Object.fromEntries(dirs.map(d=>[d,Object.fromEntries(HORIZONS394.map(h=>[h,finishForecast(by[s][d][h])]))]))]))};
}
export function paperRanking394(p){
 const l=ledger372(p);
 if(!l)return null;
 const by=groupMap(paperSeed),raw=new Map(p.history.map(t=>[t.id,t]));let activeTrades=0,retired=0;
 for(const t of l.records){
  if(!active.has(t.symbol)){retired++;continue;}
  const z=by[t.symbol][t.direction],r=raw.get(t.id),d=t.direction==='LONG'?1:-1;
  z.n++;activeTrades++;z.wins+=Number(t.net>0);z.netUSD+=t.net;z.costUSD+=t.cost;
  const bps=t.net/t.notional*10000;z.netBps+=bps;z.gains+=Math.max(0,bps);z.losses+=Math.max(0,-bps);
  if(finite(t.stress)){z.stressN++;z.stressBps+=t.stress/t.notional*10000;}
  if(finite(r.entryPrice)&&r.entryPrice>0&&finite(r.exitPrice)&&r.exitPrice>0){z.directionObserved++;z.directionCorrect+=Number(d*(r.exitPrice-r.entryPrice)>0);}
  z.days.add(day(t.exitAt));
 }
 return {state:'DESCRIPTIVE_ONLY',scope:'CLOSED_PAPER_347_BEFORE_UNKNOWN_FUNDING',from:l.start,to:l.asOf,records:l.records.length,activeTrades,retired,missingCycles:l.missingCycles,
  fundingVerified:false,actualCostsVerified:false,activeNetUSD:fx(l.records.filter(t=>active.has(t.symbol)).reduce((acc,t)=>acc+t.net,0)),markets:Object.fromEntries(MEMORY_SYMBOLS.map(s=>[s,Object.fromEntries(dirs.map(d=>[d,finishPaper(by[s][d])]))]))};
}
export function instrumentRanking394({batch,journal,now}){
 let paper=null,forecast=null;
 try{if(batch&&int(batch.slot)&&batch.slot<=now&&now-batch.slot<=4*M&&int(batch.completedAt)&&batch.completedAt<=now&&now-batch.completedAt<=3*M&&batch.unifiedPilot?.slot===batch.slot)paper=paperRanking394(batch.unifiedPilot);}catch{/* Must not block other source. */}
 try{if(journal?.exists===true)forecast=forecastRanking394(journal.forecastRows,now);}catch{/* Independent source. */}
 return {policy:RANKING394,state:paper&&forecast?'DESCRIPTIVE_ONLY':paper||forecast?'PARTIAL':'UNAVAILABLE',generatedAt:now,universe:MEMORY_SYMBOLS.map(symbol=>({symbol,group:memoryGroup(symbol)})),configured:MEMORY_SYMBOLS.length,
  minimumSample:{observed:MIN_SAMPLE,utcDays:MIN_DAYS,forecastMatureCoverage:MIN_COVERAGE},forecast,paper,...flags,
  notes:['Published forecasts are not all candidates. Positive signed moves are direction hits, not executable profit.','Paper includes historical policy regimes, varying sizes and early exits; no fixed horizon or independent holdout. Funding/fills/liquidation unverified.','Wilson sort is a descriptive heuristic, not statistical proof. No automatic selection or strategy changes.']};
}
