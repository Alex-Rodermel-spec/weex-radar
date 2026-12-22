// Active PAPER epoch only: do not fall back to any archived balance.
const el=(tag,value,cls)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=String(value);if(cls)n.className=cls;return n;};
const eur=x=>Number.isFinite(x)?new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'}).format(x):'—';
const money=x=>Number.isFinite(x)?(x>0?'+':'')+eur(x):'—';
const stamp=x=>Number.isFinite(x)?new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Berlin',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).format(x):'—';
const berlinKey=t=>Number.isFinite(t)?new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(t):null;
function periodRows(p){
 const today=berlinKey(p.slot);if(!today)return [];
 const date=new Date(today+'T12:00:00Z'),weekday=(date.getUTCDay()+6)%7;date.setUTCDate(date.getUTCDate()-weekday);
 const week=date.toISOString().slice(0,10),periods=[['Сегодня',today],['Неделя',week],['Месяц',today.slice(0,7)+'-01'],['Год',today.slice(0,4)+'-01-01']];
 return periods.map(([name,from])=>{const h=p.history.filter(x=>{const k=berlinKey(x.exitAt);return k&&k>=from&&k<=today;});return [name,h.length,h.reduce((n,x)=>n+x.netBeforeFunding,0),h.reduce((n,x)=>n+x.stressBeforeFunding,0)];});
}
const tone=x=>x>0?'green':x<0?'red':'neutral';
const line=(name,value)=>{const n=el('div',undefined,'mb-line');n.append(el('span',name),el('b',value));return n;};
function detail(name){const d=el('details',undefined,'brain-detail');d.append(el('summary',name));return d;}
export function renderPaper420(root,data,{journal=true,section=(_,t,open)=>{const d=detail(t);d.open=!!open;return d;}}={}){
 root.replaceChildren();
 const p=data?.paper420, fresh=data?.state==='FRESH'&&Number.isFinite(data.completedAt)&&Date.now()-data.completedAt<180000;
 root.append(el('h2','MEGA PRO BRAIN · НОВЫЙ PAPER'),el('small','Виртуальный EUR-номинал · реальные ордера 0 · '+(fresh?'свежий снимок':'нет свежего снимка'),fresh?'green':'neutral'));
 if(p?.policy!=='weex-paper-epoch-420-v1'||p.notTrade!==true||p.ordersSent!==0||p.initial!==1000||p.margin!==50){root.append(el('p','Новый счёт пока не подтверждён. Старый баланс не подставляется.','neutral'));return;}
 root.append(line('Начальный капитал',eur(p.initial)),line('Фиксированная маржа',eur(p.margin)),line('Статус',p.halt??p.reason??p.state));
 if(!Number.isFinite(p.balance)){root.append(el('p','Переход: сначала сверка и сохранение старого журнала. Новый счёт ещё не открыт.'));return;}
 root.append(el('small','Начало · '+stamp(p.startAt)),el('div',eur(p.balance),'big'),line('Нетто до funding',money(p.net)),line('Эквити',eur(p.equity)),line('Просадка',eur(p.drawdown)),line('Открыто / закрыто',p.positions.length+' / '+p.trades),line('Ожидают проверки',p.pending.length),line('Занятая маржа',eur(50*p.positions.length)),line('Свободно с резервом затрат',eur(p.balance-p.positions.reduce((s,x)=>s+x.reserved,0))),line('Прибыльных / убыточных',p.wins+' / '+p.losses));
 root.append(el('small',p.managedSince?'#422 · с '+stamp(p.managedSince)+' · новые LONG и SHORT без выхода по времени. TP1 50%, затем защита и трейлинг. Funding не проверен.':'LONG: DELAY10/H120 · SHORT: FIRST OBSERVABLE/H30. Гипотезы #419, прибыльность не доказана. Плечо X1–X20 только в пределах стоп-риска. Funding, фактическое исполнение и ликвидация не проверены.'));
 const open=section('open','Открытые позиции · '+p.positions.length,true);
 if(!p.positions.length)open.append(el('small','Нет открытых позиций.'));
 for(const x of p.positions){const d=el('article',undefined,'mb-open-position');d.append(el('b',x.symbol+' · '+(x.d===1?'LONG':'SHORT')+' · X'+x.leverage),el('b',money(x.markNetBeforeFunding),tone(x.markNetBeforeFunding)),line('Вход',x.entryPrice+' · '+stamp(x.entryAt)),line('SL / TP1 / TP2',(x.activeStop??x.stop)+' / '+x.take1+' / '+x.target),line('Остаток',x.partialAt?'50%':'100%'),line('Текущая',x.mark),line('Маржа / плановый риск',eur(x.margin)+' / '+eur(x.plannedRisk)));open.append(d);}
 root.append(open);
 if(journal){const d=detail('Закрытые сделки · '+p.trades);d.open=true;if(!p.history.length)d.append(el('small','Журнал новой эпохи пока пуст.'));for(const x of p.history.slice().reverse()){const row=detail(x.symbol+' · '+x.direction+' · '+money(x.netBeforeFunding));row.append(line('Вход',x.entryPrice+' · '+stamp(x.entryAt)),line('Выход',x.exitPrice+' · '+stamp(x.exitAt)),line('Маржа / плечо',eur(x.margin)+' / X'+x.leverage),line('Причина',x.reason),line('TP1 · 50%',stamp(x.partialAt)),line('Средний выход',x.effectiveExitPrice??x.exitPrice),line('Стресс',money(x.stressBeforeFunding)));d.append(row);}root.append(d);}
 appendReports420(root,p,section);
}
export function appendReports420(root,p,section){
 const periods=section('periods','Финансовый отчёт · Берлин');for(const [k,n,net,stress] of periodRows(p))periods.append(line(k,n+' сделок · '+money(net)+' · стресс '+money(stress)));root.append(periods);
 const stats=section('stats','Отчёт · LONG / SHORT');for(const [k,v] of Object.entries(p.byDirection??{}))stats.append(line(k,v.trades+' · '+money(v.net)+' · стресс '+money(v.stress)));stats.append(line('Контроль H30 · отдельный PAPER',p.control.trades+' · '+money(p.control.net)+' · стресс '+money(p.control.stress)),line('Циклы / пропуски',p.cycles+' / '+p.missingCycles));root.append(stats);
 if(p.managedSince){
  const review=section('log422','Журнал #422 · последние отказы');
  const label={STOP_BEFORE_ENTRY:'Стоп до входа',TP1_BEFORE_ENTRY:'TP1 до входа',OPEN_BEYOND_TP1:'Открытие за TP1',OPEN_BEYOND_STOP:'Открытие за стопом',LOW_WEIGHTED_NET_RR:'Недостаточно прибыли с учётом TP1 и затрат',TP1_BELOW_STRESS_COST:'TP1 не покрывает стресс-затраты',CHASE_ABOVE_8BPS:'Цена ушла более чем на 0,08%',RETEST_UNCONFIRMED:'Откат без подтверждения',STOP_RISK_AT_X1:'Превышен риск при ×1',FREE_MARGIN:'Недостаточно свободной маржи',PORTFOLIO_RISK:'Лимит риска портфеля',CORRELATION_CONCENTRATED:'Высокая корреляция',SAME_SYMBOL:'Уже открыта позиция'};
  review.append(el('small','До 100 последних отказов. Движение за 30 минут после отказа в пользу сигнала / против, без расходов. Это не результат сделки.'));
  for(const x of (p.rejections422??[]).slice().reverse())review.append(line(stamp(x.at)+' · '+x.symbol+' '+x.direction,(label[x.reason]??x.reason)+' · '+(x.done==='OBSERVED'?'+'+(x.mfe/100).toFixed(2)+'% / −'+(x.mae/100).toFixed(2)+'%':x.done==='GAP'?'пропуск данных':'наблюдение')));
  root.append(line('Сделки #422 · без таймера',p.managedResults.trades+' · '+money(p.managedResults.net)+' · стресс '+money(p.managedResults.stress)),review);
 }
 const reject=section('reasons','Причины пропуска');for(const [k,v] of Object.entries(p.reasons??{}))reject.append(line(({INVALIDATED_BEFORE_ENTRY:'План отменён до входа',FIXED_MARGIN_OR_RISK_LIMIT:'Цена, доходность, маржа или риск',CORRELATION_CONCENTRATED:'Высокая корреляция',SAME_SYMBOL:'Уже есть позиция'})[k]??k,v));root.append(reject);
 root.append(el('small','Старые счета не суммируются с новым. Данные прежней эпохи сохранены отдельно в системе.'));
}
