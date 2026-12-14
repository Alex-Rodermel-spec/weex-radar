// Desktop-only renderer. All values come from saved server aggregates.
const GROUP={CRYPTO:'Крипто',METALS:'Металлы',FX:'Валюты',EQUITY:'Акции'};
const LABEL={TRAIN:'Обучение',HOLDOUT:'Независимая проверка',MONITOR:'Контроль',ACTIVE:'Активен',FRESH:'Сохранено',STALE:'Устарело',NO_DATA:'Нет свежих данных',DISABLED:'Выключено',UNAVAILABLE:'Недоступно',FORWARD_COLLECTING:'Проверяется',NO_HISTORICAL_NOMINATION:'Нет кандидата',RESEARCH_ADVANTAGE:'Исследовательское преимущество',REJECTED:'Отклонён',INSUFFICIENT_FORWARD:'Мало данных',INSUFFICIENT_FORWARD_SAMPLE:'Мало данных',COLLECTING:'Сбор данных',PAPER_CHALLENGER_SELECTED:'Выбран в исследовании',HOLDOUT_REJECTED:'Отклонён на проверке',RESEARCH_SELECTED:'Выбран в исследовании',TRAIN_FROZEN:'Зафиксирован кандидат'};
const fmt=n=>typeof n==='number'&&Number.isFinite(n)?String(n):'—';
const pct=n=>typeof n==='number'&&Number.isFinite(n)?(n>0?'+':'')+(n/100).toFixed(3)+'%':'—';
const local=n=>Number.isFinite(n)?new Date(n).toLocaleString('ru-RU',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit',day:'2-digit',month:'2-digit'}):'—';
const label=x=>LABEL[x]??x??'—';
const el=(tag,value,cls)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=String(value);if(cls)n.className=cls;return n;};
function table(headers,rows){const wrap=el('div',undefined,'evo-scroll'),t=el('table',undefined,'evo-table'),head=el('thead'),hr=el('tr');for(const h of headers)hr.append(el('th',h));head.append(hr);t.append(head);const body=el('tbody');for(const r of rows){const tr=el('tr');for(const cell of r)tr.append(el('td',cell));body.append(tr);}t.append(body);wrap.append(t);return wrap;}
function details(title){const d=el('details',undefined,'brain-detail');d.append(el('summary',title));return d;}
function groupName(key){const i=key.lastIndexOf('_');return (GROUP[key.slice(0,i)]??key.slice(0,i))+' '+key.slice(i+1);}
export function renderEvolution(root,data){
 root.replaceChildren();
 const fresh=data?.state==='FRESH'&&Number.isFinite(data.completedAt)&&Date.now()-data.completedAt<=180000;
 root.append(el('b',fresh?'СЕРВЕР · ДАННЫЕ СВЕЖИЕ':data?.state==='FRESH'?'ДАННЫЕ УСТАРЕЛИ':label(data?.state),fresh?'green':'neutral'));
 root.append(el('p','Версия: '+(data?.commit??'—')+' · '+(data?.continuous?'бессрочный режим':'срок ограничен / неизвестен')+' · '+local(data?.completedAt),'muted'));
 root.append(el('small','Только исследование. Рабочие сигналы NTFY не изменены. Результаты условные, не реальные сделки.'));
 if(!data||!['FRESH','STALE'].includes(data.state))return;
 root.append(el('p','Данные рынка: '+fmt(data.recorded)+' / '+fmt(data.configured),'evo-heading'));
 if(data.missingMarkets?.length)for(const m of data.missingMarkets)root.append(el('small','Нет записи: '+m.symbol+' · '+m.reason,'neutral'));
 if(data.marketCoverage)root.append(el('small','Полная запись '+fmt(data.marketCoverage.full)+' · только цена '+fmt(data.marketCoverage.priceOnly)+' · нет данных '+fmt(data.marketCoverage.unavailable)));
 for(const p of data.marketCoverage?.diagnostics??data.partialMarkets??[])root.append(el('small',p.symbol+' · только цена, не вход · '+(p.detail==='SPREAD_EXCEEDS_10BPS_EACH_SIDE'?'спред шире рабочего диапазона ±10 bps':p.detail==='NO_CONFIRMED_EXECUTED_VOLUME'?'нет подтверждённого объёма':p.reason)+' · спред '+pct(p.spreadBps),'neutral'));
 const mp=data.megaPaper;
 if(mp){
  const usd=x=>Number.isFinite(x)?'
 if(all){root.append(el('p','ALL SIGNALS · MULTI AUTO TRADER · '+label(all.state),'evo-heading'));
 const eur=x=>Number.isFinite(x)?x.toFixed(2)+' €':'—';
 if(all.accounts){
 root.append(el('small','Альтернативная виртуальная ветка исходных 250 €. Перенесены текущие балансы и позиции; не складывать с контрольными счетами. Без лимита 1/3; капитал и риск ограничены.'));
 root.append(table(['Старт','Баланс','Эквити','Открытый PnL','Маржа','Свободно','Риск план'],[[eur(all.initialEur),eur(all.balance),eur(all.equity),eur(all.unrealized),eur(all.reservedMargin),eur(all.freeMargin),eur(all.reservedRisk)]]));
 root.append(table(['Счёт','Баланс','Свободно','Маржа','Позиции','Закрыто'],all.accounts.map(a=>['X'+a.leverage,eur(a.balance),eur(a.freeMargin),eur(a.reservedMargin),fmt(a.positions.length),fmt(a.closed)])));
 const d=details('MULTI · позиции / лимиты');for(const a of all.accounts){d.append(el('small','X'+a.leverage+' · '+(a.halt??'ACTIVE')+' · '+Object.entries(a.skips).map(([k,v])=>k+': '+v).join(' · ')));
 d.append(table(['Рынок','Статус','Вход','Цена','PnL','Маржа'],a.positions.map(p=>[p.symbol+' '+p.direction,p.state,fmt(p.entry),fmt(p.mark),eur(p.netEur),eur(p.margin)])));
 d.append(table(['Рынок','Время','Причина','Нетто'],a.recent.map(p=>[p.symbol+' '+p.direction,local(p.exitAt),p.reason,eur(p.netEur)])));}root.append(d);
 const r=all.research,q=details('ALL SIGNALS · исследование · '+fmt(r.admitted)+' кандидатов');
 q.append(el('small','Все допущенные рынки отдельно, даже если на счёте не хватает средств. Повторы одного активного рынка не дублируются. Результаты исследования не являются балансом. Допуск '+fmt(r.eligible)+' · повторы '+fmt(r.duplicates)+' · завершено '+fmt(r.finished)+' · пропуски '+fmt(r.missing)+' · ожидают '+fmt(r.pending)));
 q.append(table(['Плечо / выход','Закрыто','Нетто среднее','Плюсовые','Парный прирост €'],r.stats.map(x=>[x.key,fmt(x.n),pct(x.meanNetBps),fmt(x.wins),x.paired?eur(x.pairedLift):'—'])));
 q.append(table(['Рынок','Вход','Цена'],r.active.map(p=>[p.symbol+' '+p.direction,local(p.first),fmt(p.entry)])));root.append(q);
 }else root.append(el('small','Нет подтверждённого состояния; не перезапускать и не пополнять счета.','neutral'));}
 const at=data.autoTrader;
 if(at){const eur=x=>Number.isFinite(x)?x.toFixed(2)+' €':'—';
  root.append(el('p','AUTO TRADER PRO · 72H · '+label(at.state),'evo-heading'));
  root.append(el('small','Только виртуально. '+local(at.startAt)+' → '+local(at.endAt)+' · циклы '+fmt(at.cycles)+' · пропущено '+fmt(at.missingCycles)+' · кандидаты '+fmt(at.opportunities)));
  root.append(table(['Счёт','Маржа','Баланс','Нетто','Закрыто','Позиция / статус'],at.accounts.map(a=>['X'+a.leverage,eur(a.marginEur??at.marginEur),eur(a.balance),eur(a.net),fmt(a.trades),a.halt??a.blocked??(a.position?a.position.symbol+' '+a.position.direction:a.pending?'Ожидает '+a.pending.symbol:'Нет позиции')])));
  const d=details('AUTO TRADER · история и риск');
  d.append(el('small','Маржа 5 € (X50: 1,80 €), максимум 20 входов на счёт за 24 часа, расчётный риск 0,50 €, лимиты потерь 2 / 5 €. Гэп может превысить стоп. X50: меньшая маржа, тот же лимит риска; сравнение не при равной марже. Модель минутных свечей, не исполнение биржи; funding и точные правила ликвидации не проверены.'));
  for(const a of at.accounts){const x=details('X'+a.leverage+' · просадка '+eur(a.maxDrawdown)+' · неразрешённые '+fmt(a.unresolved));x.append(table(['Вход','Символ','Сторона','Маржа','Результат','Причина'],a.history.map(h=>[local(h.entryAt),h.symbol,h.direction,eur(h.marginEur??5),eur(h.netEur),h.reason])));d.append(x);}
  root.append(d);
 }
 const diag=at?.diagnostics;
 if(diag){const d=details('AUTO TRADER · причины отклонения · '+fmt(diag.anchors)+' ситуаций');
 d.append(el('small','С '+local(diag.since)+' · входных пакетов '+fmt(diag.inputs)+' · исходных записей '+fmt(diag.rawRows)+' · конфликтов '+fmt(diag.conflicts)+' · допущено '+fmt(diag.eligible)+' · не выбрано по приоритету '+fmt(diag.unselected)+'. Причины могут пересекаться.'));
 d.append(table(['Причина','Количество'],Object.entries(diag.reasons).sort((a,b)=>b[1]-a[1])));
 d.append(table(['Время','Рынок','Сторона','Результат'],diag.latest.slice().reverse().map(x=>[local(x.at),x.symbol,x.direction,x.reasons.join(', ')||'Допущен к выбору'])));
 for(const a of at.accounts){if(Object.keys(a.skips??{}).length)d.append(el('small','X'+a.leverage+' · '+Object.entries(a.skips).map(([k,v])=>k+': '+v).join(' · ')));}
 root.append(d);}
 const audit=data.entryAudit;
 if(audit){const d=details('ENTRY AUDIT · давление / расходы · '+fmt(audit.measured)+' / '+fmt(audit.expected));
 d.append(el('small','Отдельное наблюдение: одинаковый будущий вход и выход через 15м, не сделки AUTO TRADER. Без смены фильтров. С '+local(audit.since)+' · ожидают '+fmt(audit.pending)+' · пропуски '+fmt(audit.missing)+' · переполнение '+fmt(audit.overflow)));
 for(const c of audit.cohorts){const g=details(groupName(c.key));g.append(table(['Вариант','Входы','Нетто','Стресс +10 bps','Спред + стресс','MAE'],c.arms.map(a=>[a.arm,fmt(a.n),pct(a.meanNetBps),pct(a.meanStressBps),pct(a.meanSpreadStressBps),pct(a.meanMaeBps)])));d.append(g);}
 d.append(el('small','Новости: совпадение контекста и движения, не доказательство причинности.'));
 d.append(table(['Контекст','Ситуации','Нетто'],audit.news.map(a=>[a.key,fmt(a.n),pct(a.meanNetBps)])));root.append(d);}
 const review=data.tradeReview;
 if(review){const d=details('AUTO TRADER · анализ ошибок · '+fmt(review.closed)+' сделок');d.append(el('small',review.closed?'Группы по плечу / направлению / маршруту / причине выхода. Один сигнал на нескольких счетах не независимые результаты.':'Нет завершённых сделок для обучения.'));
 d.append(table(['Группа','Сделки','Плюсовые','Нетто €','Расходы €'],review.groups.map(x=>[x.key,fmt(x.n),fmt(x.wins),x.net.toFixed(2),x.modeledCost.toFixed(2)])));root.append(d);}
 const cr=data.costReference;
 if(cr){const d=details('WEEX · комиссии и funding · '+fmt(cr.contracts.filter(x=>x.contractFresh).length)+' / '+fmt(cr.contracts.length));
 d.append(el('small','Публичные параметры контракта, не индивидуальные комиссии. API taker отдельно от ручного. Funding — прогноз, не списание. Правила текущего теста не изменены.'));
 const sel=document.createElement('select');for(const x of cr.contracts){const o=el('option',x.symbol);o.value=x.symbol;sel.append(o)}const check=el('button','Проверить комиссии аккаунта'),out=el('p','Нужна действующая защищённая сессия владельца. Только чтение, без ордеров.');check.type='button';check.onclick=async()=>{check.disabled=true;const symbol=sel.value;out.textContent='Проверка '+symbol+'…';try{const r=await fetch('/api/trade-status',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'commission',symbol}),cache:'no-store',signal:AbortSignal.timeout(10000)}),v=await r.json();if(!r.ok||v.symbol!==symbol||v.ordersSent!==0){out.textContent=r.status===401?'Войди через защищённую страницу владельца.':(v.error??'Не подтверждено');return;}out.textContent=symbol+' · ручные maker '+pct(v.manualMakerBps)+' / taker '+pct(v.manualTakerBps)+' · API maker '+pct(v.apiMakerBps)+' / taker '+pct(v.apiTakerBps)+' · '+local(v.checkedAt)+' · без изменений теста';}catch{out.textContent='Запрос комиссии недоступен.'}finally{check.disabled=false}};const link=el('a','Защищённая страница владельца');link.href='/trade.html';link.target='_blank';link.rel='noopener';d.append(sel,check,out,link);
 d.append(table(['Рынок','API maker','API taker','Ручной taker','Макс. X','Мин. объём','Funding прогноз','Расчёт'],cr.contracts.map(x=>[x.symbol,pct(x.apiMakerBps),pct(x.apiTakerBps),pct(x.manualTakerBps),fmt(x.maxLeverage),fmt(x.minOrderSize),pct(x.fundingForecastBps),local(x.nextFundingAt)])));root.append(d);}
 const ir=data.independentReview;
 if(ir){const d=details('AUTO REVIEW · '+fmt(ir.uniqueSignals)+' независимых входов / '+fmt(ir.closedAccounts)+' закрытий');
 d.append(el('small','Одинаковый вход на пяти счетах — одна ситуация рынка. Альтернативный выход по закрытию 5/10/15м без стопа и тейка: исследование, не фактическая сделка.'));
 d.append(table(['Минуты','Измерено','Нет данных','Движение','MAE','MFE'],ir.horizons.map(x=>[fmt(x.minutes),fmt(x.n),fmt(x.missing),pct(x.meanGrossBps),pct(x.meanMaeBps),pct(x.meanMfeBps)])));
 d.append(table(['Плечо/выход','Закрыто','Грязный PnL €','Нетто €','Расходы модели €','Плюс до затрат, минус после'],ir.exits.map(x=>[x.key,fmt(x.n),x.gross.toFixed(3),x.net.toFixed(3),x.costKnown===x.n?x.cost.toFixed(3):'—',fmt(x.costDrag)])));
 for(const f of ir.fundingHistory){d.append(el('small',f.symbol+' · '+local(f.entryAt)+' · funding '+f.status+' · записей '+fmt(f.records.length)));d.append(table(['Счёт','Расчёт funding €','Неясная граница'],f.accounts.map(x=>['X'+x.leverage,x.estimatedFundingEur===null?'—':x.estimatedFundingEur.toFixed(5),x.boundaryAmbiguous?'Да':'Нет'])));}
 root.append(d);
 const n=details('NEWS REACTION · ожидают '+fmt(ir.newsPending));n.append(el('small','Движение после обнаружения, не причина движения. 1/5/10/15/30м; ограниченная выборка. Пропущено при лимите: '+fmt(ir.newsSkipped)));
 n.append(table(['Источник/минуты','Измерено','Нет данных','Среднее движение','Амплитуда'],ir.newsResults.map(x=>[x.key,fmt(x.measured),fmt(x.missing),pct(x.meanMoveBps),pct(x.meanAbsBps)])));root.append(n);}
 const research=data.entryExitStudy;
 if(research){
 const e=research.early,d=details('EARLY ENTRY · ожидают '+fmt(e.pending));
 d.append(el('small','Параллельное исследование: безопасный кандидат / всплеск объёма 2×, агрессивная сторона ≥70%, движение ≥5 bps. Каждый вход — собственные 15м; строгий допуск в течение 15м. Нет совпадения: отдельный счётчик. Никаких изменений рабочего входа. Пропущено при лимите: '+fmt(e.overflow)));
 d.append(table(['Группа','Ранние','Нетто','Строгие пары','Нетто строгих','Парный прирост','Минут раньше','Нет пары / данных'],e.cohorts.map(x=>[x.key,fmt(x.early.n),pct(x.early.meanNetBps),fmt(x.strict.n),pct(x.strict.meanNetBps),pct(x.meanPairedLiftBps),fmt(x.meanLeadMinutes),fmt(x.unmatched)+' / '+fmt(x.missing)])));
 root.append(d);
 const p=research.protection,h=details('PROFIT PROTECTION · ожидают '+fmt(p.pending));h.append(el('small','После закрытия свечи с нетто ≥0,25%: безубыток после расходов либо сохранение половины максимального подтверждённого нетто. Стоп действует со следующей свечи; исходный SL/TP сохраняются. Сравнение только при совпадении базового воспроизведения с журналом. Нет данных / расхождение: '+fmt(p.missing)));
 h.append(table(['Плечо / вариант','Проверено','База €','Вариант €','Прирост €','Лучше / хуже'],p.cohorts.map(x=>[x.key,fmt(x.n),x.actual.toFixed(3),x.alternative.toFixed(3),x.liftEur.toFixed(3),fmt(x.improved)+' / '+fmt(x.worse)])));root.append(h);
 const c=research.scenario,g=details('SMART SCENARIO VS AUTO TRADER · '+fmt(c.completed)+' сравнений');g.append(el('small','Одна ранее наблюдавшаяся однонаправленная ситуация в пределах 15м, AUTO: X20 при наличии, иначе младшее доступное плечо. Разные правила выхода; сравнение наблюдательное, не доказательство превосходства. Без пары '+fmt(c.unmatched)+' · ожидают '+fmt(c.pending)+' · неполные '+fmt(c.missing)));
 g.append(table(['Рынок','Сценарий','AUTO','Сценарий нетто','AUTO нетто'],c.recent.map(x=>[x.symbol+' '+x.direction,local(x.scenarioFirst),local(x.autoFirst),pct(x.scenarioNetBps),pct(x.autoNetBps)])));if(c.fixed15){g.append(el('small','Отдельный сопоставимый горизонт 15м · '+fmt(c.fixed15.completed)+' пар · пропуски '+fmt(c.fixed15.missing)+' · сценарий '+pct(c.fixed15.meanScenarioBps)+' · AUTO '+pct(c.fixed15.meanAutoBps)+' · прирост '+pct(c.fixed15.meanLiftBps)+' · единые модельные 26 bps, не фактические выходы.'));}if(c.missingReasons)g.append(el('small','Причины новых неполных сравнений: '+Object.entries(c.missingReasons).map(([k,v])=>k+': '+v).join(' · ')));root.append(g);
 const m=research.missed,j=details('MISSED PROFIT LEARNING · '+fmt(m.n)+' ситуаций');j.append(el('small','Один вход, X20 при наличии. Пик OHLC — верхняя граница, не исполненная прибыль. Возврат прибыли измерен по завершённым свечам до выхода. Из плюса в минус: '+fmt(m.positiveToLoss)+' · нет данных '+fmt(m.missing)));
 j.append(table(['Рынок','Вход','Нетто','Лучшее закрытие до выхода','Пик (не исполнение)','Отдано от закрытия'],m.recent.map(x=>[x.symbol+' '+x.direction,local(x.first),pct(x.actualBps),pct(x.bestPreExitCloseNetBps),pct(x.upperBoundMfeNetBps),pct(x.givebackBps)])));root.append(j);
 }
 const lab=data.qualityLab;
 if(lab){const d=details('QUALITY LAB #320 · '+(lab.state??'—'));d.append(el('small','Исследование без изменения счетов. Входы на будущих свечах; X10 — единая модель. ATR — прокси диапазона, не прогноз прибыли.'));
 if(lab.state==='COLLECTING'){
 d.append(el('small','Циклы '+fmt(lab.cycles)+' · пропуски '+fmt(lab.missingCycles)+' · ожидают '+fmt(lab.pending)+' · непригодный контекст '+fmt(lab.invalid)+' · переполнение '+fmt(lab.overflow)));
 d.append(table(['EARLY IMPULSE / ENTRY','Ранние n','Нетто','Обычные n','Нетто','Парный прирост','Минут раньше','Пропуск / отмена'],lab.timing.map(x=>[x.key,fmt(x.early.entered),pct(x.early.meanNetBps),fmt(x.reference.entered),pct(x.reference.meanNetBps),pct(x.early.meanLiftBps),fmt(x.meanLeadMinutes),fmt(x.early.missing+x.reference.missing)+' / '+fmt(x.early.skipped+x.reference.skipped)])));
 for(const c of lab.cohorts){const g=details('SMART PROFIT / EXIT · '+c.key);g.append(table(['Выход','n','Нетто','Стресс +10 bps','Парный прирост','Лучше / хуже'],c.arms.map(x=>[x.arm,fmt(x.entered),pct(x.meanNetBps),pct(x.meanStressBps),pct(x.meanLiftBps),fmt(x.better)+' / '+fmt(x.worse)])));d.append(g);}
 d.append(table(['MARKET REGIME','n','Нетто','Плюсовые'],lab.regimes.map(x=>[x.key,fmt(x.entered),pct(x.meanNetBps),fmt(x.positive)])));
 d.append(table(['COST FILTER','Все n / нетто','ATR ≥ 1× затрат','ATR ≥ 2× затрат'],lab.costs.map(x=>[x.key,fmt(x.all.entered)+' / '+pct(x.all.meanNetBps),fmt(x.atr1.entered)+' / '+pct(x.atr1.meanNetBps),fmt(x.atr2.entered)+' / '+pct(x.atr2.meanNetBps)])));
 }else d.append(el('small',lab.reason??'Нет данных','neutral'));root.append(d);}
 const rec=data.autoRecovery;
 if(rec){const d=details('AUTO TRADER · восстановление архива · '+rec.state);d.append(el('small','Только архив на '+local(rec.slot)+'; не возобновление эксперимента и не текущий баланс.'));
 if(rec.archive)d.append(table(['Счёт','Последний баланс €','Закрытые'],rec.archive.accounts.map(a=>['X'+a.leverage,a.balance.toFixed(2),fmt(a.trades)])));root.append(d);}
 const u=data.unified;
 if(u){root.append(el('p','UNIFIED ENTRY · '+label(u.phase)+' · '+fmt(u.pending)+' ожидают результата','evo-heading'));
 const d=details('Независимые входы без обязательного Fibonacci');
 d.append(el('small','Сравнение с D0 и строгим FIB_MASTER. Автовыбор и откат только в эксперименте; рабочие NTFY не изменены.'));
 d.append(table(['Группа','Кандидат','Тестовый выбор','Решение'],u.cohorts.map(c=>[groupName(c.key),c.frozen??'—',c.selected??'—',label(c.decision)])));
 for(const c of u.cohorts){const g=details(groupName(c.key));g.append(table(['Вариант','Входы','Нетто','Стресс','Прирост/ситуацию'],c.arms.map(a=>[a.arm,fmt(a.trades),pct(a.meanNetBps),pct(a.meanStressBps),pct(a.advantagePerAnchorBps)])));d.append(g);}
 for(const p of u.preview??[])d.append(el('small','ТЕСТ · '+p.symbol+' '+p.direction+' · '+p.arm+' · не торговый вход'));
 root.append(d);}
 const news=data.news;
 root.append(el('p','NEWS · '+(news?label(news.state):'Нет сохранённого сбора'),'evo-heading'));
 if(news){root.append(el('small','Обнаружено: '+fmt(news.discovered)+' · проверено: '+fmt(news.verified)+' · источники: '+fmt(news.availableSources)+' / '+fmt(news.sourceCount)+' · '+local(news.checkedAt),news.fresh?'muted':'neutral'));root.append(el('small','Официальные ссылки: '+fmt(news.officialFeedLinks)+' · страницы доступны: '+fmt(news.officialPageReached)+' · время публикации совпало: '+fmt(news.publicationTimesMatched)));root.append(el('small','Проверка публикации не подтверждает время события или направление сделки. Официальные RSS-публикации: '+fmt(news.officialFeedPublished)+' · блокировка источников (пауза 6ч): '+(news.blockedPublisherHosts??[]).join(', ')+' · проверка событий: '+(news.eventVerificationState??'—')+' · '+Object.entries(news.publicationDiagnostics??{}).map(([k,v])=>k+': '+v).join(' · ')+''));}
 const p=data.pro;
 if(p){root.append(el('p','PRO · '+label(p.phase)+' · '+fmt(p.pending)+' ожидают результата','evo-heading'));
 const rows=p.cohorts??[];
 root.append(table(['Группа','Проверено','Выбор'],rows.map(r=>[groupName(r.key),fmt(r.measured)+' / '+fmt(r.expected),r.frozen?'Кандидат '+r.frozen:r.selected==='D0'?'База D0':r.selected])));
 const d=details('PRO · результаты 13 вариантов (15 мин)');
 d.append(el('small','Средняя условная доходность после 0,26% расходов; стресс 0,36%. MAE — среднее неблагоприятное движение.'));
 for(const r of rows){const h=details(groupName(r.key)+' · '+fmt(r.measured)+' наблюдений');h.append(table(['Вариант','Входы','Нетто','Стресс','MAE'],r.arms.map(a=>[a.arm,fmt(a.trades),pct(a.meanNetBps),pct(a.meanStressBps),pct(a.meanMaeBps)])));d.append(h);}root.append(d);
 }else root.append(el('p','PRO · нет сохранённого состояния','neutral'));
 const j=data.journal;
 root.append(el('p','JOURNAL LEARNING · '+(j?label(j.state):'Нет сохранённого импорта'),'evo-heading'));
 if(j){root.append(el('small','Обновлено: '+local(j.checkedAt)+(j.fresh?'':' · УСТАРЕЛО')+' · До '+local(j.endAt),j.fresh?'muted':'neutral'));const d=details('Исторические гипотезы и новые проверки');d.open=true;
 d.append(table(['Источник','Вход','История','Новые'],(j.cohorts??[]).map(r=>[r.key.replace('PRE_BREAK','PRE-BREAK').replace(/_(LONG|SHORT)$/,' $1'),r.delay===null?'—':r.delay+'м',fmt(r.historicalN),fmt(r.forwardN)])));
 for(const r of j.cohorts??[]){if(r.delay===null)continue;d.append(el('small',r.key+' · '+label(r.status)+' · прирост истории '+pct(r.historicalLiftBps)+' · новое нетто '+pct(r.forwardNetBps)));}
 d.append(el('small','Сильные движения: '+label(j.strongStatus)));root.append(d);}
 if(data.groups){const d=details('SELF EVOLUTION · 4 рынка');d.append(table(['Группа','Фаза','Измерено','Выбор'],data.groups.map(g=>[GROUP[g.group]??g.group,label(g.phase),fmt(g.measured)+' / '+fmt(g.expected),g.selected??'—'])));root.append(d);}
}
export function attachEvolutionPanel(root,button,{onData,onError,intervalMs=120000}={}){
 if(!root||!button)return;
 let busy=false;
 async function refresh(){if(busy)return;busy=true;button.disabled=true;
 try{const r=await fetch('/api/signals?mode=evolution-status',{signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('status');const data=await r.json();onData?.(data);renderEvolution(root,data);}
 catch{onError?.();root.replaceChildren(el('p','SELF EVOLUTION · серверные данные недоступны','neutral'));}
 finally{busy=false;button.disabled=false;}
 }
 button.addEventListener('click',refresh);refresh();
 setInterval(()=>{if(!document.hidden)refresh();},intervalMs);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
}
+x.toFixed(2):'—';
  root.append(el('p','MEGA #341 · НОВЫЙ ТЕСТ $250 · '+label(mp.state),'evo-heading'));
  root.append(el('small','Отдельный виртуальный счёт с нуля · '+local(mp.startAt)+' → '+local(mp.endAt)+' · циклы '+fmt(mp.cycles)+' · пропуски '+fmt(mp.missingCycles)+' · реальные ордера 0. Не доказана прибыльность.'));
  root.append(table(['Старт','Баланс*','Эквити*','Просадка*','Сделок'],[[usd(mp.initial),usd(mp.balanceBeforeFunding),usd(mp.equityBeforeFunding),usd(mp.maxDrawdownBeforeFunding),fmt(mp.trades)]]));
  root.append(el('small','*До funding. Публичная оценка funding '+usd(mp.estimatedFunding)+' · баланс с доступной оценкой '+usd(mp.balanceWithPublicFundingEstimate)+' · '+(mp.publicFundingCoverage??'—')+'. Не фактический счёт биржи.'));
  root.append(el('small','Состояние: '+(mp.halt??(mp.position?mp.position.symbol+' '+(mp.position.d===1?'LONG':'SHORT'):mp.pending?'Ожидает '+mp.pending.symbol:'Нет позиции'))+' · один сценарий · X1 · без автоматического допуска к реальным ордерам.'));
  const d=details('MEGA #341 · журнал нового теста');
  d.append(table(['Рынок','Вход','Выход','Цена входа','Цена выхода','Нетто*','Funding','Причина'],(mp.history??[]).slice().reverse().map(h=>[h.symbol+' '+h.direction,local(h.entryAt),local(h.exitAt),fmt(h.entryPrice),fmt(h.exitPrice),usd(h.netBeforeFunding),h.fundingState??'—',h.reason])));
  d.append(table(['Причина пропуска','Количество'],Object.entries(mp.reasons??{})));
  d.append(el('small','Исторические контрольные портфели ниже сохранены отдельно. Не складывать капиталы.'));
  root.append(d);
 }
 const all=data.allSignals;
 if(all){root.append(el('p','ALL SIGNALS · MULTI AUTO TRADER · '+label(all.state),'evo-heading'));
 const eur=x=>Number.isFinite(x)?x.toFixed(2)+' €':'—';
 if(all.accounts){
 root.append(el('small','Альтернативная виртуальная ветка исходных 250 €. Перенесены текущие балансы и позиции; не складывать с контрольными счетами. Без лимита 1/3; капитал и риск ограничены.'));
 root.append(table(['Старт','Баланс','Эквити','Открытый PnL','Маржа','Свободно','Риск план'],[[eur(all.initialEur),eur(all.balance),eur(all.equity),eur(all.unrealized),eur(all.reservedMargin),eur(all.freeMargin),eur(all.reservedRisk)]]));
 root.append(table(['Счёт','Баланс','Свободно','Маржа','Позиции','Закрыто'],all.accounts.map(a=>['X'+a.leverage,eur(a.balance),eur(a.freeMargin),eur(a.reservedMargin),fmt(a.positions.length),fmt(a.closed)])));
 const d=details('MULTI · позиции / лимиты');for(const a of all.accounts){d.append(el('small','X'+a.leverage+' · '+(a.halt??'ACTIVE')+' · '+Object.entries(a.skips).map(([k,v])=>k+': '+v).join(' · ')));
 d.append(table(['Рынок','Статус','Вход','Цена','PnL','Маржа'],a.positions.map(p=>[p.symbol+' '+p.direction,p.state,fmt(p.entry),fmt(p.mark),eur(p.netEur),eur(p.margin)])));
 d.append(table(['Рынок','Время','Причина','Нетто'],a.recent.map(p=>[p.symbol+' '+p.direction,local(p.exitAt),p.reason,eur(p.netEur)])));}root.append(d);
 const r=all.research,q=details('ALL SIGNALS · исследование · '+fmt(r.admitted)+' кандидатов');
 q.append(el('small','Все допущенные рынки отдельно, даже если на счёте не хватает средств. Повторы одного активного рынка не дублируются. Результаты исследования не являются балансом. Допуск '+fmt(r.eligible)+' · повторы '+fmt(r.duplicates)+' · завершено '+fmt(r.finished)+' · пропуски '+fmt(r.missing)+' · ожидают '+fmt(r.pending)));
 q.append(table(['Плечо / выход','Закрыто','Нетто среднее','Плюсовые','Парный прирост €'],r.stats.map(x=>[x.key,fmt(x.n),pct(x.meanNetBps),fmt(x.wins),x.paired?eur(x.pairedLift):'—'])));
 q.append(table(['Рынок','Вход','Цена'],r.active.map(p=>[p.symbol+' '+p.direction,local(p.first),fmt(p.entry)])));root.append(q);
 }else root.append(el('small','Нет подтверждённого состояния; не перезапускать и не пополнять счета.','neutral'));}
 const at=data.autoTrader;
 if(at){const eur=x=>Number.isFinite(x)?x.toFixed(2)+' €':'—';
  root.append(el('p','AUTO TRADER PRO · 72H · '+label(at.state),'evo-heading'));
  root.append(el('small','Только виртуально. '+local(at.startAt)+' → '+local(at.endAt)+' · циклы '+fmt(at.cycles)+' · пропущено '+fmt(at.missingCycles)+' · кандидаты '+fmt(at.opportunities)));
  root.append(table(['Счёт','Маржа','Баланс','Нетто','Закрыто','Позиция / статус'],at.accounts.map(a=>['X'+a.leverage,eur(a.marginEur??at.marginEur),eur(a.balance),eur(a.net),fmt(a.trades),a.halt??a.blocked??(a.position?a.position.symbol+' '+a.position.direction:a.pending?'Ожидает '+a.pending.symbol:'Нет позиции')])));
  const d=details('AUTO TRADER · история и риск');
  d.append(el('small','Маржа 5 € (X50: 1,80 €), максимум 20 входов на счёт за 24 часа, расчётный риск 0,50 €, лимиты потерь 2 / 5 €. Гэп может превысить стоп. X50: меньшая маржа, тот же лимит риска; сравнение не при равной марже. Модель минутных свечей, не исполнение биржи; funding и точные правила ликвидации не проверены.'));
  for(const a of at.accounts){const x=details('X'+a.leverage+' · просадка '+eur(a.maxDrawdown)+' · неразрешённые '+fmt(a.unresolved));x.append(table(['Вход','Символ','Сторона','Маржа','Результат','Причина'],a.history.map(h=>[local(h.entryAt),h.symbol,h.direction,eur(h.marginEur??5),eur(h.netEur),h.reason])));d.append(x);}
  root.append(d);
 }
 const diag=at?.diagnostics;
 if(diag){const d=details('AUTO TRADER · причины отклонения · '+fmt(diag.anchors)+' ситуаций');
 d.append(el('small','С '+local(diag.since)+' · входных пакетов '+fmt(diag.inputs)+' · исходных записей '+fmt(diag.rawRows)+' · конфликтов '+fmt(diag.conflicts)+' · допущено '+fmt(diag.eligible)+' · не выбрано по приоритету '+fmt(diag.unselected)+'. Причины могут пересекаться.'));
 d.append(table(['Причина','Количество'],Object.entries(diag.reasons).sort((a,b)=>b[1]-a[1])));
 d.append(table(['Время','Рынок','Сторона','Результат'],diag.latest.slice().reverse().map(x=>[local(x.at),x.symbol,x.direction,x.reasons.join(', ')||'Допущен к выбору'])));
 for(const a of at.accounts){if(Object.keys(a.skips??{}).length)d.append(el('small','X'+a.leverage+' · '+Object.entries(a.skips).map(([k,v])=>k+': '+v).join(' · ')));}
 root.append(d);}
 const audit=data.entryAudit;
 if(audit){const d=details('ENTRY AUDIT · давление / расходы · '+fmt(audit.measured)+' / '+fmt(audit.expected));
 d.append(el('small','Отдельное наблюдение: одинаковый будущий вход и выход через 15м, не сделки AUTO TRADER. Без смены фильтров. С '+local(audit.since)+' · ожидают '+fmt(audit.pending)+' · пропуски '+fmt(audit.missing)+' · переполнение '+fmt(audit.overflow)));
 for(const c of audit.cohorts){const g=details(groupName(c.key));g.append(table(['Вариант','Входы','Нетто','Стресс +10 bps','Спред + стресс','MAE'],c.arms.map(a=>[a.arm,fmt(a.n),pct(a.meanNetBps),pct(a.meanStressBps),pct(a.meanSpreadStressBps),pct(a.meanMaeBps)])));d.append(g);}
 d.append(el('small','Новости: совпадение контекста и движения, не доказательство причинности.'));
 d.append(table(['Контекст','Ситуации','Нетто'],audit.news.map(a=>[a.key,fmt(a.n),pct(a.meanNetBps)])));root.append(d);}
 const review=data.tradeReview;
 if(review){const d=details('AUTO TRADER · анализ ошибок · '+fmt(review.closed)+' сделок');d.append(el('small',review.closed?'Группы по плечу / направлению / маршруту / причине выхода. Один сигнал на нескольких счетах не независимые результаты.':'Нет завершённых сделок для обучения.'));
 d.append(table(['Группа','Сделки','Плюсовые','Нетто €','Расходы €'],review.groups.map(x=>[x.key,fmt(x.n),fmt(x.wins),x.net.toFixed(2),x.modeledCost.toFixed(2)])));root.append(d);}
 const cr=data.costReference;
 if(cr){const d=details('WEEX · комиссии и funding · '+fmt(cr.contracts.filter(x=>x.contractFresh).length)+' / '+fmt(cr.contracts.length));
 d.append(el('small','Публичные параметры контракта, не индивидуальные комиссии. API taker отдельно от ручного. Funding — прогноз, не списание. Правила текущего теста не изменены.'));
 const sel=document.createElement('select');for(const x of cr.contracts){const o=el('option',x.symbol);o.value=x.symbol;sel.append(o)}const check=el('button','Проверить комиссии аккаунта'),out=el('p','Нужна действующая защищённая сессия владельца. Только чтение, без ордеров.');check.type='button';check.onclick=async()=>{check.disabled=true;const symbol=sel.value;out.textContent='Проверка '+symbol+'…';try{const r=await fetch('/api/trade-status',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'commission',symbol}),cache:'no-store',signal:AbortSignal.timeout(10000)}),v=await r.json();if(!r.ok||v.symbol!==symbol||v.ordersSent!==0){out.textContent=r.status===401?'Войди через защищённую страницу владельца.':(v.error??'Не подтверждено');return;}out.textContent=symbol+' · ручные maker '+pct(v.manualMakerBps)+' / taker '+pct(v.manualTakerBps)+' · API maker '+pct(v.apiMakerBps)+' / taker '+pct(v.apiTakerBps)+' · '+local(v.checkedAt)+' · без изменений теста';}catch{out.textContent='Запрос комиссии недоступен.'}finally{check.disabled=false}};const link=el('a','Защищённая страница владельца');link.href='/trade.html';link.target='_blank';link.rel='noopener';d.append(sel,check,out,link);
 d.append(table(['Рынок','API maker','API taker','Ручной taker','Макс. X','Мин. объём','Funding прогноз','Расчёт'],cr.contracts.map(x=>[x.symbol,pct(x.apiMakerBps),pct(x.apiTakerBps),pct(x.manualTakerBps),fmt(x.maxLeverage),fmt(x.minOrderSize),pct(x.fundingForecastBps),local(x.nextFundingAt)])));root.append(d);}
 const ir=data.independentReview;
 if(ir){const d=details('AUTO REVIEW · '+fmt(ir.uniqueSignals)+' независимых входов / '+fmt(ir.closedAccounts)+' закрытий');
 d.append(el('small','Одинаковый вход на пяти счетах — одна ситуация рынка. Альтернативный выход по закрытию 5/10/15м без стопа и тейка: исследование, не фактическая сделка.'));
 d.append(table(['Минуты','Измерено','Нет данных','Движение','MAE','MFE'],ir.horizons.map(x=>[fmt(x.minutes),fmt(x.n),fmt(x.missing),pct(x.meanGrossBps),pct(x.meanMaeBps),pct(x.meanMfeBps)])));
 d.append(table(['Плечо/выход','Закрыто','Грязный PnL €','Нетто €','Расходы модели €','Плюс до затрат, минус после'],ir.exits.map(x=>[x.key,fmt(x.n),x.gross.toFixed(3),x.net.toFixed(3),x.costKnown===x.n?x.cost.toFixed(3):'—',fmt(x.costDrag)])));
 for(const f of ir.fundingHistory){d.append(el('small',f.symbol+' · '+local(f.entryAt)+' · funding '+f.status+' · записей '+fmt(f.records.length)));d.append(table(['Счёт','Расчёт funding €','Неясная граница'],f.accounts.map(x=>['X'+x.leverage,x.estimatedFundingEur===null?'—':x.estimatedFundingEur.toFixed(5),x.boundaryAmbiguous?'Да':'Нет'])));}
 root.append(d);
 const n=details('NEWS REACTION · ожидают '+fmt(ir.newsPending));n.append(el('small','Движение после обнаружения, не причина движения. 1/5/10/15/30м; ограниченная выборка. Пропущено при лимите: '+fmt(ir.newsSkipped)));
 n.append(table(['Источник/минуты','Измерено','Нет данных','Среднее движение','Амплитуда'],ir.newsResults.map(x=>[x.key,fmt(x.measured),fmt(x.missing),pct(x.meanMoveBps),pct(x.meanAbsBps)])));root.append(n);}
 const research=data.entryExitStudy;
 if(research){
 const e=research.early,d=details('EARLY ENTRY · ожидают '+fmt(e.pending));
 d.append(el('small','Параллельное исследование: безопасный кандидат / всплеск объёма 2×, агрессивная сторона ≥70%, движение ≥5 bps. Каждый вход — собственные 15м; строгий допуск в течение 15м. Нет совпадения: отдельный счётчик. Никаких изменений рабочего входа. Пропущено при лимите: '+fmt(e.overflow)));
 d.append(table(['Группа','Ранние','Нетто','Строгие пары','Нетто строгих','Парный прирост','Минут раньше','Нет пары / данных'],e.cohorts.map(x=>[x.key,fmt(x.early.n),pct(x.early.meanNetBps),fmt(x.strict.n),pct(x.strict.meanNetBps),pct(x.meanPairedLiftBps),fmt(x.meanLeadMinutes),fmt(x.unmatched)+' / '+fmt(x.missing)])));
 root.append(d);
 const p=research.protection,h=details('PROFIT PROTECTION · ожидают '+fmt(p.pending));h.append(el('small','После закрытия свечи с нетто ≥0,25%: безубыток после расходов либо сохранение половины максимального подтверждённого нетто. Стоп действует со следующей свечи; исходный SL/TP сохраняются. Сравнение только при совпадении базового воспроизведения с журналом. Нет данных / расхождение: '+fmt(p.missing)));
 h.append(table(['Плечо / вариант','Проверено','База €','Вариант €','Прирост €','Лучше / хуже'],p.cohorts.map(x=>[x.key,fmt(x.n),x.actual.toFixed(3),x.alternative.toFixed(3),x.liftEur.toFixed(3),fmt(x.improved)+' / '+fmt(x.worse)])));root.append(h);
 const c=research.scenario,g=details('SMART SCENARIO VS AUTO TRADER · '+fmt(c.completed)+' сравнений');g.append(el('small','Одна ранее наблюдавшаяся однонаправленная ситуация в пределах 15м, AUTO: X20 при наличии, иначе младшее доступное плечо. Разные правила выхода; сравнение наблюдательное, не доказательство превосходства. Без пары '+fmt(c.unmatched)+' · ожидают '+fmt(c.pending)+' · неполные '+fmt(c.missing)));
 g.append(table(['Рынок','Сценарий','AUTO','Сценарий нетто','AUTO нетто'],c.recent.map(x=>[x.symbol+' '+x.direction,local(x.scenarioFirst),local(x.autoFirst),pct(x.scenarioNetBps),pct(x.autoNetBps)])));if(c.fixed15){g.append(el('small','Отдельный сопоставимый горизонт 15м · '+fmt(c.fixed15.completed)+' пар · пропуски '+fmt(c.fixed15.missing)+' · сценарий '+pct(c.fixed15.meanScenarioBps)+' · AUTO '+pct(c.fixed15.meanAutoBps)+' · прирост '+pct(c.fixed15.meanLiftBps)+' · единые модельные 26 bps, не фактические выходы.'));}if(c.missingReasons)g.append(el('small','Причины новых неполных сравнений: '+Object.entries(c.missingReasons).map(([k,v])=>k+': '+v).join(' · ')));root.append(g);
 const m=research.missed,j=details('MISSED PROFIT LEARNING · '+fmt(m.n)+' ситуаций');j.append(el('small','Один вход, X20 при наличии. Пик OHLC — верхняя граница, не исполненная прибыль. Возврат прибыли измерен по завершённым свечам до выхода. Из плюса в минус: '+fmt(m.positiveToLoss)+' · нет данных '+fmt(m.missing)));
 j.append(table(['Рынок','Вход','Нетто','Лучшее закрытие до выхода','Пик (не исполнение)','Отдано от закрытия'],m.recent.map(x=>[x.symbol+' '+x.direction,local(x.first),pct(x.actualBps),pct(x.bestPreExitCloseNetBps),pct(x.upperBoundMfeNetBps),pct(x.givebackBps)])));root.append(j);
 }
 const lab=data.qualityLab;
 if(lab){const d=details('QUALITY LAB #320 · '+(lab.state??'—'));d.append(el('small','Исследование без изменения счетов. Входы на будущих свечах; X10 — единая модель. ATR — прокси диапазона, не прогноз прибыли.'));
 if(lab.state==='COLLECTING'){
 d.append(el('small','Циклы '+fmt(lab.cycles)+' · пропуски '+fmt(lab.missingCycles)+' · ожидают '+fmt(lab.pending)+' · непригодный контекст '+fmt(lab.invalid)+' · переполнение '+fmt(lab.overflow)));
 d.append(table(['EARLY IMPULSE / ENTRY','Ранние n','Нетто','Обычные n','Нетто','Парный прирост','Минут раньше','Пропуск / отмена'],lab.timing.map(x=>[x.key,fmt(x.early.entered),pct(x.early.meanNetBps),fmt(x.reference.entered),pct(x.reference.meanNetBps),pct(x.early.meanLiftBps),fmt(x.meanLeadMinutes),fmt(x.early.missing+x.reference.missing)+' / '+fmt(x.early.skipped+x.reference.skipped)])));
 for(const c of lab.cohorts){const g=details('SMART PROFIT / EXIT · '+c.key);g.append(table(['Выход','n','Нетто','Стресс +10 bps','Парный прирост','Лучше / хуже'],c.arms.map(x=>[x.arm,fmt(x.entered),pct(x.meanNetBps),pct(x.meanStressBps),pct(x.meanLiftBps),fmt(x.better)+' / '+fmt(x.worse)])));d.append(g);}
 d.append(table(['MARKET REGIME','n','Нетто','Плюсовые'],lab.regimes.map(x=>[x.key,fmt(x.entered),pct(x.meanNetBps),fmt(x.positive)])));
 d.append(table(['COST FILTER','Все n / нетто','ATR ≥ 1× затрат','ATR ≥ 2× затрат'],lab.costs.map(x=>[x.key,fmt(x.all.entered)+' / '+pct(x.all.meanNetBps),fmt(x.atr1.entered)+' / '+pct(x.atr1.meanNetBps),fmt(x.atr2.entered)+' / '+pct(x.atr2.meanNetBps)])));
 }else d.append(el('small',lab.reason??'Нет данных','neutral'));root.append(d);}
 const rec=data.autoRecovery;
 if(rec){const d=details('AUTO TRADER · восстановление архива · '+rec.state);d.append(el('small','Только архив на '+local(rec.slot)+'; не возобновление эксперимента и не текущий баланс.'));
 if(rec.archive)d.append(table(['Счёт','Последний баланс €','Закрытые'],rec.archive.accounts.map(a=>['X'+a.leverage,a.balance.toFixed(2),fmt(a.trades)])));root.append(d);}
 const u=data.unified;
 if(u){root.append(el('p','UNIFIED ENTRY · '+label(u.phase)+' · '+fmt(u.pending)+' ожидают результата','evo-heading'));
 const d=details('Независимые входы без обязательного Fibonacci');
 d.append(el('small','Сравнение с D0 и строгим FIB_MASTER. Автовыбор и откат только в эксперименте; рабочие NTFY не изменены.'));
 d.append(table(['Группа','Кандидат','Тестовый выбор','Решение'],u.cohorts.map(c=>[groupName(c.key),c.frozen??'—',c.selected??'—',label(c.decision)])));
 for(const c of u.cohorts){const g=details(groupName(c.key));g.append(table(['Вариант','Входы','Нетто','Стресс','Прирост/ситуацию'],c.arms.map(a=>[a.arm,fmt(a.trades),pct(a.meanNetBps),pct(a.meanStressBps),pct(a.advantagePerAnchorBps)])));d.append(g);}
 for(const p of u.preview??[])d.append(el('small','ТЕСТ · '+p.symbol+' '+p.direction+' · '+p.arm+' · не торговый вход'));
 root.append(d);}
 const news=data.news;
 root.append(el('p','NEWS · '+(news?label(news.state):'Нет сохранённого сбора'),'evo-heading'));
 if(news){root.append(el('small','Обнаружено: '+fmt(news.discovered)+' · проверено: '+fmt(news.verified)+' · источники: '+fmt(news.availableSources)+' / '+fmt(news.sourceCount)+' · '+local(news.checkedAt),news.fresh?'muted':'neutral'));root.append(el('small','Официальные ссылки: '+fmt(news.officialFeedLinks)+' · страницы доступны: '+fmt(news.officialPageReached)+' · время публикации совпало: '+fmt(news.publicationTimesMatched)));root.append(el('small','Проверка публикации не подтверждает время события или направление сделки. Официальные RSS-публикации: '+fmt(news.officialFeedPublished)+' · блокировка источников (пауза 6ч): '+(news.blockedPublisherHosts??[]).join(', ')+' · проверка событий: '+(news.eventVerificationState??'—')+' · '+Object.entries(news.publicationDiagnostics??{}).map(([k,v])=>k+': '+v).join(' · ')+''));}
 const p=data.pro;
 if(p){root.append(el('p','PRO · '+label(p.phase)+' · '+fmt(p.pending)+' ожидают результата','evo-heading'));
 const rows=p.cohorts??[];
 root.append(table(['Группа','Проверено','Выбор'],rows.map(r=>[groupName(r.key),fmt(r.measured)+' / '+fmt(r.expected),r.frozen?'Кандидат '+r.frozen:r.selected==='D0'?'База D0':r.selected])));
 const d=details('PRO · результаты 13 вариантов (15 мин)');
 d.append(el('small','Средняя условная доходность после 0,26% расходов; стресс 0,36%. MAE — среднее неблагоприятное движение.'));
 for(const r of rows){const h=details(groupName(r.key)+' · '+fmt(r.measured)+' наблюдений');h.append(table(['Вариант','Входы','Нетто','Стресс','MAE'],r.arms.map(a=>[a.arm,fmt(a.trades),pct(a.meanNetBps),pct(a.meanStressBps),pct(a.meanMaeBps)])));d.append(h);}root.append(d);
 }else root.append(el('p','PRO · нет сохранённого состояния','neutral'));
 const j=data.journal;
 root.append(el('p','JOURNAL LEARNING · '+(j?label(j.state):'Нет сохранённого импорта'),'evo-heading'));
 if(j){root.append(el('small','Обновлено: '+local(j.checkedAt)+(j.fresh?'':' · УСТАРЕЛО')+' · До '+local(j.endAt),j.fresh?'muted':'neutral'));const d=details('Исторические гипотезы и новые проверки');d.open=true;
 d.append(table(['Источник','Вход','История','Новые'],(j.cohorts??[]).map(r=>[r.key.replace('PRE_BREAK','PRE-BREAK').replace(/_(LONG|SHORT)$/,' $1'),r.delay===null?'—':r.delay+'м',fmt(r.historicalN),fmt(r.forwardN)])));
 for(const r of j.cohorts??[]){if(r.delay===null)continue;d.append(el('small',r.key+' · '+label(r.status)+' · прирост истории '+pct(r.historicalLiftBps)+' · новое нетто '+pct(r.forwardNetBps)));}
 d.append(el('small','Сильные движения: '+label(j.strongStatus)));root.append(d);}
 if(data.groups){const d=details('SELF EVOLUTION · 4 рынка');d.append(table(['Группа','Фаза','Измерено','Выбор'],data.groups.map(g=>[GROUP[g.group]??g.group,label(g.phase),fmt(g.measured)+' / '+fmt(g.expected),g.selected??'—'])));root.append(d);}
}
export function attachEvolutionPanel(root,button,{onData,onError,intervalMs=120000}={}){
 if(!root||!button)return;
 let busy=false;
 async function refresh(){if(busy)return;busy=true;button.disabled=true;
 try{const r=await fetch('/api/signals?mode=evolution-status',{signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('status');const data=await r.json();onData?.(data);renderEvolution(root,data);}
 catch{onError?.();root.replaceChildren(el('p','SELF EVOLUTION · серверные данные недоступны','neutral'));}
 finally{busy=false;button.disabled=false;}
 }
 button.addEventListener('click',refresh);refresh();
 setInterval(()=>{if(!document.hidden)refresh();},intervalMs);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
}
