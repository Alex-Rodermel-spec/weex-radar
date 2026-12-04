// Shared anti-chase shadow. No live changes, no extra market reads.
import {marketForecastProfile} from './market-forecast-profiles.mjs';
import {PRECISION_PHONE_POLICY} from './directional-notification-policy.mjs';
const MIN=60000,round=x=>Math.round(x*100)/100;
export function lateMoveAudit(symbol,bars,now=Date.now()){
 const base={version:'anti-chase-5-15-v1',shadowOnly:true};
 const group=marketForecastProfile(symbol)?.group,limit=PRECISION_PHONE_POLICY.maxExtended5mBpsByGroup[group];
 if(!Number.isFinite(limit)||!Array.isArray(bars)||bars.length<16)return {...base,status:'UNKNOWN'};
 const b=bars.slice(-16),last=b.at(-1);
 if(b.some((x,i)=>!Number.isSafeInteger(x?.closeTime)||x.closeTime%MIN||
  x.closeTime>now-1000||![x.open,x.high,x.low,x.close].every(n=>Number.isFinite(n)&&n>0)||
  x.high<Math.max(x.open,x.close,x.low)||x.low>Math.min(x.open,x.close)||
  (i>0&&x.closeTime-b[i-1].closeTime!==MIN))||now-last.closeTime>90000)
  return {...base,status:'UNKNOWN'};
 const move5=10000*(last.close/b[10].close-1),move15=10000*(last.close/b[0].close-1);
 const result={};
 for(const [side,sign] of [['LONG',1],['SHORT',-1]]){
  const max=side==='LONG'?Math.max(...b.slice(-15).map(x=>x.high)):Math.min(...b.slice(-15).map(x=>x.low));
  const retreat=sign*(max-last.close)/last.close*10000;
  const extended=sign*move5>limit||sign*move15>2*limit;
  result[side]={status:extended&&retreat<10?'POSSIBLE_CHASE':extended?'EXTENDED_WITH_RETREAT':'NOT_EXTENDED',
   signed5Bps:round(sign*move5),signed15Bps:round(sign*move15),retreatBps:round(retreat)};
 }
 return {...base,status:'OBSERVED',at:last.closeTime,limit5Bps:limit,limit15Bps:2*limit,...result};
}
