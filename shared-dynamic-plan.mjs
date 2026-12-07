// One shared paper scenario panel, same server state on desktop and mobile.
const number=x=>Number.isFinite(x)?Number(x.toPrecision(8)).toString():'—';
const clock=x=>Number.isSafeInteger(x)?new Date(x).toLocaleTimeString('de-DE',{timeZone:'Europe/Berlin'}):'—';
const labels={WAIT_TRIGGER:'Ожидание пробоя',WAIT_ENTRY:'Пробой обнаружен · ожидание модельной проверки входа',ACTIVE:'Модельная позиция · сопровождение',EXIT:'Модельный выход · сравнение продолжается',COMPLETE:'Сценарий завершён',CANCELLED:'Сценарий отменён',NO_PLAN:'Нет активного плана'};
const side=x=>x===1?'LONG':x===-1?'SHORT':x===0?'NEUTRAL':'нет данных';
export function renderDynamicPlan(root,p,now=Date.now()){
 if(!root)return;
 const node=(tag,t)=>{const a=document.createElement(tag);a.textContent=t;return a};
 root.replaceChildren(node('h3','MEGA BRAIN · единый исследовательский сценарий'));
 if(p?.policy!=='dynamic-lifecycle-v1'||p.notTrade!==true||p.tradeReady!==false||!Number.isFinite(p.observedAt)||p.observedAt>now||now-p.observedAt>180000){root.append(node('p','Нет свежего состояния MEMORY · не вход.'));return}
 const s=p.scenario;
 root.append(node('p',(s?.direction??'—')+' · '+(labels[p.state]??'Неизвестно')),node('small','4H → 1H → 30M → 15M → 5M → 3M → 1M → LIVE (контекст, не 8 обязательных фильтров)'));
 root.append(node('p',[240,60,30,15,5,3,1].map(n=>(n>=60?n/60+'H':n+'M')+': '+side(p.frames?.[n])).concat('LIVE: '+side(p.liveDirection)).join(' · ')));
 if(s){
  const active=['WAIT_TRIGGER','WAIT_ENTRY','ACTIVE'].includes(p.state);
  root.append(node('small',(active?'Зафиксированный план':'История сценария · не вход')+' · '+clock(s.createdAt)));
  for(const [k,v] of [['ENTRY · условный уровень',s.entry],['ENTRY · модельная цена',s.paperEntry],['TP1 · отметка'+(s.tp1Reached?' достигнута':''),s.take1],['TP2 · цель',s.take2],['SL',s.stop],['EXIT · модельный выход',s.exit]])root.append(node('p',k+' : '+number(v)));
  root.append(node('small','R/R после модельных затрат: '+number(s.netRR1)+' / '+number(s.netRR2)+(s.costWarning?' · высокий порог затрат':'')),node('small','Статус: '+s.reason));
  if(s.state==='WAIT_ENTRY')root.append(node('p','Проверка модельного входа: '+clock(s.first)+' · не торговая команда'));
  if(s.state==='ACTIVE')root.append(node('p','Текущая модельная оценка: '+number(s.markNetBps/100)+'%'));
  if(Number.isFinite(s.netBps))root.append(node('p','Результат модели: '+number(s.netBps/100)+'%'));
 }
 const stats=p.stats??{};root.append(node('small','MEMORY · планов '+(stats.seeded??0)+' · модельных входов '+(stats.entered??0)+' · завершённых сравнений '+(stats.measured??0)+' · отмен '+(stats.cancelled??0)+' · пропусков '+(stats.missing??0)));
 if(p.lastOutcome)root.append(node('small','Последний завершённый: '+p.lastOutcome.direction+' · '+p.lastOutcome.reason+' · '+number(p.lastOutcome.netBps/100)+'%'));
 for(const [k,label] of [['0_BRACKET','Фиксированный'],['0_REVERSAL','Разворот'],['0_PROTECT_1R','Защита 1R']]){const a=stats.arms?.[k];if(a?.entered)root.append(node('small',label+': '+number(a.meanNetBps/100)+'% · n='+a.entered))}
 root.append(node('small','Следующая проверка закрытой 1М: '+clock(p.nextCheckAt)+' · не прогноз времени входа.'),node('small','Модельная позиция, не реальная сделка. TP1 — отметка, TP2 — цель фиксированной модели. FORECAST/FOLLOWER/NEWS пока не подтверждают этот план. Без NTFY и ордеров.'));
}
