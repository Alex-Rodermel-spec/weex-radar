// Integrated observer: consume the existing WEEX minute snapshot, cost reference
// and canonical candidates. No orders, wallet, new scheduler or automatic selection.
import {MEMORY_GROUPS} from '../memory-universe.mjs';
const M=60000,DAY=1440*M;
export const HEDGE_POLICY='weex-funding-hedge-research-v1';
const H=[30,120],CRYPTO=new Set(MEMORY_GROUPS.CRYPTO),BTC='BTCUSDT',SPOT=['BTCUSDT','ETHUSDT'];
const pos=x=>Number.isFinite(x)&&x>0;
const number=x=>(typeof x==='number'||typeof x==='string'&&x.trim()!=='')&&Number.isFinite(Number(x))?Number(x):null;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
function bars(row){const m=new Map();for(const b of row?.closedBars??[])if(Number.isSafeInteger(b.t))m.set(b.t,m.has(b.t)?null:b);return m;}
const path=(map,t,n)=>{const a=Array.from({length:n},(_,i)=>map.get(t+i*M));return a.every((b,i)=>valid(b,t+i*M))?a:null;};
export function fundingWindow(reference,symbol,d,first,end,now){
 const f=reference?.funding?.[symbol];
 if(reference?.fundingState!=='FETCHED'||![1,-1].includes(d)||!Number.isSafeInteger(first)||!Number.isSafeInteger(end)||end<=first||!Number.isFinite(f?.at)||f.at>now||now-f.at>20*M||!Number.isSafeInteger(f.next)||f.next<=now||!Number.isFinite(f.forecast)||Math.abs(f.forecast)>.05||!Number.isFinite(f.intervalMinutes)||f.intervalMinutes<1||f.intervalMinutes>1440)return {state:'UNKNOWN',forecastBps:null};
 if(f.next<=first)return {state:'PRE_ENTRY_SETTLEMENT_UNKNOWN',forecastBps:null,next:f.next};
 if(f.next>end)return {state:'NO_SCHEDULED_SETTLEMENT',forecastBps:0,next:f.next,verified:false};
 // At an entry or exit boundary exposure cannot be inferred. Forecast is not payment.
 if(f.next===end)return {state:'BOUNDARY_UNKNOWN',forecastBps:null,next:f.next};
 return {state:f.next+f.intervalMinutes*M<=end?'MULTIPLE_SETTLEMENTS_UNKNOWN':'NEXT_FORECAST_ONLY',forecastBps:-d*f.forecast*10000,next:f.next,verified:false};
}
export function candidateFunding(timing,reference,slot,now){
 return (timing?.pending??[]).filter(p=>p?.observedAt>=slot&&p.observedAt<=now&&p.first>now&&[1,-1].includes(p.d)).slice(0,30).map(p=>({
  id:p.id,symbol:p.symbol,direction:p.d===1?'LONG':'SHORT',plannedAt:p.first,
  horizons:Object.fromEntries(H.map(h=>{const f=fundingWindow(reference,p.symbol,p.d,p.first,p.first+h*M,now);
   const reward=Number.isFinite(p.plan?.rewardBps)?p.plan.rewardBps:null,risk=Number.isFinite(p.plan?.riskBps)?p.plan.riskBps:null;
   // Conservative diagnostic only: never credit predicted positive income
   // toward entry economics; unknown/multiple => no adjusted reward.
   const adjusted=f.state==='NO_SCHEDULED_SETTLEMENT'||f.state==='NEXT_FORECAST_ONLY'?reward===null?null:reward+Math.min(0,f.forecastBps):null;
   const adverseRisk=risk!==null&&adjusted!==null?risk-Math.min(0,f.forecastBps):null;
   return [h,{...f,adjustedRewardBps:adjusted,adjustedRiskBps:adverseRisk,adjustedRR:adjusted!==null&&adverseRisk>0?adjusted/adverseRisk:null}];})),
  notTrade:true,changesSignal:false
 }));
}
// Fit beta on the earlier synchronized 100 one-minute returns; score the next
// 20 closed returns using only the fitted coefficients. No future prices.
export function pairSignal(base,alt,slot){
 const a=path(bars(base),slot-121*M,121),b=path(bars(alt),slot-121*M,121);
 if(!a||!b)return null;
 const x=a.slice(1).map((v,i)=>Math.log(v.c/a[i].c)),y=b.slice(1).map((v,i)=>Math.log(v.c/b[i].c));
 if(![...x,...y].every(Number.isFinite))return null;
 const avg=xs=>xs.reduce((s,v)=>s+v,0)/xs.length,xt=x.slice(0,100),yt=y.slice(0,100),mx=avg(xt),my=avg(yt);
 const vx=avg(xt.map(v=>(v-mx)**2)),vy=avg(yt.map(v=>(v-my)**2)),cov=avg(xt.map((v,i)=>(v-mx)*(yt[i]-my)));
 if(vx<1e-12||vy<1e-12)return null;
 const beta=cov/vx,corr=cov/Math.sqrt(vx*vy);if(beta<.5||beta>4||corr<.8)return null;
 const alpha=my-beta*mx,res=xt.map((v,i)=>yt[i]-alpha-beta*v),sd=Math.sqrt(avg(res.map(v=>v*v)));
 if(sd<1e-6)return null;
 const z=y.slice(100).reduce((s,v,i)=>s+v-alpha-beta*x[i+100],0)/(sd*Math.sqrt(20));
 return Number.isFinite(z)&&Math.abs(z)>=1.5?{symbol:alt.symbol,beta,corr,z,btcSide:z>0?1:-1}:null;
}
function costBps(row,reference,now){
 const c=reference?.contracts?.[row?.symbol],b=row?.book;
 if(reference?.contractState!=='FETCHED'||!Number.isFinite(c?.at)||c.at>now||now-c.at>120*M||!Number.isFinite(c.apiTaker)||c.apiTaker<0||c.apiTaker>.05||!Number.isFinite(b?.receivedAt)||b.receivedAt>now||now-b.receivedAt>30_000||!Number.isFinite(b.spreadBps)||b.spreadBps<0||b.spreadBps>20)return null;
 return 2*c.apiTaker*10000+b.spreadBps+5; // explicit modeled slippage allowance
}
function pairSeed(rows,reference,slot,now){
 const base=rows.find(r=>r.symbol===BTC),baseCost=costBps(base,reference,now);if(baseCost===null)return null;
 const first=(Math.floor(now/M)+1)*M,end=first+120*M;
 const candidates=[];
 for(const a of rows){if(a.symbol===BTC||!CRYPTO.has(a.symbol))continue;const altCost=costBps(a,reference,now);if(altCost===null)continue;const p=pairSignal(base,a,slot);if(!p)continue;
  // Do not market the before-funding PnL as net if a settlement is already
  // scheduled in this window. Future schedule changes remain possible.
  if(fundingWindow(reference,BTC,p.btcSide,first,end,now).state!=='NO_SCHEDULED_SETTLEMENT'||fundingWindow(reference,a.symbol,-p.btcSide,first,end,now).state!=='NO_SCHEDULED_SETTLEMENT')continue;
  candidates.push({...p,first,observedAt:now,baseCost,altCost});}
 return candidates.sort((a,b)=>Math.abs(b.z)-Math.abs(a.z)||a.symbol.localeCompare(b.symbol))[0]??null;
}
export function measurePair(p,rows,h,slot){
 if(!H.includes(h)||slot<p.first+h*M||![1,-1].includes(p.btcSide)||!pos(p.beta)||![p.baseCost,p.altCost].every(x=>Number.isFinite(x)&&x>=0))return null;
 const a=path(bars(rows.find(r=>r.symbol===BTC)),p.first,h),b=path(bars(rows.find(r=>r.symbol===p.symbol)),p.first,h);if(!a||!b)return null;
 const side=p.btcSide,wb=p.beta/(1+p.beta),wa=1-wb;
 const at=(i,w1,w2)=>10000*side*(w1*(a[i].c/a[0].o-1)-w2*(b[i].c/b[0].o-1));
 const arms={BETA:[wb,wa],EQUAL:[.5,.5],BTC_ONLY:[1,0]};
 return Object.fromEntries(Object.entries(arms).map(([k,[w1,w2]])=>{const cost=w1*p.baseCost+w2*p.altCost,net=at(h-1,w1,w2)-cost;
  return [k,{netBeforeFundingBps:net,stressBeforeFundingBps:net-10,maeCloseBps:Math.max(0,...a.map((_,i)=>-at(i,w1,w2))),costBps:cost}];}));
}
// Only real public spot best bid/ask. It is not the previous Binance context.
export async function collectWeexSpotQuotes(clock=Date.now,fetchImpl=fetch){
 const started=clock(),url='https://api-spot.weex.com/api/v3/market/ticker/bookTicker?symbols=BTCUSDT,ETHUSDT';
 const r=await fetchImpl(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(2000),headers:{Accept:'application/json'}});
 if(!r.ok||Number(r.headers?.get?.('content-length')||0)>20000||!r.body?.getReader)throw Error('SPOT_HTTP_OR_SIZE');
 const reader=r.body.getReader(),parts=[];let size=0;try{while(true){const x=await reader.read();if(x.done)break;size+=x.value.length;if(size>20000){await reader.cancel();throw Error('SPOT_SIZE');}parts.push(Buffer.from(x.value));}}finally{reader.releaseLock();}
 const at=clock();if(at-started>2000)throw Error('SPOT_STALE');const raw=JSON.parse(Buffer.concat(parts).toString('utf8')),list=raw?.data??raw;
 if(!Array.isArray(list))throw Error('SPOT_SCHEMA');
 return list.filter(x=>SPOT.includes(x?.symbol)).map(x=>({symbol:x.symbol,at,bid:number(x.bidPrice),ask:number(x.askPrice),bidQty:number(x.bidQty),askQty:number(x.askQty)})).filter(x=>pos(x.bid)&&pos(x.ask)&&x.ask>x.bid&&pos(x.bidQty)&&pos(x.askQty));
}
export function carryDiagnostics(quotes,rows,reference,now){
 const out=[];for(const q of quotes??[]){const row=rows.find(r=>r.symbol===q.symbol),b=row?.book,f=reference?.funding?.[q.symbol];
  if(!b||!pos(b.mid)||!Number.isFinite(b.spreadBps)||b.spreadBps<0||!Number.isFinite(q.at)||q.at>now||now-q.at>5000||Math.abs(q.at-b.receivedAt)>5000||!pos(q.ask)||!pos(q.bid)||q.ask<=q.bid)continue;
  if(fundingWindow(reference,q.symbol,-1,now,now+M,now).state==='UNKNOWN'||!Number.isFinite(f?.forecast)||!pos(f?.intervalMinutes))continue;
  const futureBid=b.mid*(1-b.spreadBps/20000);
  out.push({symbol:q.symbol,spotAsk:q.ask,approxFutureBid:futureBid,basisBps:10000*(futureBid/q.ask-1),forecastShortFundingBps:f.forecast*10000,illustrativeAprOnNotional:100*f.forecast*365*1440/f.intervalMinutes,nextFundingAt:f.next,spotFees:'UNKNOWN',actualFunding:'UNVERIFIED',execution:'NOT_MODELED',eligible:false});
 }return out;
}
const stats=()=>({n:0,expected:0,missing:0,betaNet:0,equalNet:0,btcNet:0,betaStress:0,pairedBetaVsBTC:0,betaMae:0,btcMae:0});
export function stepFundingHedge(prior,{rows,costReference,canonicalTiming,slot,now,spotQuotes=null}){
 if(!Number.isSafeInteger(slot)||slot%M||!Number.isSafeInteger(now)||now<slot||now>=slot+M)return prior??null;
 if(prior?.policy===HEDGE_POLICY&&(prior.state==='STORAGE_PAUSED'||prior.slot>=slot))return prior;
 const s=prior?.policy===HEDGE_POLICY?structuredClone(prior):{policy:HEDGE_POLICY,since:slot,slot:slot-M,pending:null,cohorts:{TRAIN:{},HOLDOUT:{}},recent:[],skipped:0};
 s.slot=slot;s.candidateFunding=candidateFunding(canonicalTiming,costReference,slot,now);
 if(spotQuotes!==null){s.carry=carryDiagnostics(spotQuotes,rows,costReference,now);s.carryAt=now;}else if(!Number.isFinite(s.carryAt)||now-s.carryAt>20*M)s.carry=[];
 const cutoff=s.since+7*DAY,holdout=cutoff+120*M;
 if(s.pending){const p=s.pending;
  // Track schedule uncertainty, not inferred realized funding.
  for(const sym of [BTC,p.symbol]){const f=costReference?.funding?.[sym];if(!f||costReference?.fundingState!=='FETCHED'||!Number.isFinite(f.at)||f.at>now||now-f.at>20*M||!Number.isFinite(f.next)||f.next>=p.first&&f.next<=p.first+120*M)p.settlementUncertain=true;}
  for(const h of H){if(p.done.includes(h)||slot<p.first+h*M)continue;
   const k=(p.btcSide===1?'LONG':'SHORT')+'/'+h,z=s.cohorts[p.phase][k]??=stats(),v=measurePair(p,rows,h,slot);
   if(!v&&slot<p.first+(h+5)*M)continue;
   p.done.push(h);
   if(!v||p.settlementUncertain||p.phase==='TRAIN'&&now>cutoff){z.missing++;continue;}
   z.n++;z.betaNet+=v.BETA.netBeforeFundingBps;z.equalNet+=v.EQUAL.netBeforeFundingBps;z.btcNet+=v.BTC_ONLY.netBeforeFundingBps;z.betaStress+=v.BETA.stressBeforeFundingBps;z.pairedBetaVsBTC+=v.BETA.netBeforeFundingBps-v.BTC_ONLY.netBeforeFundingBps;z.betaMae+=v.BETA.maeCloseBps;z.btcMae+=v.BTC_ONLY.maeCloseBps;
   s.recent.push({phase:p.phase,at:p.first,symbol:p.symbol,side:p.btcSide,beta:p.beta,h,...v});s.recent=s.recent.slice(-20);
  }
  if(p.done.length===H.length)s.pending=null;
 }
 if(!s.pending&&slot%(15*M)===0){const phase=slot<cutoff?'TRAIN':slot>=holdout?'HOLDOUT':null,p=phase?pairSeed(rows,costReference,slot,now):null;
  if(p&&(phase==='HOLDOUT'||p.first+120*M<=cutoff)){s.pending={...p,phase,done:[],settlementUncertain:false};for(const h of H){const k=(p.btcSide===1?'LONG':'SHORT')+'/'+h,z=s.cohorts[phase][k]??=stats();z.expected++;}}
  else s.skipped++;
 }
 return s;
}
export function hedgeTrainSummary(s,slot){
 if(s?.policy!==HEDGE_POLICY||s.slot!==slot||slot>=s.since+7*DAY)return null;
 const rows=Object.entries(s.cohorts?.TRAIN??{}).filter(([k,v])=>/^(LONG|SHORT)\/(30|120)$/.test(k)&&v.n>0&&[v.betaNet,v.equalNet,v.btcNet,v.betaStress,v.pairedBetaVsBTC,v.betaMae,v.btcMae].every(Number.isFinite)).map(([k,v])=>[k,v.expected,v.n,v.missing,...[v.betaNet,v.equalNet,v.btcNet,v.betaStress,v.pairedBetaVsBTC,v.betaMae,v.btcMae].map(x=>Math.round(x*100)/100)]);
 return rows.length?{scope:'MATCHED_PAIR_BEFORE_FUNDING_ONLY',columns:['side/h','expected','n','missing','betaNet','equalNet','btcNet','betaStress','betaVsBTC','betaMaeClose','btcMaeClose'],rows}:null;
}
export function hedgeView(s,now){
 if(!s)return null;if(s.state==='STORAGE_PAUSED')return {policy:s.policy,state:s.state,priorSlot:s.priorSlot,notTrade:true,ordersSent:0,automaticPromotion:false};return {policy:s.policy,slot:s.slot,fresh:now-s.slot<=3*M,phase:s.slot<s.since+7*DAY?'TRAIN':s.slot<s.since+7*DAY+120*M?'EMBARGO':'HOLDOUT',candidateFunding:s.candidateFunding,carry:s.carry??[],carryAt:s.carryAt??null,carryFresh:Number.isFinite(s.carryAt)&&now-s.carryAt<=20*M,cohorts:s.cohorts,pending:s.pending?{symbol:s.pending.symbol,beta:s.pending.beta,first:s.pending.first}:null,skipped:s.skipped,notTrade:true,ordersSent:0,automaticPromotion:false,fundingVerified:false,actualFillsVerified:false};
}

// Existing lossless core remains authoritative even if the optional research
// cannot fit. Never silently restart a paused study from empty state.
export function packOptionalFundingHedge(core,saved,encode,onPause=()=>{}){
 if(!saved)return encode(core);
 try{return encode({...core,fundingHedge:saved});}
 catch{const marker={policy:HEDGE_POLICY,state:'STORAGE_PAUSED',priorSlot:saved.slot??saved.priorSlot??null};
  try{const result=encode({...core,fundingHedge:marker});onPause(marker);return result;}catch{const result=encode(core);onPause(null);return result;}
 }
}
