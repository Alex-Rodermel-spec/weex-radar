import {renderPaper420,appendReports420} from './paper-epoch-420-view.mjs';
import {mobileView,openPositionsView,elapsedText,euro,signedEuro,number,usd,primaryPaperView,unifiedExecutionView,unifiedPilotMobileView,pilotTradeSections} from './mobile-brain-view.mjs';
import {MEMORY_SYMBOLS,MEMORY_GROUPS,memoryGroup} from './memory-universe.mjs';
import {createPaperLiveFeed,paintPaperLive,liveRole} from './paper-live-view.mjs';
import {renderCockpit,signedPct,tradeNetPct} from './mobile-cockpit-369.mjs';
import {study371,coverage371,tradeHistory371,decisionScope371,reasonText,select371,renderStudy371} from './mobile-workspace-371.mjs';
import {renderFinance372} from './financial-reporting-372-view.mjs';
import {renderEvolutionEvidence382} from './evolution-evidence-382-view.mjs';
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
 const dashboard=card('ПОРТФЕЛЬ · PAPER #420'),trade=card('СДЕЛКИ · PAPER #420'),brain=card('MEGA PRO BRAIN · ИССЛЕДОВАНИЕ');
 const marketPanel=card('ВСЕ '+MEMORY_SYMBOLS.length+' РЫНКОВ · MEGA');const marketContent=e('div');marketPanel.append(marketContent);tag(marketPanel,'markets');
 const home=e('div'),tradeContent=e('div'),brainContent=e('div');dashboard.append(home);trade.append(tradeContent);brain.append(brainContent);
 dashboard.classList.add('mb-dashboard');tag(dashboard,'home');tag(trade,'trades');tag(brain,'brain');
 const top=main.querySelector('.top-panel'),chart=$('chart').closest('.panel'),evolution=$('evolutionPanel'),modules=main.lastElementChild,decision=right.querySelector('.decision-panel');
 tag(left,'market-legacy');tag(top,'home markets');tag(chart,'chart');tag(evolution,'brain');tag(modules,'brain');
 tag(decision,'home chart');
 const decisionScope=e('div',undefined,'mb371-scope');decision.insertBefore(decisionScope,$('dynamicPlanPanel'));
 const chartSelect=select371('Инструмент графика',MEMORY_SYMBOLS.map(s=>[s,s]),$('symbol').textContent,s=>chartButton(s).click());chartSelect.classList.add('mb371-chart-select');chart.prepend(chartSelect);
 const traceDetails=e('details',undefined,'mb371-chart-details');traceDetails.append(e('summary','Сделки #420 и история модели'));const trace=$('paperTrace'),modelTrace=$('scenarioTrace');trace.before(traceDetails);traceDetails.append(trace,modelTrace);
 const indicatorDetails=e('details',undefined,'mb371-chart-details');indicatorDetails.append(e('summary','Индикаторы · настройки графика'));const overlays=$('overlays');overlays.before(indicatorDetails);indicatorDetails.append(overlays,$('adaptive').closest('label'));

 tag($('scenarioStatus').closest('details'),'chart');
 tag($('receiptPanel').closest('details'),'brain');
 tag($('forecastStatus').closest('details'),'chart');
 tag($('pressureStatus').closest('details'),'chart');
 for(const d of right.querySelectorAll(':scope > details'))if(!d.dataset.mbTabs)tag(d,'brain');
 // Keep every existing diagnostics node and its handlers; group technical detail
 // in a closed disclosure below the compact overview, without changing PC.
 const diagnostics=e('details',undefined,'panel mb369-diagnostics');diagnostics.append(e('summary','Подробная диагностика · все модули'));
 tag(diagnostics,'brain');
 for(const n of [evolution,modules,...right.querySelectorAll(':scope > details[data-mb-tabs="brain"]')])if(n&&n!==diagnostics)diagnostics.append(n);
 layout.prepend(dashboard,trade,brain,marketPanel,diagnostics);
 const head=body.querySelector('header'),h=e('div',undefined,'mb-brand'),title=e('h1','MEGA PRO BRAIN'),sub=e('small','WEEX · PAPER ONLY');h.append(title,sub);
 const status=e('span','Загрузка…','mb-status muted'),install=e('button','Установить','mb-install'),help=e('p','Chrome: меню ⋮ → «Добавить на главный экран» → «Установить» (если доступно).','mb-help');help.hidden=true;
 install.type='button';const headerTools=e('div',undefined,'mb-header-tools');headerTools.append(status,install);
 const oldHead=head.firstElementChild;oldHead.classList.add('mb-old-head');const oldControls=head.lastElementChild;oldControls.classList.add('mb-old-controls');
 head.prepend(h,headerTools);head.append(help);
 const nav=e('nav',undefined,'mb-nav');nav.setAttribute('aria-label','Разделы MEGA PRO BRAIN');
 const items=[['home','⌂','Главная'],['markets','≋','Рынки'],['chart','▥','График'],['trades','▤','Сделки'],['brain','◎','Мозг']];
 const buttons={};for(const [id,icon,label] of items){const b=e('button');b.type='button';b.append(e('span',icon,'mb-nav-icon'),e('span',label));b.onclick=()=>show(id);buttons[id]=b;nav.append(b);}
 body.append(nav);let view='home',last=null,legacyHomeOpen=false,legacyTradeOpen=false,installEvent=null,financeOpen=false,tradeFinanceOpen=false,historyFilter='ALL',historyExpanded=false,historyLimit=10,scenarioExpanded=false;
 const accountOpen=new Map(),historyOpen=new Set(),pilotOpen=new Map();
 const paperFeed=createPaperLiveFeed({paint:v=>{paintPaperLive(home,v);paintPaperLive(tradeContent,v);}});
 const liveVisible=()=>!document.hidden&&['home','trades'].includes(view);
 const syncPaperLive=()=>paperFeed.setEnabled(liveVisible());
 const financeState372={period:'DAY'};
 let pilotHistoryLimit=10,marketGroup='ALL',marketSearch='',studyGroup='ALL',studyPhase='TRAIN',tradeMode='CLOSED',tradeGroup='ALL',tradeDirection='ALL',tradeResult='ALL';
 function syncDecision(){const symbol=$('decisionSymbol').textContent.trim(),x=last?.paper420?decisionScope371(last,Date.now(),symbol):{status:"Нет свежих данных #420"};decisionScope.replaceChildren(e('b',x.status),e('small','SMART SCENARIO ниже — отдельная модель, не сделка активного капитала.'));if(x.reason)decisionScope.append(e('small','Текущее решение: '+x.reason));if(x.rejection)decisionScope.append(e('small','Последний отказ: '+x.rejection));const s=$('symbol').textContent.trim();if(MEMORY_SYMBOLS.includes(s))chartSelect.value=s;}
 const observer=new MutationObserver(syncDecision);observer.observe($('decisionSymbol'),{childList:true,characterData:true,subtree:true});observer.observe($('symbol'),{childList:true,characterData:true,subtree:true});
 function disclosure(key,label,defaultOpen=false,cls='mb-pilot-section'){
  const d=e('details',undefined,cls);d.dataset.pilotSection=key;d.open=pilotOpen.get(key)??defaultOpen;d.append(e('summary',label));return d;
 }
 function chartButton(symbol){const b=e('button','Открыть график · '+symbol,'mb-pilot-chart');b.type='button';b.onclick=()=>{const target=Array.from($('markets').querySelectorAll('button')).find(x=>x.firstElementChild?.textContent===symbol);if(target){target.click();if(view!=='chart')show('chart');}};return b;}
 const signedUsd=n=>finite(n)?(n>0?'+':'')+usd(n):'—';
 const side=p=>p.d===1?'LONG':'SHORT';
 const priceGrid=items=>{const grid=e('div',undefined,'mb-open-grid');for(const [name,value,role] of items){const cell=e('div'),b=e('b',value);if(role)liveRole(b,role);cell.append(e('small',name),b);grid.append(cell);}return grid;};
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
  syncPaperLive();window.scrollTo(0,0);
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
  for(const d of [...home.querySelectorAll('details[data-pilot-section]'),...tradeContent.querySelectorAll('details[data-pilot-section]'),...brainContent.querySelectorAll('details[data-pilot-section]')])pilotOpen.set(d.dataset.pilotSection,d.open);
  const astraOpened=brainContent.querySelector('.mb369-review')?.open??false,oldStudyOpened=brainContent.querySelector('.mb371-previous')?.open??false;const searchFocused=document.activeElement?.getAttribute('aria-label')==='Поиск инструмента',searchCursor=searchFocused?document.activeElement.selectionStart:null;
  home.replaceChildren();tradeContent.replaceChildren();brainContent.replaceChildren();marketContent.replaceChildren();
  if(last?.paper420){renderStudy371(brainContent,last,Date.now(),{group:studyGroup,phase:studyPhase,onGroup:x=>{studyGroup=x;render();},onPhase:x=>{studyPhase=x;render();}});}else{renderCockpit(brainContent,last,Date.now(),{refresh:()=>{if(!$('evolutionRefresh').disabled)$('evolutionRefresh').click();},studyRender:root=>renderStudy371(root,last,Date.now(),{group:studyGroup,phase:studyPhase,onGroup:x=>{studyGroup=x;render();},onPhase:x=>{studyPhase=x;render();}})});if(!last?.paper420)renderEvolutionEvidence382(brainContent,last);}syncDecision();
  const astraDetail=brainContent.querySelector('.mb369-review');if(astraDetail)astraDetail.open=astraOpened;const oldStudy=brainContent.querySelector('.mb371-previous');if(oldStudy)oldStudy.open=oldStudyOpened;
  sub.textContent='WEEX · '+(v.commit??'—')+' · PAPER ONLY';
  const marketData=last?.marketDesk,marketFresh=coverage371(last,Date.now()).fresh;const marketItems=new Map((marketData?.items??[]).map(x=>[x.symbol,x]));
  const labels={PAPER_OPEN:'Виртуальная позиция',PAPER_PENDING:'Проверка входа',WATCH:'Наблюдение',NO_ENTRY:'Нет входа',OUTSIDE_MODEL_SESSION:'Вне торговой сессии модели',PRICE_ONLY:'Только цена',NO_DATA:'Нет данных',STALE:'Данные устарели'};
  const groups={CRYPTO:'Криптовалюты',METALS:'Металлы',FX:'Валюты',EQUITY:'Акции'};
  const reasonLabel=x=>({POSITION_LIMIT:'Лимит открытых позиций',TARGET_BELOW_COST:'Цель не покрывает расходы',INVALIDATED_BEFORE_ENTRY:'План потерял актуальность',NO_COMMON_RECEIPT:'Нет общего кандидата',COMMON_INPUT_MISSING:'Нет свежего общего решения',MISSING_TIMEFRAME:'Не хватает данных таймфрейма',SHADOW_ONLY:'Только наблюдение',BOOK_NO_VOLUME_IN_BAND:'Нет объёма в рабочей зоне стакана',EXECUTED_VOLUME_UNAVAILABLE:'Нет подтверждённого объёма',NO_FRESH_SYNCHRONIZED_FEED:'Нет синхронных свежих данных',SPREAD_OR_BOOK:'Спред или стакан вне условий',DIRECTION_CONFLICT:'Конфликт направлений',DECISION_TOO_LATE:'Решение устарело'})[x]??x;
  const cover=coverage371(last,Date.now()),marketTools=e('div',undefined,'mb371-filters');
  marketTools.append(select371('Рыночная группа',[['ALL','Все '+MEMORY_SYMBOLS.length],...Object.entries(groups).map(([k,t])=>[k,t+' · '+MEMORY_GROUPS[k].length])],marketGroup,x=>{marketGroup=x;render();}));
  const search=e('input',undefined,'mb371-select');search.type='search';search.placeholder='Поиск инструмента';search.value=marketSearch;search.setAttribute('aria-label','Поиск инструмента');
  search.oninput=()=>{marketSearch=search.value;for(const row of marketContent.querySelectorAll('[data-market-symbol]'))row.hidden=!row.dataset.marketSymbol.includes(marketSearch.trim().toUpperCase());};marketTools.append(search);marketContent.append(marketTools);if(searchFocused){search.focus();if(searchCursor!==null)try{search.setSelectionRange(searchCursor,searchCursor);}catch{}}
  marketContent.append(e('b',cover.full===null?'Нет свежего покрытия':cover.full+' / '+cover.total+' · полное покрытие'));
  if(cover.fresh)for(const x of cover.exceptions)marketContent.append(e('small',x.symbol+' · '+reasonText(x.reason??x.coverage),'neutral'));
  marketContent.append(e('small',marketFresh?'Снимок '+stamp(marketData.slot)+' · Берлин · '+MEMORY_SYMBOLS.length+' инструментов · нажми рынок для графика':'Нет свежего общего снимка · список сохранён','mb-meta'));
  for(const [group,symbols] of Object.entries(MEMORY_GROUPS)){
   if(marketGroup!=='ALL'&&marketGroup!==group)continue;
   marketContent.append(e('h3',groups[group]+' · '+symbols.length,'mb-trade-heading'));
   for(const symbol of symbols){const x=marketItems.get(symbol),state=marketFresh?x?.state??'NO_DATA':'STALE',dir=marketFresh?x?.direction:null;const b=chartButton(symbol);b.className='mb-market-row';b.dataset.marketSymbol=symbol;b.hidden=!symbol.includes(marketSearch.trim().toUpperCase());b.replaceChildren();const l=e('div'),r=e('div');l.append(e('b',symbol),e('small',labels[state]??state));r.append(e('b',dir??'—',dir==='LONG'?'green':dir==='SHORT'?'red':'muted'),e('small',number(x?.price)+(marketFresh?(x?.coverage==='PRICE_ONLY'?' · только цена':' · M1'):' · старый снимок')));b.append(l,r);if(marketFresh&&(x?.reason||x?.lastRejection))b.append(e('small',x.reason?reasonLabel(x.reason):('Последнее отклонение: '+reasonLabel(x.lastRejection.reason)+' · '+stamp(x.lastRejection.at)),'mb-market-reason'));marketContent.append(b);}
  }
  if(!v.available){for(const node of [home,tradeContent])node.append(e('p',loadFailed?'Нет связи с сервером. Повторите обновление.':'Загружаем сделки #420…','neutral'));return;}
  if(last?.paper420){
   const pilot=last.paper420;
   renderPaper420(home,last,{journal:false,section:(key,t,open)=>disclosure('home420/'+key,t,open)});
   if(!finite(pilot.balance)||pilot.policy!=='weex-paper-epoch-420-v1'||pilot.notTrade!==true||pilot.ordersSent!==0||pilot.margin!==50||pilot.initial!==1000){
    renderPaper420(tradeContent,last,{journal:false});return;
   }
   const node=tradeContent,history=true,prefix='trades420';
   const q={open:pilot.positions,pending:pilot.pending,history:pilot.history.slice().reverse()};
   if(pilot.managedSince)node.append(e('small','#422 · новые позиции без таймера · TP1 50% · трейлинг','mb-meta'));
   const g=e('div',undefined,'mb-grid');
   g.append(tile('Баланс',euro(pilot.balance)),tile('Нетто',signedEuro(pilot.net),tone(pilot.net)),tile('Маржа',euro(pilot.margin)),tile('Win rate',pilot.trades?(100*pilot.wins/pilot.trades).toFixed(1)+'%':'—'));
   node.append(g,e('small',(v.fresh?'Снимок ':'Устаревший снимок ')+stamp(last.completedAt)+' · Берлин · до funding','mb-meta'));
   if(pilot.halt||pilot.state!=='MODEL_RUNNING')node.append(e('p',pilot.halt??pilot.state,'neutral'));
   const active=disclosure(prefix+'/positions','Открытые позиции · '+q.open.length,true);
   if(!q.open.length)active.append(e('p','Нет открытых позиций.','muted'));
   for(const p of q.open){
    const c=e('article',undefined,'mb-open-position mb-pilot-position'),h=e('div',undefined,'mb-open-head');
    h.append(e('b',p.symbol+' · '+side(p)+' · ×'+p.leverage),e('b',signedEuro(p.markNetBeforeFunding),tone(p.markNetBeforeFunding)));
    c.append(h,priceGrid([['Цена входа',number(p.entryPrice)],['Цена на снимке',number(p.mark)],['Вход · Берлин',stamp(p.entryAt)],['Маржа',euro(p.margin)],['SL',number(p.activeStop??p.stop)],['TP1 / TP2',number(p.take1)+' / '+number(p.target)],['Остаток',p.partialAt?'50%':'100%'],['Управление',p.mode??p.arm]]),line('Объём',euro(p.notional)),line('Плановый риск',euro(p.plannedRisk)),chartButton(p.symbol));active.append(c);
   }
    if(history){const tabs=e('div',undefined,'mb371-tabs');for(const [k,t] of [['OPEN','Открытые ('+q.open.length+')'],['CLOSED','Закрытые ('+q.history.length+')']]){const b=e('button',t);b.type='button';b.setAttribute('aria-pressed',String(tradeMode===k));b.onclick=()=>{tradeMode=k;render();};tabs.append(b);}node.append(tabs);}
    if(!history||tradeMode==='OPEN')node.append(active);
    if(history||q.pending.length){
     const wait=disclosure(prefix+'/pending/'+tradeMode,'Ожидают проверки · '+q.pending.length,tradeMode==='OPEN');wait.append(e('small','Плановое время проверки, не гарантированный вход. Капитал ещё не выделен.'));
     if(!q.pending.length)wait.append(e('p','Нет ожидающих кандидатов.','muted'));
     for(const p of q.pending){const d=disclosure(prefix+'/pending/'+p.id,p.symbol+' · '+side(p)+' · '+stamp(p.scheduledAt),false,'mb-pilot-detail');d.append(line('Плановая проверка',stamp(p.scheduledAt)),line('Условный уровень',number(p.level)),line('SL',number(p.stop)),line('TP',number(p.target)),line('Источник',p.source??'—'),chartButton(p.symbol));wait.append(d);}node.append(wait);
    }
    if(history&&tradeMode==='CLOSED'){
     const filters=e('div',undefined,'mb371-filters');filters.append(select371('Группа сделок',[['ALL','Все рынки'],...Object.entries(groups)],tradeGroup,x=>{tradeGroup=x;pilotHistoryLimit=10;render();}),select371('Направление',[['ALL','LONG / SHORT'],['LONG','LONG'],['SHORT','SHORT']],tradeDirection,x=>{tradeDirection=x;pilotHistoryLimit=10;render();}),select371('Результат',[['ALL','Все результаты'],['WIN','Прибыль'],['LOSS','Убыток'],['FLAT','Ноль']],tradeResult,x=>{tradeResult=x;pilotHistoryLimit=10;render();}));node.append(filters);
     const filtered=tradeHistory371(q.history,{group:tradeGroup,direction:tradeDirection,result:tradeResult});
     const closed=disclosure(prefix+'/history','Закрытые · '+filtered.length+' из '+number(pilot.trades),true);if(!filtered.length)closed.append(e('p','Нет сделок по выбранным фильтрам.','muted'));
     for(const h of filtered.slice(0,pilotHistoryLimit)){const d=disclosure(prefix+'/history/'+h.id,h.symbol+' · '+h.direction+' · '+signedEuro(h.netBeforeFunding),false,'mb-pilot-detail');const preview=e('div',undefined,'mb371-trade-preview');preview.append(e('small','Вход '+number(h.entryPrice)+' · '+stamp(h.entryAt)),e('small','Выход '+number(h.exitPrice)+' · '+stamp(h.exitAt)),e('b',signedPct(tradeNetPct(h.netBeforeFunding,h.notional))+' · '+(h.reason??'—'),tone(h.netBeforeFunding)));d.firstElementChild.append(preview);d.append(line('Вход · Берлин',stamp(h.entryAt)),line('Цена входа',number(h.entryPrice)),line('Выход · Берлин',stamp(h.exitAt)),line('Цена выхода',number(h.exitPrice)),line('SL',number(h.stop)),line('TP',number(h.target)),line('Net / объём',signedPct(tradeNetPct(h.netBeforeFunding,h.notional)),tone(h.netBeforeFunding)),line('Модельные расходы',euro(finite(h.costBps)&&finite(h.notional)?h.costBps*h.notional/10000:null)),line('Причина',h.reason),line('Funding','Не проверен'),line('Маржа / плечо',euro(h.margin)+' / ×'+h.leverage),line('Объём',euro(h.notional)),line('Стресс',signedEuro(h.stressBeforeFunding)),line('Стратегия',h.mode??h.arm),line('TP1 · 50%',stamp(h.partialAt)),line('Средняя цена выхода',number(h.effectiveExitPrice??h.exitPrice)),line('ID',h.id),chartButton(h.symbol));closed.append(d);}
     if(filtered.length>pilotHistoryLimit){const more=e('button','Показать ещё 10','mb-history-more');more.type='button';more.onclick=()=>{pilotHistoryLimit+=10;render();};closed.append(more);}node.append(closed);
    }
   const account=disclosure(prefix+'/account','Баланс · эквити · риск');
   account.append(line('Начальный капитал',euro(pilot.initial)),line('Эквити',euro(pilot.equity)),line('Открытый PnL',signedEuro(pilot.equity-pilot.balance)),line('Занятая маржа',euro(pilot.margin*q.open.length)),line('Свободно с резервом',euro(pilot.balance-q.open.reduce((a,b)=>a+b.reserved,0))),line('Просадка',euro(pilot.drawdown)),line('Прибыльных / убыточных',pilot.wins+' / '+pilot.losses));
   node.append(account);
   appendReports420(node,pilot,(key,t)=>disclosure(prefix+'/'+key,t));
   paperFeed.setSnapshot(null);return;
  }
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
    const hero=e('div',undefined,'mb-hero'),bal=e('div'),delta=e('div',undefined,'mb-delta');bal.append(e('small','Закрытый баланс · до funding'),e('div',usd(pilot.balance),'mb-balance'));delta.append(e('small','С начала теста'),e('b',signedUsd(pilot.net),tone(pilot.net)),e('small',signedPct(tradeNetPct(pilot.net,pilot.initial)),tone(pilot.net)));hero.append(bal,delta);node.append(hero,e('small',pilot.adaptive?pilot.state+' · X'+(pilot.leverage??1)+' · '+(pilot.capacityMode?'динамические позиции · риск 0,5%':'до '+(pilot.maxConcurrent??1)+' поз.')+' · '+pilot.adaptive.active+' · '+pilot.adaptive.status:pilot.state+' · X'+(pilot.leverage??1)+' · '+(pilot.capacityMode?'динамические позиции · риск 0,5%':'до '+(pilot.maxConcurrent??1)+' поз.')+' · '+stamp(pilot.startAt)+' → '+stamp(pilot.endAt),'mb-meta'),e('small','Эксперимент: funding и ликвидация не проверены. Реальные ордера 0.','muted'));
    const report=e('section',undefined,'fin372-card');report.id=history?'financial372-trades':'financial372-home';node.append(report);renderFinance372(report,last,Date.now(),{compact:!history,state:financeState372,onOpen:()=>{show('trades');render();$('financial372-trades')?.scrollIntoView({block:'start'});}});
    if(pilot.adaptive)node.append(line('Первый тест #347 · закрытый баланс',usd(pilot.adaptive.frozenTrial.balance)),line('Первый тест завершён',stamp(pilot.adaptive.frozenTrial.endAt)),line('Текущая стратегия',pilot.adaptive.active),line('Ёмкость',pilot.capacityMode?'По риску / 1 на рынок':number(pilot.maxConcurrent)));
    const q=pilotTradeSections(pilot,v.completedAt),prefix=history?'trades':'home';
    const g=e('div',undefined,'mb-grid');g.append(tile('Рынки',number(v.recorded)+' / '+number(v.configured)),tile('Открыто',number(q.open.length)),tile('Закрыто',number(pilot.trades)),tile('Win rate',pilot.trades>0&&finite(pilot.wins)?(100*pilot.wins/pilot.trades).toFixed(1)+'%':'—'));const equityLine=line('Эквити до funding',usd(pilot.equityBeforeFunding)),netLine=line('Открытый PnL',signedUsd(q.openNet),tone(q.openNet));liveRole(equityLine.lastElementChild,'equity');liveRole(netLine.lastElementChild,'total');node.append(g,e('small','Ожидают проверки: '+number(q.pending.length)+' · ещё не открыты','mb-meta'),liveRole(e('small','LIVE · подключение','mb-meta'),'status'),equityLine,netLine);
    if(!v.fresh)node.append(e('p','Последний сохранённый снимок. Данные не актуальны.','neutral'));
    if(pilot.reason||pilot.halt)node.append(e('p',pilot.reason??pilot.halt,'neutral'));
    const active=disclosure(prefix+'/positions','Открытые позиции · '+q.open.length,true);
    if(!q.open.length)active.append(e('p','Нет открытых позиций.','muted'));
    for(const p of q.open){
     const c=e('article',undefined,'mb-open-position mb-pilot-position'),h=e('div',undefined,'mb-open-head');c.dataset.paperLiveId=p.id;h.append(e('b',p.symbol+' · '+side(p)+' · X'+(p.leverage??1),side(p)==='LONG'?'green':'red'),liveRole(e('b',signedUsd(p.markNetBeforeFunding),tone(p.markNetBeforeFunding)),'pnl'));c.append(h,priceGrid([['Цена входа',number(p.entryPrice)],['Текущая оценка',number(p.mark),'price'],['Вход · Берлин',stamp(p.entryAt)],['В позиции',elapsedText(p.elapsed),'elapsed'],['Net / объём',signedPct(tradeNetPct(p.markNetBeforeFunding,p.notional)),'return']]),liveRole(e('small','Серверный снимок','mb-meta'),'source'));
     const d=disclosure(prefix+'/position/'+p.id,'Подробнее · SL / TP / риск',false,'mb-pilot-detail');d.append(line('SL',number(p.stop),'red'),line('TP',number(p.target),'green'),line('Объём',usd(p.notional)),line('Плановый риск',usd(p.plannedRisk)),line('ID',p.id));c.append(d,chartButton(p.symbol));active.append(c);
    }
    if(!history){const s=study371(last,Date.now()),box=e('section',undefined,'mb371-home-study');box.append(e('b','SELF EVOLUTION #370'),line('Фаза',s.fresh?s.phase??'—':s.available?'Снимок устарел':'Нет данных'),line('Циклы / завершено',number(s.cycles)+' / '+number(s.resolved)),line('В портфеле',number(s.active)+'/8'),line('Реплей #370',s.fresh&&last?.entryExitReplay?.slot===last?.entryExit370?.slot&&['EXACT_STATE_MATCH','EXACT_SEED_MATCH'].includes(last.entryExitReplay.state)?'Совпадение':'Не подтверждён на снимке'));const more=e('button','Открыть мозг','mb-history-more');more.type='button';more.onclick=()=>show('brain');box.append(more);node.append(box);}
    if(history){const tabs=e('div',undefined,'mb371-tabs');for(const [k,t] of [['OPEN','Открытые ('+q.open.length+')'],['CLOSED','Закрытые ('+q.history.length+')']]){const b=e('button',t);b.type='button';b.setAttribute('aria-pressed',String(tradeMode===k));b.onclick=()=>{tradeMode=k;render();};tabs.append(b);}node.append(tabs);}
    if(!history||tradeMode==='OPEN')node.append(active);
    if(history||q.pending.length){
     const wait=disclosure(prefix+'/pending','Ожидают проверки · '+q.pending.length,!history||tradeMode==='OPEN');wait.append(e('small','Плановое время проверки, не гарантированный вход. Капитал ещё не выделен.'));
     if(!q.pending.length)wait.append(e('p','Нет ожидающих кандидатов.','muted'));
     for(const p of q.pending){const d=disclosure(prefix+'/pending/'+p.id,p.symbol+' · '+side(p)+' · '+stamp(p.scheduledAt),false,'mb-pilot-detail');d.append(line('Плановая проверка',stamp(p.scheduledAt)),line('Условный уровень',number(p.level)),line('SL',number(p.stop)),line('TP',number(p.target)),line('Источник',(p.sources??[]).join(' / ')||'—'),chartButton(p.symbol));wait.append(d);}node.append(wait);
    }
    if(history&&tradeMode==='CLOSED'){
     const filters=e('div',undefined,'mb371-filters');filters.append(select371('Группа сделок',[['ALL','Все рынки'],...Object.entries(groups)],tradeGroup,x=>{tradeGroup=x;pilotHistoryLimit=10;render();}),select371('Направление',[['ALL','LONG / SHORT'],['LONG','LONG'],['SHORT','SHORT']],tradeDirection,x=>{tradeDirection=x;pilotHistoryLimit=10;render();}),select371('Результат',[['ALL','Все результаты'],['WIN','Прибыль'],['LOSS','Убыток'],['FLAT','Ноль']],tradeResult,x=>{tradeResult=x;pilotHistoryLimit=10;render();}));node.append(filters);
     const filtered=tradeHistory371(q.history,{group:tradeGroup,direction:tradeDirection,result:tradeResult});
     const closed=disclosure(prefix+'/history','Закрытые · '+filtered.length+' из '+number(pilot.trades),true);if(!filtered.length)closed.append(e('p','Закрытых сделок пока нет.','muted'));
     for(const h of filtered.slice(0,pilotHistoryLimit)){const d=disclosure(prefix+'/history/'+h.id,h.symbol+' · '+h.direction+' · '+signedUsd(h.netBeforeFunding),false,'mb-pilot-detail');const preview=e('div',undefined,'mb371-trade-preview');preview.append(e('small','Вход '+number(h.entryPrice)+' · '+stamp(h.entryAt)),e('small','Выход '+number(h.exitPrice)+' · '+stamp(h.exitAt)),e('b',signedPct(tradeNetPct(h.netBeforeFunding,h.notional))+' · '+(h.reason??'—'),tone(h.netBeforeFunding)));d.firstElementChild.append(preview);d.append(line('Вход · Берлин',stamp(h.entryAt)),line('Цена входа',number(h.entryPrice)),line('Выход · Берлин',stamp(h.exitAt)),line('Цена выхода',number(h.exitPrice)),line('SL',number(h.stop)),line('TP',number(h.target)),line('Net / объём',signedPct(tradeNetPct(h.netBeforeFunding,h.notional)),tone(h.netBeforeFunding)),line('Модельные расходы',usd(finite(h.costBps)&&finite(h.notional)?h.costBps*h.notional/10000:null)),line('Причина',h.reason),line('Funding','Не проверен'),line('ID',h.id),chartButton(h.symbol));closed.append(d);}
     if(filtered.length>pilotHistoryLimit){const more=e('button','Показать ещё 10','mb-history-more');more.type='button';more.onclick=()=>{pilotHistoryLimit+=10;render();};closed.append(more);}node.append(closed);
    }
    const stats=disclosure(prefix+'/stats','Статистика · риск · причины');stats.append(line('Циклы',number(pilot.cycles)),line('Пропуски',number(pilot.missingCycles)),line('Просадка до funding',usd(pilot.maxDrawdownBeforeFunding)),line('Кандидаты / допущены к проверке',number(pilot.offered)+' / '+number(pilot.admitted)),line('Прибыльных / убыточных',number(pilot.wins)+' / '+number(pilot.losses)),line('Funding','Не подтверждён'));for(const [k,n] of Object.entries(pilot.reasons??{}))stats.append(line(k,number(n)));node.append(stats);
   }
   const archives=disclosure((history?'trades':'home')+'/archives','Архив · предыдущие эксперименты');
   const legacy341=disclosure((history?'trades':'home')+'/legacy341','Предыдущий тест #341 (USD)',false,'mb-pilot-detail');renderPrimary(legacy341,primary,v,history);archives.append(legacy341,old);node.append(archives);
  }
  const journal=unifiedExecutionView(last,Date.now());
  if(journal){
   const states={MODEL_ACTIVE:'Сопровождение модели',MODEL_CLOSED:'Модель закрыта',MODEL_SKIPPED:'Модель отклонена',WAIT_ENTRY_CHECK:'Проверка входа',MODEL_DATA_GAP:'Нет полной истории',CANCELLED:'Отменён',ENTRY_UNCONFIRMED:'Вход не подтверждён',MODEL_OUTCOME_UNAVAILABLE:'Нет результата'};
   const pctBps=x=>finite(x)?(x/100).toFixed(3)+'%':'—';
   const journalNode=disclosure('trades/research','Исследования · общий журнал моделей');journalNode.append(e('small','Исследовательские модели не являются позициями капитала #347. Выделение капитала указано отдельно. · '+(journal.fresh?'свежие данные':'данные устарели')));
   journalNode.append(line('SMART · активные',number(journal.counts.smartActive)),line('Общее исполнение · активные',number(journal.counts.rehearsalActive)),line('Общее исполнение · закрытые',number(journal.counts.rehearsalClosed)),line('Единый капитал',pilot?.state==='MODEL_RUNNING'?'Эксперимент #347 активен':'Проверка допуска не пройдена'));
   for(const r of journal.records.slice(0,12)){
    const c=disclosure('trades/research/'+r.id,r.symbol+' '+r.direction+' · '+(states[r.execution?.state??r.smart?.state]??'Наблюдение'),false,'mb-account');
    c.append(e('small','ID '+r.id+' · '+(r.sources??[]).join(' / ')),line('Капитал #347',r.pilotExecution?.state??'Не выделен'),line('Общий допуск',r.commonState??'—'));
    if(r.planRejection)c.append(line('План отклонён',r.planRejection.reason));
    for(const [label,x] of [['SMART SCENARIO',r.smart],['Общее исполнение · DELAY_0',r.execution]])if(x){c.append(e('h3',label),line('Статус',states[x.state]??x.state),line('Время входа / проверки',stamp(x.entryAt??x.plannedEntryAt??r.plannedEntryAt)),line('Цена входа',number(x.entryPrice)),line('SL',number(x.stop)),line('TP',number(x.target)),line('Выход',number(x.exitPrice)),line('Время выхода',stamp(x.exitAt)),line('Модельный результат',pctBps(x.netBps??x.markNetBps),tone(x.netBps??x.markNetBps)));if(x.reason)c.append(line('Причина',x.reason));}
    journalNode.append(c);
   }
   tradeContent.insertBefore(journalNode,tradeContent.querySelector('[data-pilot-section="trades/archives"]'));
  }
  const ps=last?.profitStudy;if(ps){const d=disclosure('brain/profitStudy','SMART ENTRY / EXIT · TIME #356 · '+ps.state,false);d.append(e('small','Исследование 15–240 минут, не сделки портфеля. Стоп / разворот / защита прибыли, одинаковые расходы.'),line('Кандидаты',number(ps.offered)),line('Завершено',number(ps.resolved)),line('В проверке',number(ps.pending)),line('Пропуски',number(ps.missingCycles)),line('Номинант',ps.candidate??'—'));for(const [k,a] of Object.entries(ps.cohorts?.[ps.phase]??{}))d.append(line(k,number(a.measured)+' · '+number(Math.round(a.net))+' bps · стресс '+number(Math.round(a.stress)),tone(a.stress)));brainContent.append(d);}
  const lev=last?.leverageShadow;if(lev){const d=disclosure('brain/leverageShadow','ADAPTIVE LEVERAGE #354 · '+lev.state,false);d.append(e('small','X1–X50 · исследование, не сделки портфеля. Маржа $5 / риск $0,25. Funding и ликвидация не проверены.'),line('Кандидаты',number(lev.offered)),line('Завершено',number(lev.resolved)),line('В проверке',number(lev.pending)),line('Выбор',Object.entries(lev.selectionCounts??{}).map(([k,v])=>k+': '+v).join(' · ')||'—'));for(const [k,a] of Object.entries(lev.cohorts?.[lev.phase]??{}))d.append(line(k,number(a.riskMeasured)+' · '+signedUsd(a.riskNet)+' · отказ '+number(a.bufferRejected),tone(a.riskNet)));brainContent.append(d);}
  const ds=last?.decisionDesk;if(ds){const d=disclosure('brain/decisionDesk','ENTRY OPTIMIZER · '+ds.state,false);d.append(e('small','Сравнение моделей, не отдельные счета. Общий плановый риск 0,5%. Номинант '+(ds.nomination??'ещё не выбран')),line('Активный вариант исследования',ds.governance?.active??'BASE_1'),line('Контроль',ds.governance?.status??'BASELINE'),line('Следующая фаза',stamp(ds.phaseEnd)),e('small','После завершения первого теста только подтверждённые варианты могут применяться к виртуальному счёту; реальные ордера отключены.'));for(const [k,a] of Object.entries(ds.arms??{}))d.append(line(k,number(a.trades)+' сделок · '+signedUsd(a.net),tone(a.net)));brainContent.append(d);}
  const oldBrain=disclosure('brain/oldMetrics','Архивные исследования · подробные счётчики');
  oldBrain.append(line('ALL SIGNALS · допущено',number(v.research?.admitted)),line('Завершено исследований',number(v.research?.finished)),line('Ранние наблюдения',number(v.early)),line('Упущенная прибыль · анализ',number(v.missed)),line('NEWS · найдено',number(v.news?.discovered)),line('NEWS · подтверждено',number(v.news?.verified)),line('Пропуски циклов контроля',number(v.missingCycles)),line('Контрольный баланс (отдельно)',euro(v.controlBalance)));
  brainContent.append(oldBrain);
  brainContent.append(e('small','Подробные модули, фильтры, сравнения и журнал — ниже. Новые исследования не изменяют рабочие сигналы автоматически.'));paperFeed.tick();
 }
 let loadFailed=false;
 const retry=e('button','Обновить сделки','mb-history-more');retry.type='button';retry.onclick=()=>$('evolutionRefresh').click();trade.append(retry);
 function unavailable(){
  loadFailed=true;
  if(last?.paper420)last={...last,state:'STALE'};else last=null;
  paperFeed.setSnapshot(null);render();
 }
 show('home');render();
 // Also mark saved information stale if the tab remains open and the server stops.
 setInterval(()=>{if(!document.hidden&&last&&mobileView(last,Date.now()).fresh===false&&status.textContent.includes('ONLINE'))render();},15000);
 setInterval(()=>{if(liveVisible())paperFeed.tick();},1000);
 document.addEventListener('visibilitychange',syncPaperLive);window.addEventListener('pagehide',()=>paperFeed.stop());window.addEventListener('pageshow',syncPaperLive);
 return {includeReplay:()=>view==='brain'||view==='home',onData(data){if(!data?.paper420)return unavailable();loadFailed=false;last=data;paperFeed.setSnapshot(null);render();},onError:unavailable};
}
