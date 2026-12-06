// Intrabar timing study. Minute-close reconstruction ONLY, not tick history.
// Compare fixed causal hypotheses on identical five-minute windows.
const M=60000, COST=26, STOP=50, TP=125, END=30;
const MODELS=['closed5','early1','earlyPartial5','earlyPartial5Flow','closed5Flow'];
const pos=x=>Number.isFinite(x)&&x>0;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c)&&Number.isFinite(b.v)&&b.v>=0&&Number.isFinite(b.b)&&b.b>=0&&b.b<=b.v;
const rnd=x=>Math.round(x*100)/100;
const move=(a,b,s)=>10000*s*(a/b-1);
const sum=(a,k)=>a.reduce((s,b)=>s+b[k],0);
// Freeze prior-hour levels and 20 completed 5m volumes at window start.
// No future bar contributes to the decision, including final 5m volume.
export function intrabarDecisions(prior,partial,at){
 if(prior.length!==100||partial.length>5||!prior.every((b,i)=>valid(b,at-(100-i)*M))||!partial.every((b,i)=>valid(b,at+i*M)))return null;
 const ref=prior.slice(-60),hi=Math.max(...ref.map(b=>b.h)),lo=Math.min(...ref.map(b=>b.l)),trend=Math.sign(ref.at(-1).c-ref[0].o);
 const avg=sum(prior,'v')/20;if(!pos(avg))return null;
 const out={};
 for(let i=0;i<partial.length;i++){
  const n=i+1,a=partial.slice(0,n),b=a.at(-1),price=b.c,sign=price>hi?1:price<lo?-1:0;
  if(!sign||sign!==trend)continue;
  const volume=sum(a,'v'),buy=sum(a,'b'),pace=volume/(avg*n/5);
  const flow=volume>0&&(sign===1?buy/volume>=.55:buy/volume<=.45);
  const decision={at:at+n*M,sign,price,pace,flow,minute:n};
  // Price-only early arm, versus elapsed-volume-adjusted breakout.
  if(n<5){out.early1??=decision;if(pace>=1.2){out.earlyPartial5??=decision;if(flow)out.earlyPartial5Flow??=decision}}
  else if(pace>=1.2){out.closed5=decision;if(flow)out.closed5Flow=decision}
 }
 return out;
}
export function intrabarOutcome(path,d,start,cost=COST){
 const begin=d.at+M,end=start+END*M,rows=path.filter(b=>b.t>=begin&&b.t<end);
 if(rows.length!==(end-begin)/M||!rows.length||!rows.every((b,i)=>valid(b,begin+i*M)))return null;
 const entry=rows[0].o,stop=entry*(1-d.sign*STOP/10000),take=entry*(1+d.sign*TP/10000);
 for(const b of rows){
  const adverse=d.sign===1?b.l:b.h,favorable=d.sign===1?b.h:b.l;
  let exit,reason;
  if(d.sign*(b.o-stop)<=0){exit=b.o;reason='STOP_GAP'}
  else if(d.sign*(b.o-take)>=0){exit=take;reason='TARGET_GAP'}
  else if(d.sign*(adverse-stop)<=0){exit=stop;reason=d.sign*(favorable-take)>=0?'AMBIGUOUS_STOP_FIRST':'STOP'}
  else if(d.sign*(favorable-take)>=0){exit=take;reason='TARGET'}
  if(reason)return {netBps:rnd(move(exit,entry,d.sign)-cost),reason,entry};
 }
 return {netBps:rnd(move(rows.at(-1).c,entry,d.sign)-cost),reason:'HORIZON',entry};
}
export function intrabarReplay(bars){
 const rows=[],now=bars.at(-1)?.t+M,cut=bars[Math.floor(bars.length*.6)]?.t??Infinity;
 let pending=0,missing=0,eligible=0;
 for(let i=100;i<bars.length;i++){
  const at=bars[i].t;if(at%(5*M))continue;
  if(now<at+END*M){pending++;continue}
  const prior=bars.slice(i-100,i),path=bars.slice(i,i+END);
  if(path.length!==END||!path.every((b,j)=>valid(b,at+j*M))){missing++;continue}
  const decisions=intrabarDecisions(prior,path.slice(0,5),at);if(!decisions){missing++;continue}
  eligible++;
  const arms=Object.fromEntries(MODELS.map(k=>[k,decisions[k]?intrabarOutcome(path,decisions[k],at):null]));
  if(Object.keys(decisions).some(k=>!arms[k])){missing++;continue}
  // Keep the entire eligible cohort, including every skipped window.
  rows.push({at,end:at+END*M,decisions,arms});
 }
 const mean=a=>a.length?rnd(a.reduce((s,x)=>s+x,0)/a.length):null;
 function panel(rs){
  return {n:rs.length,models:Object.fromEntries(MODELS.map(k=>{
   const selected=rs.filter(r=>r.arms[k]),a=selected.map(r=>r.arms[k]);
   const joint=selected.filter(r=>r.arms.closed5&&r.decisions[k].sign===r.decisions.closed5.sign);
   const falseBreak=selected.filter(r=>!r.decisions.closed5||r.decisions.closed5.sign!==r.decisions[k].sign);
   return [k,{entered:a.length,long:selected.filter(r=>r.decisions[k].sign===1).length,short:selected.filter(r=>r.decisions[k].sign===-1).length,positive:a.filter(x=>x.netBps>0).length,
    stopped:a.filter(x=>x.reason.includes('STOP')).length,meanNetPerTradeBps:mean(a.map(x=>x.netBps)),meanNetPerWindowBps:mean(rs.map(r=>r.arms[k]?.netBps??0)),
    pairedDeltaPerWindowBps:mean(rs.map(r=>(r.arms[k]?.netBps??0)-(r.arms.closed5?.netBps??0))),joint:joint.length,
    jointMeanLeadMinutes:mean(joint.map(r=>(r.decisions.closed5.at-r.decisions[k].at)/M)),jointDeltaBps:mean(joint.map(r=>r.arms[k].netBps-r.arms.closed5.netBps)),notConfirmedByClosed5:falseBreak.length,
    notConfirmedNetBps:mean(falseBreak.map(r=>r.arms[k].netBps)),meanDecisionMinute:mean(selected.map(r=>r.decisions[k].minute))}];
  }))};
 }
 return {policy:'intrabar-minute-reconstruction-v1',status:'HISTORICAL_DESCRIPTIVE_ONLY',eligible,missing,pending,all:panel(rows),training:panel(rows.filter(r=>r.end<=cut)),holdout:panel(rows.filter(r=>r.at>=cut)),costProxyBps:COST,stopBps:STOP,targetBps:TP,commonExitMinutes:END,executionLagMinutes:1,overlapPossible:true,fundingIncluded:false,tickHistory:false,actualRadarReplay:false,ordersSent:0,readyForPromotion:false,caveat:'Minute-close proxy, not true live 1m/tick feed or exact production RADAR. Frozen 60m levels, prior trend, elapsed volume pace, executed taker volume. Common 30m calendar exit; skips zero per window. Not-confirmed means closed5 proxy does not trigger, not necessarily false price breakout. Short overlapping historical cohort.'};
}
