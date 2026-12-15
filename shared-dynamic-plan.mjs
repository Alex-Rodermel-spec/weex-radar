// One shared paper scenario panel, same server state on desktop and mobile.
const number=x=>Number.isFinite(x)?Number(x.toPrecision(8)).toString():'—';
const clock=x=>Number.isSafeInteger(x)?new Date(x).toLocaleTimeString('de-DE',{timeZone:'Europe/Berlin'}):'—';
const labels={WAIT_TRIGGER:'Ожидание пробоя',WAIT_ENTRY:'Пробой обнаружен · ожидание модельной проверки входа',ACTIVE:'Модельная позиция · сопровождение',EXIT:'Модельный выход · сравнение продолжается',COMPLETE:'Сценарий завершён',CANCELLED:'Сценарий отменён',NO_PLAN:'Нет активного плана'};
const side=x=>x===1?'LONG':x===-1?'SHORT':x===0?'NEUTRAL':'нет данных';
export function renderDynamicPlan(root,p,now=Date.now(),{compact=false}={}){
 if(compact)return renderCompactPlan(root,p,now);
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
  root.append(node('small','R/R после модельных затрат: '+number(s.netRR1)+' / '+number(s.netRR2)+(s.costWarning?' · высокий порог затрат':'')),node('small','Статус: '+(s.reason??'—')));
  if(s.state==='WAIT_ENTRY')root.append(node('p','Проверка модельного входа: '+clock(s.first)+' · не торговая команда'));
  if(s.state==='ACTIVE')root.append(node('p','Текущая модельная оценка: '+number(s.markNetBps/100)+'%'));
  if(Number.isFinite(s.netBps))root.append(node('p','Результат модели: '+number(s.netBps/100)+'%'));
 }
 const stats=p.stats??{};root.append(node('small','MEMORY · планов '+(stats.seeded??0)+' · модельных входов '+(stats.entered??0)+' · завершённых сравнений '+(stats.measured??0)+' · отмен '+(stats.cancelled??0)+' · пропусков '+(stats.missing??0)));
 if(p.lastOutcome)root.append(node('small','Последний завершённый: '+p.lastOutcome.direction+' · '+p.lastOutcome.reason+' · '+number(p.lastOutcome.netBps/100)+'%'));
 for(const [k,label] of [['0_BRACKET','Фиксированный'],['0_REVERSAL','Разворот'],['0_PROTECT_1R','Защита 1R']]){const a=stats.arms?.[k];if(a?.entered)root.append(node('small',label+': '+number(a.meanNetBps/100)+'% · n='+a.entered))}
 root.append(node('small','Следующая проверка закрытой 1М: '+clock(p.nextCheckAt)+' · не прогноз времени входа.'),node('small','Модельная позиция, не реальная сделка. TP1 — отметка, TP2 — цель фиксированной модели. FORECAST/FOLLOWER/NEWS пока не подтверждают этот план. Без NTFY и ордеров.'));
}

