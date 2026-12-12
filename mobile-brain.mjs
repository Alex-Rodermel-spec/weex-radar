import {mobileView,euro,signedEuro,number} from './mobile-brain-view.mjs';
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
 const dashboard=card('ПОРТФЕЛЬ · ALL SIGNALS'),trade=card('ALL SIGNALS · ВИРТУАЛЬНЫЕ СДЕЛКИ'),brain=card('MEGA PRO BRAIN · ИССЛЕДОВАНИЕ');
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
 body.append(nav);let view='home',last=null,installEvent=null,financeOpen=false;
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
 function render(){
  const v=mobileView(last,Date.now()),p=v.portfolio;status.textContent=v.fresh?'● ONLINE':v.available?'● УСТАРЕЛО':'● НЕТ ДАННЫХ';status.className='mb-status '+(v.fresh?'green':'neutral');
  financeOpen=home.querySelector('.mb-finance')?.open??financeOpen;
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
  tradeContent.append(e('small','Альтернативная ветка 250 €. Не складывать с контрольными счетами. Только виртуальные сделки.'));
  if(p){
   tradeContent.append(line('Баланс',euro(p.balance)),line('Эквити',euro(p.equity)),line('Запланированный риск',euro(p.reservedRisk)),line('Состояние',p.state??'—'));
   for(const a of v.accounts){const c=e('details',undefined,'mb-account');c.append(e('summary','X'+a.leverage+' · '+euro(a.balance)+' · '+number(a.positions?.length)+' поз.'));c.append(line('Чистый результат',signedEuro(a.net),tone(a.net)),line('Свободно',euro(a.freeMargin)),line('Маржа',euro(a.reservedMargin)),line('Закрыто',number(a.closed)));if(a.halt)c.append(e('p',a.halt,'neutral'));for(const x of a.positions??[]){const pos=e('div',undefined,'mb-position');pos.append(e('b',x.symbol+' · '+x.direction,x.direction==='LONG'?'green':'red'),line('Статус',x.state),line('Вход',number(x.entry)),line('Цена',number(x.mark)),line('PnL',signedEuro(x.netEur),tone(x.netEur)),line('Маржа',euro(x.margin)));c.append(pos);}c.open=(a.positions?.length??0)>0;tradeContent.append(c);}
   tradeContent.append(e('h2','История · последние записи'));
   if(!v.history.length)tradeContent.append(e('p','Закрытых записей пока нет.','muted'));
   for(const h of v.history.slice(0,30)){const c=e('div',undefined,'mb-position');c.append(e('b',h.symbol+' · '+h.direction+' · X'+h.leverage,h.direction==='LONG'?'green':'red'),line('Нетто',signedEuro(h.netEur),tone(h.netEur)),line('Выход',stamp(h.exitAt)),e('small',h.reason+' · '+h.source));tradeContent.append(c);}
   tradeContent.append(e('small','Показаны последние 30 доступных записей; полные счётчики — выше. Старые контрольные сделки после перехода исключены.'));
  }else tradeContent.append(e('p','Нет подтверждённого состояния ALL SIGNALS.','neutral'));
  brainContent.append(line('ALL SIGNALS · допущено',number(v.research?.admitted)),line('Завершено исследований',number(v.research?.finished)),line('Ранние наблюдения',number(v.early)),line('Упущенная прибыль · анализ',number(v.missed)),line('NEWS · найдено',number(v.news?.discovered)),line('NEWS · подтверждено',number(v.news?.verified)),line('Пропуски циклов контроля',number(v.missingCycles)),line('Контрольный баланс (отдельно)',euro(v.controlBalance)));
  brainContent.append(e('small','Подробные модули, фильтры, сравнения и журнал — ниже. Новые исследования не изменяют рабочие сигналы автоматически.'));
 }
 show('home');render();
 // Also mark saved information stale if the tab remains open and the server stops.
 setInterval(()=>{if(!document.hidden&&last&&mobileView(last,Date.now()).fresh===false&&status.textContent.includes('ONLINE'))render();},15000);
 return {onData(data){last=data;render();},onError(){last=null;render();}};
}
