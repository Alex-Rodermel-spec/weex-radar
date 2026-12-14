import {mobileView,openPositionsView,elapsedText,euro,signedEuro,number,usd,primaryPaperView,unifiedExecutionView,unifiedPilotMobileView} from './mobile-brain-view.mjs';
const $=id=>document.getElementById(id);
const e=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n;};
const finite=Number.isFinite, tone=n=>!finite(n)?'muted':n>0?'green':n<0?'red':'muted';
const stamp=t=>finite(t)?new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit',second:'2-digit',day:'2-digit',month:'2-digit'}).format(t):'—';
function line(name,val,cls){const n=e('div',undefined,'mb-line');n.append(e('span',name),e('b',val,cls));return n;}
function tile(name,val,cls){const n=e('div',undefined,'mb-tile');n.append(e('small',name),e('b',val,cls));return n;}
function card(title){const n=e('section',undefined,'panel mb-card');n.append(e('h2',title));return n;}
export function mountMobileBrain(){
 const body=document.body,layout=document.querySelector('.layout'),main=layout.querySelector('main'),left=layout.querySelector('aside'),right=layout.querySelector('.right');
 const tag=(node,tabs)=>{if(node)node.dataset.mbTabs=tabs;};
 const dashboard=card('ПОРТФЕЛЬ · MEGA #341'),trade=card('MEGA #341 · ВИРТУАЛЬНЫЕ СДЕЛКИ'),brain=card('MEGA PRO BRAIN · ИССЛЕДОВАНИЕ');
 const home=e('div'),tradeContent=e('div'),brainContent=e('div');dashboard.append(home);trade.append(tradeContent);brain.append(brainContent);
 dashboard.classList.add('mb-dashboard');tag(dashboard,'home');tag(trade,'trades');tag(brain,'brain');
 const top=main.querySelector('.top-panel'),chart=$('chart').closest('.panel'),evolution=$('evolutionPanel'),modules=main.lastElementChild,decision=right.querySelector('.decision-panel');
 tag(left,'markets');tag(top,'home markets');tag(chart,'chart');tag(evolution,'brain');tag(modules,'brain');
 tag(decision,'home chart');
 tag($('scenarioStatus').closest('details'),'chart');
 tag($('receiptPanel').closest('details'),'brain');
 tag($('forecastStatus').closest('details'),'chart');
 tag($('pressureStatus').closest('details'),'chart');
 for(const d of right.querySelectorAll(':scope > details'))if(!d.dataset.mbTabs)tag(d,'brain');
 layout.prepend(dashboard,trade,brain);
 const head=body.querySelector('header'),h=e('div',undefined,'mb-brand'),title=e('h1','MEGA PRO BRAIN'),sub=e('small','WEEX · PAPER ONLY');h.append(title,sub);
 const status=e('span','Загрузка…','mb-status muted'),install=e('button','Установить','mb-install'),help=e('p','Chrome: меню ⋮ → «Добавить на главный экран» → «Установить» (если доступно).','mb-help');help.hidden=true;
 install.type='button';const headerTools=e('div',undefined,'mb-header-tools');headerTools.append(status,install);
 const oldHead=head.firstElementChild;oldHead.classList.add('mb-old-head');const oldControls=head.lastElementChild;oldControls.classList.add('mb-old-controls');
 head.prepend(h,headerTools);head.append(help);
 const nav=e('nav',undefined,'mb-nav');nav.setAttribute('aria-label','Разделы MEGA PRO BRAIN');
 const items=[['home','⌂','Главная'],['markets','≋','Рынки'],['chart','▥','График'],['trades','▤','Сделки'],['brain','◎','Мозг']];
 const buttons={};for(const [id,icon,label] of items){const b=e('button');b.type='button';b.append(e('span',icon,'mb-nav-icon'),e('span',label));b.onclick=()=>show(id);buttons[id]=b;nav.append(b);}
 body.append(nav);let view='home',last=null,legacyHomeOpen=false,legacyTradeOpen=false,installEvent=null,financeOpen=false,tradeFinanceOpen=false,historyFilter='ALL',historyExpanded=false,historyLimit=10,scenarioExpanded=false;
 const accountOpen=new Map(),historyOpen=new Set();
 const auto=$('auto'),autoMarket=$('autoMarket'),live=$('liveEnabled'),book=$('bookEnabled'),memory=$('memoryEnabled');
 function show(id){
  if(!buttons[id])return;view=id;body.dataset.mbView=id;
  for(const [k,b] of Object.entries(buttons))b.setAttribute('aria-current',k===id?'page':'false');
  for(const node of layout.querySelectorAll('[data-mb-tabs]'))node.classList.toggle('mb-hidden',!node.dataset.mbTabs.split(' ').includes(id));
  // Existing terminal owns market/graph network logic. Enable its automatic
  // polling only while the matching view is visible; never launch a second poller.
  const wantChart=id==='chart';
  auto.checked=wantChart;
  if(!wantChart){book.checked=false;memory.checked=false;}
  if(live.checked!==wantChart){live.checked=wantChart;live.dispatchEvent(new Event('change'));}
  const wantMarkets=id==='markets';
  if(autoMarket.checked!==wantMarkets){autoMarket.checked=wantMarkets;autoMarket.dispatchEvent(new Event('change'));}
  if(wantChart){window.dispatchEvent(new Event('resize'));if(!$('refresh').disabled)$('refresh').click();}
  if(id==='brain'&&!$('evolutionRefresh').disabled)$('evolutionRefresh').click();
  window.scrollTo(0,0);
 }
 // Existing market and candidate buttons keep their handlers; open chart after selection.
 for(const box of [$('markets'),$('topWatches')])box.addEventListener('click',ev=>{if(ev.target.closest('button'))show('chart');});
 window.addEventListener('beforeinstallprompt',ev=>{ev.preventDefault();installEvent=ev;install.textContent='Установить';});
 window.addEventListener('appinstalled',()=>{installEvent=null;install.hidden=true;help.hidden=true;});
 if(window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true)install.hidden=true;
 install.onclick=async()=>{if(!installEvent){help.hidden=!help.hidden;return;}try{await installEvent.prompt();await installEvent.userChoice;}catch{help.hidden=false;}finally{installEvent=null;}};
 if('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js',{scope:'/'}).catch(()=>{help.hidden=false;});
 function renderPrimary(node,p,v,withHistory){
  if(!p){node.append(e('p','Новый тест #341 недоступен. Старый баланс не подставляется.','neutral'));return;}
  const hero=e('div',undefined,'mb-hero'),balance=e('div'),delta=e('div',undefined,'mb-delta');
  balance.append(e('small','Закрытый баланс · до funding'),e('div',usd(p.balance),'mb-balance'));
  delta.append(e('small','С начала теста'),e('b',(finite(p.net)&&p.net>0?'+':'')+usd(p.net),tone(p.net)));
  hero.append(balance,delta);node.append(hero);
  node.append(e('small',p.state+' · X1 · '+stamp(p.startAt)+' → '+stamp(p.endAt),'mb-meta'));
  const grid=e('div',undefined,'mb-grid');grid.append(tile('Рынки',number(v.recorded)+' / '+number(v.configured)),tile('Поз.',number(Number(!!p.position))),tile('Циклы',number(p.cycles)),tile('Сделки',number(p.trades)));node.append(grid);
  const fin=e('details');fin.append(e('summary','Баланс · риск · funding'),line('Старт',usd(p.initial)),line('Эквити до funding',usd(p.equity)),line('Просадка до funding',usd(p.drawdown)),line('Пропуски',number(p.missing)),line('Оценка с funding',usd(p.fundingBalance)),line('Покрытие funding',p.fundingCoverage??'—'),line('Реальные ордера',number(p.ordersSent)));node.append(fin);
  if(p.halt)node.append(e('p',p.halt,'neutral'));
  if(p.position){const q=p.position;node.append(line('Открытая модель',q.symbol+' · '+(q.d===1?'LONG':'SHORT')),line('Вход',number(q.entry)),line('Цена',number(q.mark)),line('Стоп',number(q.stop)),line('Время входа',stamp(q.first)));}
  if(p.pending)node.append(e('small','Ожидает входа: '+p.pending.symbol+' · '+(p.pending.d===1?'LONG':'SHORT'),'neutral'));
  if(!withHistory)return;
  node.append(e('h2','ЖУРНАЛ #341','mb-trade-heading'));
  if(!p.history.length)node.append(e('p','Закрытых сделок пока нет.','muted'));
  for(const h of p.history.slice().reverse()){const d=e('details',undefined,'mb-history-row');d.append(e('summary',h.symbol+' · '+h.direction+' · '+usd(h.netBeforeFunding)),line('Вход',stamp(h.entryAt)),line('Цена входа',number(h.entryPrice)),line('Выход',stamp(h.exitAt)),line('Цена выхода',number(h.exitPrice)),line('Комиссии',usd(h.fees)),line('Проскальзывание',usd(h.slippage)),line('Funding',h.fundingState??'—'),line('Причина',h.reason??'—'));node.append(d);}
 }
 function render(){
  const v=mobileView(last,Date.now()),p=v.portfolio;status.textContent=v.fresh?'● ONLINE':v.available?'● УСТАРЕЛО':'● НЕТ ДАННЫХ';status.className='mb-status '+(v.fresh?'green':'neutral');
  legacyHomeOpen=home.querySelector('.mb-legacy-home')?.open??legacyHomeOpen;
  legacyTradeOpen=tradeContent.querySelector('.mb-legacy-trade')?.open??legacyTradeOpen;
  financeOpen=home.querySelector('.mb-finance')?.open??financeOpen;
  tradeFinanceOpen=tradeContent.querySelector('.mb-trade-finance')?.open??tradeFinanceOpen;
  historyExpanded=tradeContent.querySelector('.mb-closed-history')?.open??historyExpanded;
  scenarioExpanded=tradeContent.querySelector('.mb-scenario-bridge')?.open??scenarioExpanded;
  for(const d of tradeContent.querySelectorAll('details[data-account]'))accountOpen.set(d.dataset.account,d.open);
  for(const d of tradeContent.querySelectorAll('details[data-history]')){if(d.open)historyOpen.add(d.dataset.history);else historyOpen.delete(d.dataset.history);}
  home.replaceChildren();tradeContent.replaceChildren();brainContent.replaceChildren();
  if(!v.available){for(const node of [home,tradeContent,brainContent])node.append(e('p','Серверные данные недоступны.','neutral'));return;}
  const meta=e('small',stamp(v.completedAt)+' · Берлин · '+(v.commit??'—'),'mb-meta');home.append(meta);
  if(!v.fresh)home.append(e('p','Последний сохранённый снимок, не актуальное состояние.','neutral'));
  const hero=e('div',undefined,'mb-hero'),balance=e('div'),delta=e('div',undefined,'mb-delta');
  balance.append(e('small','Закрытый баланс'),e('div',euro(p?.balance),'mb-balance'));
  delta.append(e('small','С начала теста'),e('b',signedEuro(p?.net),tone(p?.net)));
  hero.append(balance,delta);home.append(hero);
  const grid=e('div',undefined,'mb-grid');grid.append(tile('Рынки',number(v.recorded)+' / '+number(v.configured)),tile('Позиции',p?number(v.positions.filter(x=>x.state==='OPEN').length):'—'),tile('Циклы',number(v.cycles)),tile('Ранние',number(v.early)));home.append(grid);
  const finance=e('details',undefined,'mb-finance');finance.open=financeOpen;
  finance.append(e('summary','Баланс и маржа'),line('Стартовый капитал',euro(p?.initialEur)),line('Эквити',euro(p?.equity)),line('Открытый PnL',signedEuro(p?.unrealized),tone(p?.unrealized)),line('Свободная маржа',euro(p?.freeMargin)),line('Занятая маржа',euro(p?.reservedMargin)));home.append(finance);
  if(!p)home.append(e('p','ALL SIGNALS: состояние недоступно. Контрольный баланс не подменяет портфель.','neutral'));
  tradeContent.append(e('small','250 € на старте · отдельный виртуальный портфель','mb-trade-meta'));
  if(p){
   const hero=e('div',undefined,'mb-hero'),balance=e('div'),delta=e('div',undefined,'mb-delta');
   balance.append(e('small','Закрытый баланс'),e('div',euro(p.balance),'mb-balance'));
   delta.append(e('small','С начала теста'),e('b',signedEuro(p.net),tone(p.net)));
   hero.append(balance,delta);tradeContent.append(hero);
   const finance=e('details',undefined,'mb-trade-finance');finance.open=tradeFinanceOpen;
   finance.append(e('summary','Эквити · риск · состояние'),line('Эквити',euro(p.equity)),line('Запланированный риск',euro(p.reservedRisk)),line('Состояние',p.state??'—'));tradeContent.append(finance);
   tradeContent.append(e('h2','ПЯТЬ СЧЕТОВ','mb-trade-heading'));
   const labels=e('div',undefined,'mb-account-grid mb-account-labels');for(const t of ['Плечо','Баланс','Нетто','Поз.'])labels.append(e('span',t));tradeContent.append(labels);
   for(const a of v.accounts){
    const c=e('details',undefined,'mb-account mb-compact-account');c.dataset.account=String(a.leverage);
    const summary=e('summary',undefined,'mb-account-grid');summary.append(e('b','X'+a.leverage),e('b',euro(a.balance)),e('b',signedEuro(a.net),tone(a.net)),e('span',number(a.positions?.length)));c.append(summary);
    c.append(line('Свободно',euro(a.freeMargin)),line('Маржа',euro(a.reservedMargin)),line('Закрыто',number(a.closed)));
    if(a.halt)c.append(e('p',a.halt,'neutral'));
    for(const x of a.positions??[]){const pos=e('div',undefined,'mb-position');pos.append(e('b',x.symbol+' · '+x.direction,x.direction==='LONG'?'green':'red'),line('Статус',x.state),line('Вход',number(x.entry)),line('Цена',number(x.mark)),line('PnL',signedEuro(x.netEur),tone(x.netEur)),line('Маржа',euro(x.margin)));c.append(pos);}
    c.open=accountOpen.get(c.dataset.account)??((a.positions?.length??0)>0);tradeContent.append(c);
   }
   const active=openPositionsView(v),activePanel=e('section',undefined,'mb-open-panel'),activeHead=e('div',undefined,'mb-open-head');
   activeHead.append(e('h2','ОТКРЫТЫЕ ПОЗИЦИИ','mb-trade-heading'),e('b',active.available?number(active.open.length):'—','mb-open-count'));activePanel.append(activeHead);
   if(!v.fresh)activePanel.append(e('small','Последний сохранённый снимок · данные устарели','neutral'));
   if(!active.available)activePanel.append(e('p','Состояние позиций недоступно.','muted'));
   else {
    if(!active.open.length)activePanel.append(e('p',v.fresh?'Нет открытых позиций':'В сохранённом снимке нет открытых позиций','mb-open-empty'));
    else activePanel.append(line('PnL открытых позиций · расчётный',signedEuro(active.net),tone(active.net)));
    if(active.pending)activePanel.append(e('small','Ожидают входа: '+number(active.pending)+' · ещё не открыты','neutral'));
    for(const x of active.open){
     const c=e('article',undefined,'mb-open-position'),head=e('div',undefined,'mb-open-head');
     head.append(e('b',x.symbol+' · '+x.direction+' · X'+x.leverage,x.direction==='LONG'?'green':'red'),e('b',signedEuro(x.netEur),tone(x.netEur)));c.append(head);
     const prices=e('div',undefined,'mb-open-grid');
     for(const [label,value] of [['Вход',number(x.entry)],['Цена на снимке',number(x.mark)],['Вход · время',stamp(x.entryAt)],['В позиции',elapsedText(x.elapsed)]]){
      const cell=e('div');cell.append(e('small',label),e('b',value));prices.append(cell);
     }
     c.append(prices,e('small','Котировка: '+stamp(x.markAt)+' · виртуально'));activePanel.append(c);
    }
   }
   tradeContent.append(activePanel);
   const closedHistory=e('details',undefined,'mb-closed-history');closedHistory.open=historyExpanded;
   const totalClosed=v.accounts.every(a=>finite(a.closed))?v.accounts.reduce((n,a)=>n+a.closed,0):null;
   const closedSummary=e('summary',undefined,'mb-closed-summary'),closedTitle=e('div');
   closedTitle.append(e('b','ИСТОРИЯ ЗАКРЫТЫХ'),e('small','Закрыто: '+number(totalClosed)+' · доступно записей: '+number(v.history.length)));
   closedSummary.append(closedTitle,e('span','⌄','mb-closed-arrow'));closedHistory.append(closedSummary);
   const historyHead=e('div',undefined,'mb-history-head');historyHead.append(e('small','Фильтр истории'));
   const select=e('select',undefined,'mb-history-filter');select.setAttribute('aria-label','Фильтр истории по плечу');
   for(const [k,label] of [['ALL','Все счета'],...[2,5,10,20,50].map(x=>[String(x),'X'+x])]){const opt=e('option',label);opt.value=k;select.append(opt);}
   select.value=historyFilter;select.onchange=()=>{historyFilter=select.value;historyLimit=10;render();};historyHead.append(select);closedHistory.append(historyHead);
   const filteredHistory=v.history.filter(h=>historyFilter==='ALL'||String(h.leverage)===historyFilter);
   const history=filteredHistory.slice(0,historyLimit);
   if(!history.length)closedHistory.append(e('p','Закрытых записей пока нет.','muted'));
   for(const h of history){
    const c=e('details',undefined,'mb-history-row');c.dataset.history=[h.source,h.symbol,h.direction,h.leverage,h.first,h.exitAt].join('|');
    const summary=e('summary',undefined,'mb-history-summary'),left=e('div'),right=e('div',undefined,'mb-history-result');
    left.append(e('b',h.symbol+' · '+h.direction,h.direction==='LONG'?'green':'red'),e('small','X'+h.leverage+' · '+stamp(h.exitAt)));
    right.append(e('b',signedEuro(h.netEur),tone(h.netEur)),e('small',h.reason??'—'));summary.append(left,right);c.append(summary);
    c.append(line('Вход · время',stamp(h.first)),line('Вход · цена',number(h.entry)),line('Выход · время',stamp(h.exitAt)),line('Выход · цена',number(h.exit??h.exitPrice)),line('Объём позиции',euro(h.notional)),e('small',h.source));
    c.open=historyOpen.has(c.dataset.history);closedHistory.append(c);
   }
   closedHistory.append(e('small','Показано '+history.length+' из '+filteredHistory.length+' доступных записей. Контрольные сделки после перехода исключены.','mb-history-count'));
   if(history.length<filteredHistory.length){
    const more=e('button','Показать ещё '+Math.min(10,filteredHistory.length-history.length),'mb-history-more');
    more.type='button';more.onclick=()=>{historyLimit+=10;render();};closedHistory.append(more);
   }
   tradeContent.append(closedHistory);
   const bridge=last?.scenarioBridge,section=e('details',undefined,'mb-closed-history mb-scenario-bridge');section.open=scenarioExpanded;
   const title=e('summary',undefined,'mb-closed-summary'),info=e('div');
   info.append(e('b','SMART SCENARIO · ИССЛЕДОВАНИЕ'),e('small',bridge?'Модельных закрытий: '+number(bridge.closedCount)+' · открыто: '+number(bridge.openCount):'Журнал ещё не инициализирован'));
   title.append(info,e('span','⌄','mb-closed-arrow'));section.append(title);
   section.append(e('small','Результаты в процентах. Не входят в баланс ALL SIGNALS. Проверка допуска, без новых счетов и ордеров.'));
   if(!v.fresh||!bridge||!finite(bridge.slot)||Date.now()-bridge.slot>180000)section.append(e('small','Нет свежего состояния проверки','neutral'));
   const scenarioLabels={NOT_CHECKED_AT_TRIGGER:'Не проверялось в момент сигнала',NO_MATCHING_COMMON_RECEIPT:'Нет совпадающего общего сигнала',DIRECTION_CONFLICT:'Конфликт направления',DIFFERENT_ENTRY_TIME:'Разное время входа',COMMON_GATE_REJECTED:'Общий фильтр отклонил',COMMON_GATE_PASSED:'Общий фильтр пройден · не ордер',RISK_PLAN_UNAVAILABLE:'Риск не допускает',PORTFOLIO_UNAVAILABLE:'Портфель недоступен'};
   for(const r of (bridge?.records??[]).filter(r=>r.state==='CLOSED'||r.state==='OPEN'||r.state==='WAIT_ENTRY').slice(0,20)){
    const c=e('div',undefined,'mb-open-position'),h=e('div',undefined,'mb-open-head');
    const net=r.state==='CLOSED'?r.netBps:r.markNetBps;
    h.append(e('b',r.symbol+' · '+r.direction,r.direction==='LONG'?'green':'red'),e('b',finite(net)?(net>0?'+':'')+(net/100).toFixed(3)+'%':'—',tone(net)));c.append(h);
    c.append(e('small',(r.state==='CLOSED'?'Закрыта':r.state==='OPEN'?'Модель открыта':'Ожидает входа')+' · '+stamp(r.entryAt)+(r.fresh?'':' · сохранённая запись')));
    c.append(line('Вход',number(r.entry)),line(r.state==='CLOSED'?'Выход':'Цена на снимке',number(r.state==='CLOSED'?r.exit:r.mark)));
    if(r.exitAt)c.append(line('Время выхода',stamp(r.exitAt)));
    c.append(e('small',scenarioLabels[r.audit?.status]??'Проверка недоступна'));
    if(r.audit?.reasons?.length)c.append(e('small',r.audit.reasons.join(' · ')));
    c.append(e('small',Array.isArray(r.linkedLeverages)?r.linkedLeverages.length?'Совпадение в портфеле: '+r.linkedLeverages.map(x=>'X'+x).join(', '):'Совпадений в доступном журнале счетов нет':'Проверка счетов недоступна'));
    section.append(c);
   }
   tradeContent.append(section);
  }else tradeContent.append(e('p','Нет подтверждённого состояния ALL SIGNALS.','neutral'));
  // Primary and legacy experiments remain distinct; retain old controls in collapsed details.
  const primary=primaryPaperView(last),pilot=unifiedPilotMobileView(last);
  dashboard.querySelector('h2').textContent='MEGA #347 · ЕДИНЫЙ PAPER';trade.querySelector('h2').textContent='MEGA #347 · ВИРТУАЛЬНЫЕ СДЕЛКИ';
  for(const [node,cls,opened,history] of [[home,'mb-legacy-home',legacyHomeOpen,false],[tradeContent,'mb-legacy-trade',legacyTradeOpen,true]]){
   const old=e('details',undefined,cls);old.open=opened;old.append(e('summary','Предыдущий тест · ALL SIGNALS (EUR)'));
   while(node.firstChild)old.append(node.firstChild);
   if(!history){node.append(e('small',stamp(v.completedAt)+' · Берлин · '+(v.commit??'—'),'mb-meta'));if(!v.fresh)node.append(e('p','Снимок устарел.','neutral'));}
   if(!pilot)node.append(e('p','Единый тест #347: нет подтверждённой записи. Баланс #341 не подставляется.','neutral'));
   else {
    const hero=e('div',undefined,'mb-hero'),bal=e('div'),delta=e('div',undefined,'mb-delta');bal.append(e('small','Закрытый баланс · до funding'),e('div',usd(pilot.balance),'mb-balance'));delta.append(e('small','С начала теста'),e('b',usd(pilot.net),tone(pilot.net)));hero.append(bal,delta);node.append(hero,e('small',pilot.state+' · X1 · '+stamp(pilot.startAt)+' → '+stamp(pilot.endAt),'mb-meta'),e('small','Экспериментальная стратегия, не доказана прибыльность. Реальные ордера 0.','muted'));
    const g=e('div',undefined,'mb-grid');g.append(tile('Рынки',number(v.recorded)+' / '+number(v.configured)),tile('Поз.',number(pilot.positions.length)),tile('Циклы',number(pilot.cycles)),tile('Сделки',number(pilot.trades)));node.append(g,line('Ожидают входа',number(pilot.pending.length)),line('Эквити до funding',usd(pilot.equityBeforeFunding)),line('Просадка до funding',usd(pilot.maxDrawdownBeforeFunding)),line('Пропуски',number(pilot.missingCycles)),line('Кандидаты / допущены к проверке',number(pilot.offered)+' / '+number(pilot.admitted)));
    if(pilot.reason||pilot.halt)node.append(e('p',pilot.reason??pilot.halt,'neutral'));
    for(const p of pilot.positions){const d=e('details');d.append(e('summary',p.symbol+' · '+(p.d===1?'LONG':'SHORT')+' · '+usd(p.markNetBeforeFunding)),line('ID',p.id),line('Время входа',stamp(p.entryAt)),line('Вход',number(p.entryPrice)),line('Цена',number(p.mark)),line('SL',number(p.stop)),line('TP',number(p.target)),line('Объём',usd(p.notional)),line('Плановый риск',usd(p.plannedRisk)));node.append(d);}
    if(history){node.append(e('h2','ЖУРНАЛ #347','mb-trade-heading'));if(!pilot.history.length)node.append(e('p','Закрытых сделок пока нет.','muted'));for(const h of pilot.history.slice().reverse()){const d=e('details',undefined,'mb-history-row');d.append(e('summary',h.symbol+' · '+h.direction+' · '+usd(h.netBeforeFunding)),line('ID',h.id),line('Вход',stamp(h.entryAt)),line('Цена входа',number(h.entryPrice)),line('Выход',stamp(h.exitAt)),line('Цена выхода',number(h.exitPrice)),line('Причина',h.reason),line('Funding','Не проверен'));node.append(d);}const audit=e('details');audit.append(e('summary','Причины отклонений'));for(const [k,n] of Object.entries(pilot.reasons??{}))audit.append(line(k,number(n)));node.append(audit);}
   }
   const legacy341=e('details');legacy341.append(e('summary','Предыдущий тест #341 (USD)'));renderPrimary(legacy341,primary,v,history);node.append(legacy341,old);
  }
  const journal=unifiedExecutionView(last,Date.now());
  if(journal){
   const states={MODEL_ACTIVE:'Сопровождение модели',MODEL_CLOSED:'Модель закрыта',MODEL_SKIPPED:'Модель отклонена',WAIT_ENTRY_CHECK:'Проверка входа',MODEL_DATA_GAP:'Нет полной истории',CANCELLED:'Отменён',ENTRY_UNCONFIRMED:'Вход не подтверждён',MODEL_OUTCOME_UNAVAILABLE:'Нет результата'};
   const pctBps=x=>finite(x)?(x/100).toFixed(3)+'%':'—';
   const journalNode=e('section',undefined,'mb-card');journalNode.append(e('h2','MEGA · ОБЩИЙ ЖУРНАЛ МОДЕЛЕЙ'),e('small','Исследование · не позиции счёта #341 · '+(journal.fresh?'свежие данные':'данные устарели')));
   journalNode.append(line('SMART · активные',number(journal.counts.smartActive)),line('Общее исполнение · активные',number(journal.counts.rehearsalActive)),line('Общее исполнение · закрытые',number(journal.counts.rehearsalClosed)),line('Единый капитал',pilot?.state==='MODEL_RUNNING'?'Эксперимент #347 активен':'Проверка допуска не пройдена'));
   for(const r of journal.records.slice(0,12)){
    const c=e('details',undefined,'mb-account');c.append(e('summary',r.symbol+' '+r.direction+' · '+(states[r.execution?.state??r.smart?.state]??'Наблюдение')));
    c.append(e('small','ID '+r.id+' · '+(r.sources??[]).join(' / ')),line('Капитал #347',r.pilotExecution?.state??'Не выделен'),line('Общий допуск',r.commonState??'—'));
    if(r.planRejection)c.append(line('План отклонён',r.planRejection.reason));
    for(const [label,x] of [['SMART SCENARIO',r.smart],['Общее исполнение · DELAY_0',r.execution]])if(x){c.append(e('h3',label),line('Статус',states[x.state]??x.state),line('Время входа / проверки',stamp(x.entryAt??x.plannedEntryAt??r.plannedEntryAt)),line('Цена входа',number(x.entryPrice)),line('SL',number(x.stop)),line('TP',number(x.target)),line('Выход',number(x.exitPrice)),line('Время выхода',stamp(x.exitAt)),line('Модельный результат',pctBps(x.netBps??x.markNetBps),tone(x.netBps??x.markNetBps)));if(x.reason)c.append(line('Причина',x.reason));}
    journalNode.append(c);
   }
   tradeContent.insertBefore(journalNode,tradeContent.querySelector('.mb-legacy-trade'));
   home.insertBefore(e('p','Общий журнал: '+number(journal.counts.smartActive)+' SMART / '+number(journal.counts.rehearsalActive)+' общее модельное исполнение · капитал отдельно','mb-meta'),home.querySelector('.mb-legacy-home'));
  }
  brainContent.append(line('ALL SIGNALS · допущено',number(v.research?.admitted)),line('Завершено исследований',number(v.research?.finished)),line('Ранние наблюдения',number(v.early)),line('Упущенная прибыль · анализ',number(v.missed)),line('NEWS · найдено',number(v.news?.discovered)),line('NEWS · подтверждено',number(v.news?.verified)),line('Пропуски циклов контроля',number(v.missingCycles)),line('Контрольный баланс (отдельно)',euro(v.controlBalance)));
  brainContent.append(e('small','Подробные модули, фильтры, сравнения и журнал — ниже. Новые исследования не изменяют рабочие сигналы автоматически.'));
 }
 show('home');render();
 // Also mark saved information stale if the tab remains open and the server stops.
 setInterval(()=>{if(!document.hidden&&last&&mobileView(last,Date.now()).fresh===false&&status.textContent.includes('ONLINE'))render();},15000);
 return {onData(data){last=data;render();},onError(){last=null;render();}};
}
