// #299 research only. Same candles, unchanged phone gate, opt-in 4 vs 12 lookback.
// No push, no orders, no production settings. Historic quote/spread modeled.
import {breakoutDiagnostic,summarizeRsiComparison} from './bingx-rsi-research.mjs';
const M=60000,F=5*M,HOLD=15*M,COST=20,START=1796772000000;
const dOf=x=>x==='LONG'?1:x==='SHORT'?-1:0;
const finite=x=>Number.isFinite(x);
export function retestEntry(seed,byFive,end){
 const {t,d,level}=seed;
 for(let j=1;j<=2;j++){
  const close=t+j*F;if(close>end)return {state:'PENDING_RETURN'};
  const b=byFive.get(close-F);if(!b)return {state:'MISSING_RETURN_CANDLE'};
  if(d*(b.c-level)<=0)return {state:'CANCEL_BACK_IN_RANGE',at:close};
  if(b.l<=level&&b.h>=level)return {state:'ENTRY',at:close};
 }
 return {state:'CANCEL_NO_RETURN',at:t+2*F};
}
function summarize(rows){
 const a=rows.filter(x=>x.state==='COMPLETE').sort((a,b)=>a.exit-b.exit),n=a.length;let sum=0,peak=0,dd=0;
 for(const x of a){sum+=x.netBps;peak=Math.max(peak,sum);dd=Math.max(dd,peak-sum);}
 const count=k=>rows.filter(x=>x.state===k).length;
 return {scenarios:rows.length,completed:n,positive:a.filter(x=>x.netBps>0).length,false:a.filter(x=>x.netBps<=0).length,late:a.filter(x=>x.late).length,meanNetBps:n?sum/n:null,sumNetBps:sum,drawdownBps:n?dd:null,cancelled:count('CANCEL_BACK_IN_RANGE')+count('CANCEL_NO_RETURN'),backInRange:count('CANCEL_BACK_IN_RANGE'),noReturn:count('CANCEL_NO_RETURN'),pending:rows.filter(x=>x.state.startsWith('PENDING')).length,missing:rows.filter(x=>x.state.startsWith('MISSING')).length};
}
export function matchMarks(A,B,byFive,end){
 const used=new Set(),pairs=[],extra=[],pending=[];
 for(const b of B){
  const valid=a=>{if(used.has(a.t)||a.d!==b.d||a.t<b.t||a.t>b.t+30*M)return false;
   for(let t=b.t+F;t<=a.t;t+=F){const x=byFive.get(t-F);if(!x||b.d*(x.c-b.level)<=0)return false;}return true;};
  const exact=A.find(a=>a.t===b.t&&valid(a)),later=exact??A.find(valid);
  if(later){used.add(later.t);pairs.push({candidate:b.t,baseline:later.t,d:b.d,leadMinutes:(later.t-b.t)/M,sameLevel:later.level===b.level});}
  else if(b.t+30*M>end)pending.push(b);else extra.push(b);
 }
 return {pairs,extra,pending,baselineOnly:A.filter(a=>!used.has(a.t))};
}
export async function runBreakout({symbol,s,end,start=START,get,normalizeCandles,toModel,tailAt,radar,confirmAnalysis}){
 if(!Number.isSafeInteger(start)||start%F||start<START||!Number.isSafeInteger(end)||end%F||end<=start||end>Date.now()||end-start>10*60*M)throw Error('INVALID_WINDOW');
 const frames={};for(const [n,limit] of [['1m',1000],['5m',250],['15m',150]])frames[n]=normalizeCandles(await get('v3/quote/klines',{symbol:s,interval:n,limit,endTime:end}),n,end).bars;
 const five=frames['5m'],one=frames['1m'],fifteen=frames['15m'],bm=new Map(five.map(b=>[b.t,b])),mm=new Map(one.map(b=>[b.t,b]));
 if(one.at(-1)?.t+M!==end||five.at(-1)?.t+F!==end)throw Error('FROZEN_END_MISMATCH');
 const marks={A:[],B:[]},qualified={A:[],B:[]},stages=[],missing=[],rsiSeeds=[],rsiStages={};
 for(let t=start+F;t<=end;t+=F){
  const f=toModel(tailAt(five,5,t).slice(-124),5),h=toModel(tailAt(fifteen,15,t).slice(-124),15),last=f.at(-1),minute=mm.get(t-M);
  if(f.length!==124||h.length!==124||!minute||Math.abs(last.close-minute.c)>Math.max(1e-10,last.close*1e-7)){missing.push(t);continue;}
  const price=last.close,book={bid:price*.9998,ask:price*1.0002},diagnostic=breakoutDiagnostic(f,h),row={t,diagnostic};rsiStages[diagnostic.stage]=(rsiStages[diagnostic.stage]??0)+1;if(diagnostic.d&&diagnostic.trend&&diagnostic.emaOk)rsiSeeds.push({t,d:diagnostic.d,rsiOk:diagnostic.rsiOk,rsi:diagnostic.rsi,level:diagnostic.d===1?diagnostic.upper:diagnostic.lower});
  for(const [k,n] of [['A',12],['B',4]]){
   const prev=f.slice(-n-1,-1),upper=Math.max(...prev.map(x=>x.high)),lower=Math.min(...prev.map(x=>x.low)),d=price>upper?1:price<lower?-1:0,level=d===1?upper:d===-1?lower:null;
   const a=radar.getAnalysis(f,h,price,t+1000,null,n),q=confirmAnalysis(symbol,a,book,t+1000),gate=q.gate==='NOT_DIRECTIONAL'?a.filterDiagnostic?.stage??q.gate:q.gate;
   row[k]={d,level,gate,qualified:q.gate==='PHONE_LONG_SHORT'};
   if(d){const seed={id:'BR-'+symbol+'-'+t+'-'+n,t,d,level,gate,price,notTrade:true};marks[k].push(seed);if(q.gate==='PHONE_LONG_SHORT'&&dOf(q.direction)===d)qualified[k].push(seed);}
  }
  stages.push(row);
 }
 const outcome=(seed,entry)=>{if(entry+HOLD>end)return {...seed,entry,state:'PENDING_OUTCOME'};
  const p=Array.from({length:15},(_,j)=>mm.get(entry+j*M));if(!p.every(Boolean))return {...seed,entry,state:'MISSING_OUTCOME'};
  const e=p[0].o,prior=mm.get(entry-15*M),gross=10000*seed.d*(p.at(-1).c/e-1);
  return {...seed,entry,exit:entry+HOLD,entryPrice:e,exitPrice:p.at(-1).c,netBps:gross-COST,late:prior?10000*seed.d*(e/prior.o-1)>=50:null,state:'COMPLETE'};};
 const evaluation={};for(const [label,sets] of [['raw',marks],['qualified',qualified]]){evaluation[label]={};
  for(const k of ['A','B']){const immediate=sets[k].map(s=>outcome(s,s.t));const retest=sets[k].map(s=>{const r=retestEntry(s,bm,end);return r.state==='ENTRY'?outcome({...s,retestAt:r.at},r.at):{...s,...r};});
   evaluation[label][k]={immediate:summarize(immediate),retest:summarize(retest),immediateRows:immediate,retestRows:retest};}
  evaluation[label].matching=matchMarks(sets.A,sets.B,bm,end);
  // Marks on the same closed candle that are absent from baseline, separately from episode matching.
  evaluation[label].candidateOnly=evaluation[label].B.immediateRows.filter(b=>!sets.A.some(a=>a.t===b.t&&a.d===b.d));
 }
 const rsiRows=rsiSeeds.map(s=>{const x=outcome(s,s.t+M);if(x.state!=='COMPLETE')return x;const p=Array.from({length:15},(_,j)=>mm.get(x.entry+j*M));return {...x,adverseBps:Math.max(0,...p.map(b=>-10000*s.d*((s.d===1?b.l:b.h)/x.entryPrice-1)))+COST}});return {symbol,startExclusive:start,end,checks:stages.length,missing,stages,marks,qualified,evaluation,rsiDiagnostic:{stages:rsiStages,comparison:summarizeRsiComparison(rsiRows),rows:rsiRows},method:{baseline:12,candidate:4,onlyChanged:'breakout bounds (also used by unchanged extension check)',entry:'opening of next 1m candle at confirmation close, zero modeled latency',holdMinutes:15,costBps:20,quote:'historical close and assumed 4bps spread, no actual historic quote',late:'preceding 15m directional move >=50bps',false:'nonpositive net after fixed hold',match:'same symbol/direction within 30min, candidate level not invalidated in between; unmatched recent marks pending',retest:'within next two closed 5m candles; touch and strict directional close, close on/back across level cancels',raw:'geometric detection only, not qualified',signalPermission:false,marketPush:false,ordersSent:0}};
}
