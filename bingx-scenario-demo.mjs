// Synthetic replay only. Never calls network, writes server journals or sends ntfy.
import {captureEntryPlan,entryCardFromDecision,entryCardState,entryPreview,linkScenarioCard} from './bingx-entry-card.mjs';
const M=60000,F=5*M;
const hex=bytes=>Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
const digest=async x=>hex(await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(x))));
const shape=b=>[b.time,b.closeTime,b.open,b.high,b.low,b.close,b.volume];
export async function buildScenarioDemo({cancel=false,hash=digest}={}){
 const symbol='BTCUSDT',direction='LONG',target=1796839500000+(cancel?F:0);
 const five=Array.from({length:13},(_,i)=>{const time=target-(13-i)*F,closeTime=time+F;return {time,closeTime,open:i===12?100:99.6,high:i===12?101.5:100,low:99.4,close:i===12?101.2:99.8,volume:10+i}});
 const before=five.slice(0,12),level=100,pivotTime=before.at(-1).time,rangeHash=await hash(before.map(shape)),anchor={symbol,direction,target,level,pivotTime,rangeHash,method:'RADAR_12_CLOSED_5M_V1'},id='SC-'+(await hash(anchor)).slice(0,24),early={...anchor,id,localMethod:'SYNTHETIC_DEMO'};
 const checks=Array.from({length:5},(_,i)=>{const minute=target-F+i*M;return {source:'PROSPECTIVE_CLOSED_1M',symbol,minute,target,detectedAt:minute+2000,verifiedAt:minute+3000,status:'CHECKED',early:i===2?early:null,reason:i===2?null:'DEMO_NO_SETUP'}});
 const observedAt=target+20000,decision={id:(await hash({kind:'SYNTHETIC_DEMO_ONLY',id,cancel})).slice(0,24),symbol,exchange:'BingX',source:'SERVER_CRON',scheduledAt:target,candleCloseTime:target,candle:five.at(-1),observedAt,expiresAt:cancel?null:target+180000,status:cancel?'OBSERVATION':'CONFIRMED',gate:cancel?'NOT_DIRECTIONAL':'PHONE_LONG_SHORT',direction:cancel?null:direction,price:five.at(-1).close};
 if(!cancel)decision.entryPlan=captureEntryPlan(decision,{direction,candleCloseTime:target,entry:101.2,stop:99.8,target:104,bid:101.18,ask:101.22,quoteAt:observedAt-1000});
 const first=checks[2],outcome={id,status:cancel?'CANCELLED':'CONFIRMED',at:observedAt,reason:cancel?'NOT_DIRECTIONAL':'RADAR_EXACT_WINDOW',radarDecisionId:decision.id,verifiedBeforeRadar:true,leadSeconds:cancel?null:(observedAt-first.detectedAt)/1000};
 const terminal={source:'ACTUAL_RADAR_JOURNAL',symbol,target,radar:{id:decision.id,status:decision.status,direction:decision.direction,at:decision.observedAt,reason:decision.gate},outcomes:[outcome]};
 const c=entryCardFromDecision(decision,{now:observedAt}),card=linkScenarioCard(c,terminal,outcome);
 const state=card?entryCardState(card,{now:observedAt,verified:true,quote:{symbol,price:101.2,at:observedAt}}):'NOT_ENTRY';
 const steps=[{id,module:'EARLY',state:'DEMO_CHECKED',at:first.detectedAt},{id,module:'RADAR',state:outcome.status,decisionId:decision.id,at:observedAt},{id,module:'JOURNAL',state:'DEMO_IN_MEMORY',decisionId:decision.id,at:observedAt+1000},{id,module:'PC',state,decisionId:decision.id,at:observedAt+1000},{id,module:'NTFY',state:'PREVIEW_ONLY',decisionId:decision.id,at:observedAt+1000},{id,module:'FOLLOWER',state:cancel?'CANCELLED':state,at:observedAt+1000},{id,module:'NEWS',state:'NO_VERIFIED_NEWS_CONTEXT',at:observedAt+1000}];
 const follow=card?[{id,at:observedAt,state},{id,at:observedAt+60000,state:entryCardState(card,{now:observedAt+60000,verified:true,quote:{symbol,price:99.7,at:observedAt+60000}})},{id,at:target+180000,state:'EXPIRED'}]:[{id,at:observedAt,state:'CANCELLED'}];
 return {scope:'SYNTHETIC_DEMO_ONLY',symbol,target,scenarioId:id,decisionId:decision.id,five,checks,decision,terminal,outcome,steps,card,preview:card?entryPreview(card,state):'WATCH / отмена — нет подтверждённого входа, ntfy не отправляется',follow,news:{scenarioId:id,status:'NO_VERIFIED_NEWS_CONTEXT',usedForEntry:false},actualEarlyCredit:false,marketPush:false,ordersSent:0};
}
