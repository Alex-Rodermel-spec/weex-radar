// Compact binary owner ntfy view. The underlying scanner/phone safety gate
// still decides eligibility; wording never sends orders or bypasses a preflight.
// "ВХОДИ" is permitted only when fresh strictly approved 5m candidate also
// has a completed trend-aligned retest and no already-extended 5m candle.
// This is an unvalidated research signal, NOT a profit guarantee.
import {phoneGate} from './directional-notification-policy.mjs';
import {priceText} from './alert-presentation.mjs';
const valid=x=>typeof x==='number'&&Number.isFinite(x)&&x>0;
export function binaryPhoneNotice(s,{early=false,deadline=null,now=Date.now()}={}){
 const side=s.direction==='SHORT'?'SHORT':'LONG';
 const confirmedRetest=s.retest?.[side]?.status==='CONFIRMED'&&
  s.retest?.[side]?.trendAligned===true;
 const preMove=s.closedFiveMinuteMoveBps;
 const enter=!early&&confirmedRetest&&Number.isFinite(preMove)&&
  preMove>=0&&preMove<10&&phoneGate(s,now)==='PHONE_LONG_SHORT';
 const action=enter?'🟢 ВХОДИ':'🔴 НЕ ВХОДИ';
 const name=String(s.symbol||'').replace(/[^A-Z0-9]/g,'').slice(0,24);
 const direction=side==='LONG'?'🟩 ⬆️ LONG':'🟥 ⬇️ SHORT';
 const strength=s.level==='STRONG'?'🟣 СИЛЬНЫЙ':
  early?'⚡ EARLY WATCH':'🔔 ОБЫЧНЫЙ';
 const title=action+' · '+name+' '+direction+' · '+strength;
 if(early)return {title,message:action,decision:enter?'ENTER':'DO_NOT_ENTER'};
 // Raw stop/take, as well as WEEX and price, are needed by the existing
 // encrypted outcome journal. Do NOT round the raw SL/TP values.
 const cost=s.costReview;
 const rr=cost?.mode==='SHADOW_COSTS'&&Number.isFinite(cost.netRR)?
  'Чистый R/R (модель): '+cost.netRR.toFixed(2)+':1':null;
 const lines=[
  side==='LONG'?'📈 РОСТ · WEEX':'📉 ПАДЕНИЕ · WEEX',
  '📍 Вход: '+priceText(s.livePrice??s.price??s.closePrice)+' USDT',
  'SL '+(valid(s.stop)?s.stop:'—')+' · TP '+(valid(s.take)?s.take:'—')
 ];
 if(rr)lines.push(rr);
 if(deadline)lines.push('⏰ До '+deadline);
 return {title,message:lines.join('\n'),decision:enter?'ENTER':'DO_NOT_ENTER'};
}
