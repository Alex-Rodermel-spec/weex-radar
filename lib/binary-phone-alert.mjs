// Compact binary owner ntfy view. The underlying scanner/phone safety gate
// still decides eligibility; wording never sends orders or bypasses a preflight.
// "ВХОДИ" means exactly the SAME fresh, strictly approved 5m signal
// that passes phoneGate (not merely a forecast). Do not add contradictory
// display-only requirements: the scanner already validates retest and chase.
// This never authorizes placing an order; manual preflight is still required.
// This is an unvalidated research signal, NOT a profit guarantee.
import {phoneGate} from './directional-notification-policy.mjs';
import {priceText,formatPhoneAlert} from './alert-presentation.mjs';
const valid=x=>typeof x==='number'&&Number.isFinite(x)&&x>0;
export function binaryPhoneNotice(s,{early=false,deadline=null,now=Date.now(),timerAvailable=false}={}){
 const side=s.direction==='SHORT'?'SHORT':'LONG';
 // A freshly accepted №108 5m candidate must not be mislabeled red by
 // an extra, inconsistent display-only retest/movement threshold.
 const enter=!early&&phoneGate(s,now)==='PHONE_LONG_SHORT';
 const action=enter?'🟢 ВХОДИ':'🔴 НЕ ВХОДИ';
 const name=String(s.symbol||'').replace(/[^A-Z0-9]/g,'').slice(0,24);
 const direction=side==='LONG'?'🟩 ⬆️ LONG':'🟥 ⬇️ SHORT';
 const strength=s.level==='STRONG'?'🟣 СИЛЬНЫЙ':
  early?'⚡ EARLY WATCH':'🔔 ОБЫЧНЫЙ';
 const title=action+' · '+name+' '+direction+' · '+strength;
 if(early){
  const f=s.forecast;
  // Restore the actual PRE_BREAK contract consumed by two-stage confirmation.
  // A missing or malformed threshold remains non-actionable, never green.
  if(s.watchType==='PRE_BREAK'&&f?.mode==='PRE_BREAK_SCENARIO'&&
   f.direction===side&&valid(f.triggerPrice)&&valid(f.invalidationPrice)&&
   (side==='LONG'?f.triggerPrice>f.invalidationPrice:f.triggerPrice<f.invalidationPrice)){
   const preview=formatPhoneAlert(s,{early:true});
   const five=300000,next=(Math.floor(now/five)+1)*five;
   const last=Math.floor((now+900000)/five)*five;
   const berlin=t=>new Date(t).toLocaleTimeString('ru-RU',{
    timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
   let message=preview.message
    .replace('👀 НАБЛЮДАЙ · НЕ ВХОДИ.','⏳ Возможный вход только после подтверждения 5М.')
    .replace('⏳ Жди отдельного подтверждения 5М.',
     'Следующая проверка 5М: '+berlin(next)+' (Берлин).\n'+
     'Последняя проверка 5М: '+berlin(last)+'. Нет подтверждения — сценарий истёк.\n'+
     'Радар проверяет сам; время движения не установлено.')
    .replace(/Подтверждение: (выше|ниже) [^\n]+/,'Подтверждение: '+(side==='LONG'?'выше ':'ниже ')+String(f.triggerPrice))
    .replace(/Отмена сценария: (выше|ниже) [^\n]+/,'Отмена сценария: '+(side==='LONG'?'ниже ':'выше ')+String(f.invalidationPrice));
   // Compact only when a valid scenario-specific timer link is attached.
   // Keep exact source, threshold and cancellation lines for the journal.
   if(timerAvailable)message=message
    .replace('⏳ Возможный вход только после подтверждения 5М.','⏳ Вход только после подтверждения 5М.')
    .replace(/^📉 Возможное ПАДЕНИЕ\n|^📈 Возможный РОСТ\n/mu,'')
    .replace(/^Следующая проверка 5М: [^\n]+\n/mu,'')
    .replace('Нет подтверждения — сценарий истёк.\nРадар проверяет сам; время движения не установлено.','Без подтверждения — не входить.');
   return {title:preview.title.replace(' · 🟡 ЖДАТЬ',''),
    message,
    decision:'DO_NOT_ENTER'};
  }
  return {title,message:action,decision:'DO_NOT_ENTER'};
 }
 // Blocked candidates must NOT look like a usable entry plan on Android.
 // Do not archive a red notification as a confirmed trade.
 if(!enter)return {title,
  message:'🔴 НЕ ВХОДИ · проверка входа не пройдена.'+
   (deadline?'\n⏰ До '+deadline:''),

  decision:'DO_NOT_ENTER'};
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
 lines.push(deadline?
  '⏰ До '+deadline+' · сверь цену в WEEX':
  '⚠️ Сверь текущую цену и срок в WEEX');
 return {title,message:lines.join('\n'),decision:'ENTER'};
}
