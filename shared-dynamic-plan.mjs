// Shared research plan display. No trades, notification or new market requests.
const number=x=>Number.isFinite(x)?Number(x.toPrecision(8)).toString():'—';
const stateLabels={WAIT_TRIGGER:'Ожидание пробоя закрытой 1М',TRIGGER_OBSERVED:'Пробой замечен · не подтверждённый вход',INVALIDATED:'Сценарий отменён',MOVE_ALREADY_EXTENDED:'Движение уже прошло',RECLAIM_LOST:'Возврат за уровень · отмена',NO_DIRECTION:'Нет направления 5М/15М',UNAVAILABLE:'Нет свежих данных'};
export function renderDynamicPlan(root,p,now=Date.now()){
 if(!root)return;
 const node=(tag,t)=>{const a=document.createElement(tag);a.textContent=t;return a};
 root.replaceChildren(node('h3','SMART ENTRY · динамический план 5М'));
 if(!p||p.notTrade!==true||p.tradeReady!==false||!Number.isFinite(p.observedAt)||p.observedAt>now||now-p.observedAt>180000||!Number.isFinite(p.expiresAt)||p.expiresAt<=now){root.append(node('p','Нет активного свежего плана · не вход.'));return}
 root.append(node('p',(p.direction??'—')+' · '+(stateLabels[p.state]??'Неизвестно')));
 if(!['WAIT_TRIGGER','TRIGGER_OBSERVED'].includes(p.state)){root.append(node('small','Уровни сняты: '+(p.reason??'—')));return}
 for(const [k,v] of [['ENTRY · условный пробой',p.entry],['TP1 · 1R',p.take1],['TP2 · 2R',p.take2],['SL · отмена',p.stop]])root.append(node('p',k+' : '+number(v)));
 root.append(node('small','Модельное R/R после 26 bps: '+number(p.netRR1)+' / '+number(p.netRR2)+' · '+(p.costWarning?'затраты велики; не вход':'расчёт, не подтверждение')),node('p',p.context?.conflict?'5М и 15М противоречат друг другу.':'Контекст 5М/15М: '+(p.context?.five??'?')+' / '+(p.context?.fifteen??'?')),node('small','Проверка следующей закрытой 1М: '+new Date(p.nextCheckAt).toLocaleTimeString('de-DE',{timeZone:'Europe/Berlin'})+' · это не обещание времени входа.'),node('small','Исследование · без ордеров и NTFY. План меняется только с новой закрытой 5М.'));
}
