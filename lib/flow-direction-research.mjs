// Fixed broad flow comparison, independent of entry gate. Closed candles only.
import {makeTakerFlowIndex,takerBuyShareAt} from './mega-market-entry.mjs';
const MIN=60000,COST=26;
const round=x=>Math.round(x*100)/100;
export function replayFlowDirection(one,raw,now){
 if(!Array.isArray(one)||one.length<100||one.some((b,i)=>!Number.isFinite(b.close)||b.close<=0||
  !Number.isFinite(b.open)||b.open<=0||b.closeTime>now-1000||(i&&b.time!==one[i-1].closeTime)))return {available:false};
 const flow=makeTakerFlowIndex(raw,now),rows=[];
 for(let i=10;i+15<one.length;i++){
  const at=one[i].closeTime;
  if(at%(15*MIN)!==0)continue;
  const share=takerBuyShareAt(flow,at),prev=takerBuyShareAt(flow,at-5*MIN);
  if(share===null||prev===null)continue;
  const price=Math.sign(one[i].close-one[i-5].close),side=share>=.55?1:share<=.45?-1:0;
  const direction={priceMomentum:price,flowOnly:side,aligned:side===price?side:0,
   acceleratingFlow:side*(share-prev)>=.1?side:0};
  const outcomes={};
  for(const [name,sign] of Object.entries(direction)){
   if(!sign)continue;
   outcomes[name]=Object.fromEntries([5,10,15].map(h=>[h,10000*sign*(one[i+h].close/one[i+1].open-1)]));
  }
  rows.push({at,outcomes});
 }
 const boundary=one[Math.floor(one.length*.6)].closeTime;
 const panel=rs=>({anchors:rs.length,models:Object.fromEntries(['priceMomentum','flowOnly','aligned','acceleratingFlow'].map(k=>{
  const selected=rs.filter(r=>r.outcomes[k]),n=selected.length;
  return [k,{n,horizons:Object.fromEntries([5,10,15].map(h=>{
   const v=selected.map(r=>r.outcomes[k][h]);
   return [h,{n,positive:v.filter(x=>x>COST).length,strong50:v.filter(x=>x>=50).length,
    meanNetProxyBps:n?round(v.reduce((a,b)=>a+b,0)/n-COST):null}];
  }))}];
 }))});
 return {available:true,policy:'fixed-flow-direction-55-45-v1',rawBars:one.length,completeAnchors:rows.length,
  all:panel(rows),training:panel(rows.filter(r=>r.at+15*MIN<=boundary)),holdout:panel(rows.filter(r=>r.at>=boundary)),
  costProxyBps:COST,ordersSent:0,liveChanges:0,readyForPromotion:false,
  note:'15m fixed common anchors; five-minute volume weighted taker share 55/45 and 10pp change compared to preceding five minutes. Hypothetical next-open to future close, no actual fills or prospective validation. Missing flow omitted from all matched models.'};
}
