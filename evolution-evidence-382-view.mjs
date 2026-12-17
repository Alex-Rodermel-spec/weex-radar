// Shared investor-facing evidence panel, desktop and mobile. No fetching or controls.
const el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=String(text);if(cls)x.className=cls;return x;};
const n=x=>Number.isFinite(x)?String(x):'—';
const money=x=>Number.isFinite(x)?(x>0?'+':'')+x.toFixed(2)+' $':'—';
const date=x=>Number.isFinite(x)?new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Berlin',dateStyle:'short',timeStyle:'short'}).format(x):'—';
const stage={TRAIN:'Обучение',HOLDOUT:'Независимая проверка',MONITOR:'Контроль'};
const optuna={WAITING_COMPLETE_TRAIN:'Ожидает полного TRAIN',REPORT_MISSING:'Ожидает офлайн-отчёт',NOT_OBSERVED:'Нет подтверждённого статуса'};
const textTone=x=>Number.isFinite(x)?x>0?'green':x<0?'red':'muted':'muted';
const line=(name,value,cls)=>{const r=el('div',undefined,'brain-levels mb-line');r.append(el('span',name),el('b',value,cls));return r;};
export function renderEvolutionEvidence382(root,data,now=Date.now()){
 const node=el('section',undefined,'brain-detail');node.setAttribute('aria-label','Самоулучшение — доказательства');node.append(el('h3','САМООБУЧЕНИЕ · ДОКАЗАТЕЛЬСТВА'));
 const p=data?.evolutionEvidence382;
 if(!p||data?.state!=='FRESH'||p.state==='UNAVAILABLE_OR_STALE'||!Number.isFinite(data.completedAt)||now<data.completedAt||now-data.completedAt>180000){
  node.append(el('p','Нет свежих подтверждённых данных. Улучшение не доказано.','neutral'));root.append(node);return node;
 }
 const r=p.research,c=p.comparison,a=p.astra,o=p.optuna,f=p.paper;
 node.append(el('b',p.state==='OBSERVED'?'Исследовательские циклы актуальны':'Часть данных не подтверждена',p.state==='OBSERVED'?'green':'neutral'));
 node.append(line('Обновлено · Берлин',date(p.slot)),line('Данные рынка',n(p.recorded)+' / '+n(p.marketCount)),line('Архив · отставание, мин',r.lagMinutes.map(n).join(' / ')),line('ENTRY/EXIT · циклы / пропуски',n(r.cycles)+' / '+n(r.missingCycles)),line('ASTRA',a.state==='REVIEW_RECEIVED'?'Анализ получен · '+date(a.reviewAt):a.state),line('Optuna',optuna[o.state]??o.state));
 node.append(el('h4','Gatekeeper · сравнение моделей'));
 node.append(line('Фаза',stage[c.phase]??'Не подтверждена'),line('Циклы фазы',n(c.phaseCycles)+' / '+n(c.expectedCycles)),line('Конец фазы · Берлин',date(c.phaseEnd)),line('Пропуски',n(c.missingCycles)),line('Активная модель',c.active??'—'),line('Номинант',c.nomination??'Не выбран'),line('Новая модель допущена в paper',c.paperSelected?'Да, после HOLDOUT':'Нет'),line('Применена к виртуальному счёту',c.paperApplied?'Да':'Нет'));
 const keys=Object.entries(c.arms??{});
 if(keys.length){const wrap=el('div',undefined,'evo-scroll'),table=el('table',undefined,'evo-table'),head=el('thead'),hr=el('tr');for(const h of ['Модель','Сделок','Нетто','Стресс','Δ нетто к базе'])hr.append(el('th',h));head.append(hr);table.append(head);const body=el('tbody');for(const [k,v] of keys){const tr=el('tr');tr.append(el('td',k+(k===c.baseline?' · база':'')),el('td',n(v.trades)),el('td',money(v.netUSD),textTone(v.netUSD)),el('td',money(v.stressUSD),textTone(v.stressUSD)),el('td',money(v.deltaNetUSD),textTone(v.deltaNetUSD)));body.append(tr);}table.append(body);wrap.append(table);node.append(wrap);}
 node.append(el('small','Одинаковая текущая фаза и стартовый капитал; сравнение модельных счетов до подтверждённого funding. TRAIN не является независимой проверкой. Ноль сделок не доказывает преимущество.'));
 node.append(el('h4','Виртуальный портфель и защита'),line('Закрытые сделки',n(f.closed)),line('Баланс до funding',money(f.balanceUSD)),line('Нетто до funding',money(f.netUSD),textTone(f.netUSD)),line('Стоп по риску',f.halt??(f.state?'Не сработал':'Не подтверждён')),line('Плановый совокупный стоп-риск',Number.isFinite(f.plannedAggregateRiskPct)?n(f.plannedAggregateRiskPct)+'%':'—'),line('Реальные ордера','0'),line('Фактические комиссии / funding',f.actualCostsVerified&&f.fundingVerified?'Подтверждены':'Не подтверждены'));
 node.append(el('b','РЕАЛЬНАЯ ПРИБЫЛЬНОСТЬ НЕ ДОКАЗАНА','neutral'));
 root.append(node);return node;
}
