// Fixed shadow hypotheses, not a trade signal. All features use observed data only.
const M=60000, pos=x=>Number.isFinite(x)&&x>0, finite=Number.isFinite;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c)&&finite(b.v)&&b.v>=0&&finite(b.b)&&b.b>=0&&b.b<=b.v;
const sum=(a,k)=>a.reduce((s,b)=>s+b[k],0),bps=(a,b)=>10000*(a/b-1);
const avg=(a,k)=>sum(a,k)/a.length;
const flow=a=>sum(a,'v')>0?100*sum(a,'b')/sum(a,'v'):null;
const sign=x=>x>=10?1:x<=-10?-1:0;
export function acceleration(bars,at){
 const a=bars.slice(-4);
 if(a.length!==4||!a.every((b,i)=>valid(b,at-(4-i)*M)))return null;
 const prev=a.slice(0,3),last=a[3],base=avg(prev,'v'),buy=flow([last]),old=flow(prev);
 if(!pos(base)||buy===null||old===null)return null;
 const buyRate=last.b/60,sellRate=(last.v-last.b)/60,oldBuy=avg(prev,'b')/60,oldSell=(base-avg(prev,'b'))/60;
 return {at,buyRate,sellRate,buyRateChange:buyRate-oldBuy,sellRateChange:sellRate-oldSell,volumeRatio:last.v/base,deltaBuyPp:buy-old,buyShare:buy,priceMoveBps:bps(last.c,last.o),state:last.v/base>=1.2&&buy-old>=10?'BUY_ACCELERATION':last.v/base>=1.2&&buy-old<=-10?'SELL_ACCELERATION':last.v/base<=.7?'SLOWDOWN':'NO_ACCELERATION'};
}
export function elephant(previous,current,raw){
 const b=current?.book,p=previous?.book;
 if(!p||!b||previous.symbol!==current.symbol||current.at<=previous.at||current.at-previous.at>90000||b.lastUpdateId<p.lastUpdateId)return null;
 const result={at:b.receivedAt,bidShareChangePp:b.bidShare-p.bidShare,midMoveBps:bps(b.mid,p.mid)};
 for(const [key,side] of [['bidWall','bids'],['askWall','asks']]){
  const old=p[key],fresh=b[key],levels=raw?.[side];
  let tracked=null,state='NO_PREVIOUS_WALL';
  if(old&&Array.isArray(levels)&&levels.length){
   const prices=levels.map(x=>Number(x[0])),match=levels.find(x=>Number(x[0])===old.price);
   if(match&&pos(Number(match[1]))){tracked=Number(match[1]);state=tracked===old.size?'SAME_SIZE':tracked>old.size?'SIZE_INCREASE':'SIZE_DECREASE'}
   else if(prices.every(pos)&&old.price>=Math.min(...prices)&&old.price<=Math.max(...prices))state='LEVEL_NOT_VISIBLE_WITHIN_DEPTH';
   else state='OUTSIDE_OBSERVED_DEPTH';
  }
  result[key]={previous:old??null,current:fresh??null,trackedSize:tracked,state,largestChanged:!!old&&!!fresh&&old.price!==fresh.price};
 }
 return result; // No distinction between cancellation, fill or replacement inferred.
}
export function marketPhase(bars,at){
 const a=bars.slice(-30);
 if(a.length!==30||!a.every((b,i)=>valid(b,at-(30-i)*M)))return null;
 const old=a.slice(0,20),recent=a.slice(-10),last=a.slice(-5),pre=a.slice(-10,-5);
 const oldMove=bps(old.at(-1).c,old[0].o),move=bps(last.at(-1).c,last[0].o),priorMove=bps(pre.at(-1).c,pre[0].o);
 const width=x=>bps(Math.max(...x.map(b=>b.h)),Math.min(...x.map(b=>b.l)));
 const range=width(recent),reference=width(old),ratio=avg(last,'v')/avg(old,'v'),buy=flow(last);
 if(!pos(reference)||!finite(ratio)||buy===null)return null;
 const trend=sign(oldMove),direction=sign(move),pressure=buy>=55?1:buy<=45?-1:0;
 const priorHigh=Math.max(...old.map(b=>b.h)),priorLow=Math.min(...old.map(b=>b.l));
 const breakout=last.at(-1).c>priorHigh?1:last.at(-1).c<priorLow?-1:0;
 let phase='MIXED',bias=0;
 if(range/reference<=.45&&Math.abs(move)<10&&ratio<=1.2){phase='COMPRESSION';}
 else if(breakout&&direction===breakout&&ratio>=1.2){phase=trend&&trend!==direction?'REVERSAL_CANDIDATE':'IMPULSE';bias=direction;}
 else if(trend&&direction===-trend){phase='PULLBACK';bias=trend;}
 else if(trend&&direction===trend&&sign(priorMove)===-trend){phase='RECOVERY_CANDIDATE';bias=trend;}
 else if(trend&&direction===trend&&pressure===-trend&&ratio<=.8){phase='EXHAUSTION_CANDIDATE';bias=trend;}
 else if(trend&&direction===trend){phase='CONTINUATION';bias=trend;}
 return {at,phase,bias,trend,priceDirection:direction,pressure,moveBps:move,priorMoveBps:priorMove,volumeRatio:ratio,rangeRatio:range/reference,breakout};
}
export function megaCore(row,bars,previous,raw){
 const at=row.live.time,a=acceleration(bars,at),phase=marketPhase(bars,at),e=elephant(previous,row,raw);
 const base={policy:'memory-core-v1',at:row.at,acceleration:a,phase,elephant:e,decision:'NO_ENTRY',tradeReady:false,notTrade:true};
 if(!a||!phase||!e)return {...base,reason:'MISSING_MATCHED_HISTORY'};
 const d=phase.bias,book=row.book.bidShare>=60?1:row.book.bidShare<=40?-1:0,flowDir=a.state==='BUY_ACCELERATION'?1:a.state==='SELL_ACCELERATION'?-1:0;
 const move=sign(bps(row.live.close,row.live.open));
 const liveBuy=row.live.volume>0?100*row.live.takerBuyVolume/row.live.volume:NaN;
 const liveFlow=liveBuy>=55?1:liveBuy<=45?-1:0,liquidityChange=sign(e.bidShareChangePp);
 const votes={phase:d,book,acceleration:flowDir,livePrice:move,liveFlow,closedPressure:phase.pressure,liquidityChange};
 // Fixed conjunction for prospective evaluation, not optimized from results.
 const supported=['IMPULSE','CONTINUATION','RECOVERY_CANDIDATE','REVERSAL_CANDIDATE'].includes(phase.phase);
 const phaseOnly=supported?d:0,phasePressure=phaseOnly&&phase.pressure===d?d:0,phaseBook=phasePressure&&book===d?d:0;
 const core=phaseBook&&[flowDir,move,liveFlow].every(x=>x===d)?d:0;
 const coreElephant=core&&liquidityChange===d?d:0;
 const arms={phaseOnly,phasePressure,phaseBook,core,coreElephant};
 const decision=core===1?'LONG_WATCH':core===-1?'SHORT_WATCH':'NO_ENTRY';
 return {...base,votes,arms,decision,reason:decision==='NO_ENTRY'?'NO_FULL_CONFLUENCE':'SHADOW_CONFLUENCE'};
}
// Anchor every 30 minutes. Use entry after actual recorded observation + one
// complete minute, close h minutes after entry. No fills, leverage or funding.
export function evaluateFrozen(batch,rows,h,slot){
 if(![5,15,30].includes(h)||batch?.slot!==slot-(h+2)*M||batch.slot%(30*M))return [];
 const map=new Map(rows.map(r=>[r.symbol,r])),out=[];
 for(const p of batch.rows??[]){
  if(p.core?.policy!=='memory-core-v1'||!['LONG_WATCH','SHORT_WATCH','NO_ENTRY'].includes(p.core.decision)||!Number.isSafeInteger(p.at)||p.at<batch.slot||p.at>=batch.slot+M)continue;
  const entryAt=Math.ceil(p.at/M)*M+M,exitAt=entryAt+h*M;
  if(exitAt>slot)continue;
  const a=map.get(p.symbol)?.closedBars?.filter(b=>b.t>=entryAt&&b.t<exitAt);
  if(!a||a.length!==h||!a.every((b,i)=>valid(b,entryAt+i*M)))continue;
  const entry=a[0].o,exit=a.at(-1).c,gross=bps(exit,entry);
  const direction=p.core.decision==='LONG_WATCH'?1:p.core.decision==='SHORT_WATCH'?-1:0;
  out.push({symbol:p.symbol,observedAt:p.at,entryAt,exitAt,h,decision:p.core.decision,phase:p.core.phase?.phase??null,longNetBps:gross-26,shortNetBps:-gross-26,selectedNetBps:direction?direction*gross-26:0,arms:p.core.arms?Object.fromEntries(Object.entries(p.core.arms).filter(([,d])=>[-1,0,1].includes(d)).map(([k,d])=>[k,{direction:d,netBps:d?d*gross-26:0}])):null,mtfArms:p.mtf?.policy==='mtf-shadow-v1'&&p.mtf.arms?Object.fromEntries(Object.entries(p.mtf.arms).filter(([,d])=>[-1,0,1].includes(d)).map(([k,d])=>[k,{direction:d,netBps:d?d*gross-26:0}])):null,notTrade:true});
 }
 return out;
}