function renderCompactPlan(root,p,now){
 if(!root)return;
 const node=(tag,t,cls)=>{const a=document.createElement(tag);a.textContent=t;if(cls)a.className=cls;return a};
 const fresh=p?.policy==='dynamic-lifecycle-v1'&&p.notTrade===true&&p.tradeReady===false&&Number.isFinite(p.observedAt)&&p.observedAt<=now&&now-p.observedAt<=180000;
 const wasOpen=root.querySelector('details.brain-detail')?.open===true;
 const mobile=root.ownerDocument?.documentElement?.classList.contains('mobile-brain')===true;
 const resultPct=n=>mobile?(n/100).toFixed(2):number(n/100);
 root.replaceChildren();
 const s=fresh?p.scenario:null;
 root.append(node('p',fresh?(s?.direction?s.direction+' · ':'')+(mobile&&p.state==='ACTIVE'?'SMART · отдельная модель':labels[p.state]??'Неизвестно'):'Нет свежего состояния MEMORY','brain-status'));
 const grid=node('div','','brain-tf');
 for(const [label,value] of [[ '4H',p?.frames?.[240]],['1H',p?.frames?.[60]],['30M',p?.frames?.[30]],['15M',p?.frames?.[15]],['5M',p?.frames?.[5]],['3M',p?.frames?.[3]],['1M',p?.frames?.[1]],['LIVE',p?.liveDirection]]){
  const v=fresh?value:null,a=node('div','');a.append(node('small',label),node('b',v===null||v===undefined?'—':side(v),v===1?'green':v===-1?'red':'muted'));grid.append(a);
 }
 root.append(grid);
 if(s){
  const historic=!['WAIT_TRIGGER','WAIT_ENTRY','ACTIVE'].includes(p.state);
  root.append(node('small',(historic?'История · не активный вход':'Фиксированный исследовательский план')+' · '+clock(s.createdAt),'brain-note'));
 }
 const levels=node('div','','brain-levels');
 for(const [label,value,cls] of [['ENTRY · условный',s?.entry,''],['ENTRY · модельный',s?.paperEntry,''],['TP1 · отметка'+(s?.tp1Reached?' ✓':''),s?.take1,'green'],['TP2 · цель',s?.take2,'green'],['SL',s?.stop,'red'],['EXIT · модельный',s?.exit,'']])levels.append(node('span',label,cls),node('b',number(value),cls));
 root.append(levels);
 if(fresh){
  const time=s?.state==='WAIT_ENTRY'?s.first:p.nextCheckAt;
  root.append(node('p','TIMER · '+clock(time)+' · '+(s?.state==='WAIT_ENTRY'?'проверка входа':'следующая проверка 1М'),'brain-timer'));
 }
 root.append(node('small','Исследование · не торговая команда. Таймер — проверка, не обещание входа.','brain-note brain-caption'));
 if(!fresh)return;
 if(s?.state==='ACTIVE'&&Number.isFinite(s.markNetBps))root.append(node('p',(mobile?'SMART · результат вне баланса: ':'Модельный результат: ')+resultPct(s.markNetBps)+'%',s.markNetBps>=0?'green':'red'));
 if(Number.isFinite(s?.netBps))root.append(node('p',(mobile?'SMART · результат вне баланса: ':'Модельный результат: ')+resultPct(s.netBps)+'%',s.netBps>=0?'green':'red'));
 const details=node('details','','brain-detail');details.open=wasOpen;
 details.append(node('summary','Сценарий · причины / статистика'));
 if(s)details.append(node('small','R/R после затрат: '+number(s.netRR1)+' / '+number(s.netRR2)+(s.costWarning?' · высокий порог затрат':'')),node('small','Статус: '+(s.reason??'—')));
 const stats=p.stats??{};details.append(node('small','MEMORY · планов '+(stats.seeded??0)+' · входов '+(stats.entered??0)+' · завершённых сравнений '+(stats.measured??0)+' · отмен '+(stats.cancelled??0)+' · пропусков '+(stats.missing??0)));
 if(p.lastOutcome)details.append(node('small','Последний завершённый: '+p.lastOutcome.direction+' · '+p.lastOutcome.reason+' · '+number(p.lastOutcome.netBps/100)+'%'));
 for(const [k,label] of [['0_BRACKET','Фиксированный'],['0_REVERSAL','Разворот'],['0_PROTECT_1R','Защита 1R']]){const a=stats.arms?.[k];if(a?.entered)details.append(node('small',label+': '+number(a.meanNetBps/100)+'% · n='+a.entered))}
 details.append(node('small','8 уровней — контекст, не обязательные фильтры. TP1 — отметка, TP2 — цель фиксированной модели. FORECAST/FOLLOWER/NEWS не подтверждают этот план. Без NTFY и ордеров.'));
 root.append(details);
}
