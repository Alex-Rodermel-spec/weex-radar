// Shared mobile and PC reporting view. No new polling or quote requests.
import {usd,unifiedPilotMobileView,mobileView} from './mobile-brain-view.mjs';
const finite=Number.isFinite,integer=Number.isSafeInteger;
const POLICY='weex-financial-reporting-372-v1',ZONE='Europe/Berlin';
const periods=[['DAY','День'],['WEEK','Неделя'],['MONTH','Месяц'],['YEAR','Год'],['ALL','Всё время']];
const names={CRYPTO:'Крипта',METALS:'Металлы',FX:'Валюты',EQUITY:'Акции'};
const num=x=>finite(x)?String(x):'—',pct=x=>finite(x)?(x>0?'+':'')+x.toFixed(2)+'%':'—',money=x=>finite(x)?(x>0?'+':'')+usd(x):'—',tone=x=>!finite(x)||x===0?'muted':x>0?'green':'red';
const pf=x=>finite(x?.profitFactor)?x.profitFactor.toFixed(2):x?.noLosingTrades?'Без убытков':'—';
const date=t=>finite(t)?new Intl.DateTimeFormat('ru-RU',{timeZone:ZONE,day:'2-digit',month:'2-digit',year:'numeric'}).format(t):'—';
const stamp=t=>finite(t)?new Intl.DateTimeFormat('ru-RU',{timeZone:ZONE,day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).format(t):'—';
export function financeView372(data,now){
 const x=data?.financial372,p=unifiedPilotMobileView(data);
 if(!p||x?.policy!==POLICY||x.notTrade!==true||x.ordersSent!==0||x.changesPortfolio!==false||x.currency!=='USD'||x.timezone!==ZONE||!['OBSERVED','STALE'].includes(x.state)||x.slot!==p.slot||x.count!==p.trades||!finite(x.balance)||!finite(p.balance)||Math.abs(x.balance-p.balance)>1e-6||!x.current?.ALL||Math.abs(x.current.ALL.close-p.balance)>1e-6)return null;
 return {...x,fresh:x.state==='OBSERVED'&&mobileView(data,now).fresh&&x.slot<=now&&now-x.slot<180000};
}
const el=(tag,t,cls)=>{const n=document.createElement(tag);if(t!==undefined)n.textContent=String(t);if(cls)n.className=cls;return n;};
function action(t,fn,selected=false){const b=el('button',t);b.type='button';b.setAttribute('aria-pressed',String(selected));b.onclick=fn;return b;}
function tile(t,v,cls){const n=el('div',undefined,'fin372-tile');n.append(el('small',t),el('b',v,cls));return n;}
function detail(title,state,key){const d=el('details',undefined,'fin372-details');d.open=state[key]===true;d.ontoggle=()=>{state[key]=d.open;};d.append(el('summary',title));return d;}
function row(key,m,description){const r=el('div',undefined,'fin372-result');r.append(el('b',key),el('small',description??(num(m?.trades)+' сделок · WR '+(finite(m?.winRate)?m.winRate.toFixed(1)+'%':'—'))),el('b',money(m?.net),tone(m?.net)));return r;}
function curveSvg(curve){
 if(!Array.isArray(curve)||!curve.length||curve.length>1010||curve.some(p=>!Array.isArray(p)||!finite(p[0])||!finite(p[1])))return null;
 const n=(tag,attrs={})=>{const x=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))x.setAttribute(k,String(v));return x;};
 const svg=n('svg',{viewBox:'0 0 360 142',role:'img','aria-label':'График закрытого капитала USD',class:'fin372-chart'});
 const low=Math.min(...curve.map(p=>p[1])),high=Math.max(...curve.map(p=>p[1])),pad=Math.max(.02,(high-low)*.08),min=low-pad,max=high+pad;
 const t0=curve[0][0],t1=curve.at(-1)[0],sx=t=>9+296*(t-t0)/Math.max(1,t1-t0),sy=v=>112-100*(v-min)/(max-min);
 for(let i=0;i<3;i++){const y=12+i*50;svg.append(n('line',{x1:9,x2:305,y1:y,y2:y,stroke:'#344961','stroke-width':.7}));const tx=n('text',{x:310,y:y+4,fill:'#a7bacd','font-size':9});tx.textContent=(max-i*(max-min)/2).toFixed(2);svg.append(tx);}
 let d='M '+sx(t0)+' '+sy(curve[0][1]);for(const [t,v] of curve.slice(1))d+=' H '+sx(t)+' V '+sy(v);
 svg.append(n('path',{d,fill:'none',stroke:curve.at(-1)[1]>=curve[0][1]?'#66dcb0':'#f18a95','stroke-width':2,'stroke-linejoin':'round'}));
 for(const [t,x,a] of [[t0,9,'start'],[t1,305,'end']]){const tx=n('text',{x,y:133,fill:'#a7bacd','font-size':9,'text-anchor':a});tx.textContent=stamp(t);svg.append(tx);}
 return svg;
}
const fields=['trades','wins','losses','flat','gross','cost','net','stress','winRate','profitFactor','open','close','returnPct','drawdown','drawdownPct'];
function csvCell(v){
 if(v===null||v===undefined)return '';
 if(typeof v==='number')return finite(v)?String(v).replace('.',','):'';
 let s=String(v);if(/^[=+\-@\t\r]/.test(s))s="'"+s;
 return '"'+s.replaceAll('"','""')+'"';
}
export function financeCSV372(x){
 if(x?.policy!==POLICY||!x.current?.ALL)return null;
 const rows=[['scope','period','label','from_utc','to_utc_exclusive','observed_until_utc','partial_start','ongoing',...fields,'currency','funding_verified','source_sha256']];
 const iso=t=>finite(t)?new Date(t).toISOString():'';
 const push=(scope,k,label,m,base=m)=>{if(!m)return;rows.push([scope,k,label,iso(base?.from),iso(base?.to),iso(base?.end),base?.partialStart??null,base?.current??null,...fields.map(f=>m[f]??null),'USD',false,x.sourceSha256]);};
 for(const [k,m] of Object.entries(x.current))if(m){push('current',k,k,m);for(const [scope,key] of [['group','groups'],['direction','directions'],['symbol','symbols']])for(const [label,v] of Object.entries(m[key]??{}))push(scope,k,label,v,m);}
 for(const [k,m] of Object.entries(x.previous??{}))if(m){push('previous',k,k,m);for(const [scope,key] of [['group','groups'],['direction','directions'],['symbol','symbols']])for(const [label,v] of Object.entries(m[key]??{}))push('previous_'+scope,k,label,v,m);}
 for(const d of x.days??[])push('daily','DAY',d.date,d);
 for(const v of x.versions??[])push('closure_observation_version','ALL',v.commit??'UNKNOWN',v,x.current.ALL);
 return '\ufeff'+rows.map(r=>r.map(csvCell).join(';')).join('\r\n')+'\r\n';
}
function download(x){
 const csv=financeCSV372(x);if(csv===null)return;
 const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');
 a.href=url;a.download='WEEX-paper347-finance-'+new Date(x.slot).toISOString().slice(0,10)+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function renderFinance372(root,data,now,{compact=false,state={},onOpen}={}){
 root.replaceChildren();root.classList.add('fin372');
 root.append(el('h2','ДОХОДНОСТЬ · #372'));
 const x=financeView372(data,now);
 if(!x){root.append(el('p','Финансовый журнал недоступен. Старый баланс не подставляется.','neutral'));return;}
 root.append(el('small',(x.fresh?'Свежий снимок':'Сохранённый снимок · устарел')+' · '+stamp(x.slot)+' · Берлин · PAPER USD',x.fresh?'green':'neutral'));
 const summary=el('div',undefined,'fin372-overview');
 for(const [k,label] of periods.slice(0,4)){const m=x.current[k],b=action(label,()=>{state.period=k;state.previous=false;if(compact&&onOpen)onOpen();else renderFinance372(root,data,Date.now(),{compact,state,onOpen});},(state.period??'DAY')===k&&!state.previous);b.append(el('strong',pct(m?.returnPct),tone(m?.net)),el('small',money(m?.net),tone(m?.net)));if(m?.partialStart)b.append(el('small','Неполный период'));summary.append(b);}root.append(summary);
 if(compact){root.append(el('small','Закрытые сделки · после модельных расходов, до funding. Неделя/месяц/год могут быть неполными.'));
  if(onOpen)root.append(action('Финансовые отчёты · график / CSV',onOpen));
  return;
 }
 const bar=el('div',undefined,'fin372-controls');for(const [k,label] of periods)bar.append(action(label,()=>{state.period=k;state.previous=false;renderFinance372(root,data,Date.now(),{state});},(state.period??'DAY')===k));root.append(bar);
 const k=periods.some(a=>a[0]===state.period)?state.period:'DAY';
 if(k!=='ALL'){const prev=el('div',undefined,'fin372-controls');prev.append(action('Текущий',()=>{state.previous=false;renderFinance372(root,data,Date.now(),{state});},!state.previous),action('Предыдущий',()=>{state.previous=true;renderFinance372(root,data,Date.now(),{state});},!!state.previous));root.append(prev);}
 const m=state.previous&&k!=='ALL'?x.previous?.[k]:x.current[k];
 if(m){root.append(el('small',stamp(m.start)+' → '+stamp(m.end)+(m.partialStart?' · начало периода до старта теста':'')+(m.current?' · период ещё открыт':'')));
  const hero=el('div',undefined,'fin372-hero');hero.append(el('strong',pct(m.returnPct),tone(m.net)),el('b',money(m.net),tone(m.net)));root.append(hero);
  const grid=el('div',undefined,'fin372-metrics');for(const [t,v,c] of [['Начальный баланс',usd(m.open)],['Конечный баланс',usd(m.close)],['До расходов',money(m.gross),tone(m.gross)],['Модельные расходы',usd(m.cost)],['Сделки',num(m.trades)],['Плюс / минус',num(m.wins)+' / '+num(m.losses)],['Win rate',finite(m.winRate)?m.winRate.toFixed(1)+'%':'—'],['Profit Factor',pf(m)],['Просадка баланса',usd(m.drawdown)],['Просадка %',finite(m.drawdownPct)?m.drawdownPct.toFixed(2)+'%':'—']])grid.append(tile(t,v,c));root.append(grid);
  const chart=curveSvg(m.curve);if(chart){root.append(el('h3','График закрытого капитала'),chart);}else root.append(el('small','Нет подтверждённых точек графика.'));
  for(const [key,title,values] of [['groups','Результаты по классам',m.groups],['directions','LONG / SHORT',m.directions],['symbols','История по инструментам (включая архивные)',m.symbols]])if(values){const d=detail(title,state,key);for(const [name,v] of Object.entries(values))d.append(row(names[name]??name,v));root.append(d);}
 }else root.append(el('p','Нет истории за выбранный период. Нулевой результат не подставляется.','neutral'));
 const daily=detail('Календарь отчётов · '+num(x.days?.length)+' дней',state,'daily');
 const list=(x.days??[]).slice().reverse(),limit=state.daysLimit??14;
 for(const d of list.slice(0,limit))daily.append(row(d.date,d,pct(d.returnPct)+' · '+num(d.trades)+' сделок'+(d.current?' · открыт':'')));
 if(list.length>limit)daily.append(action('Показать ещё дни',()=>{state.daysLimit=limit+30;renderFinance372(root,data,Date.now(),{state});}));
 root.append(daily);
 const versions=detail('Версии · момент записи закрытия',state,'versions');
 for(const v of x.versions??[])versions.append(row(v.commit?v.commit.slice(0,7):'Версия неизвестна',v));
 versions.append(el('small','Старые сделки не приписываются новой версии. Сравнение наблюдений не доказывает причинный эффект релиза.'));root.append(versions);
 const archive=detail('Сохранение отчётов',state,'archive');archive.append(el('small',x.persisted?'Отчёт сохранён в минутном журнале':'Расчёт из журнала · сохранение текущего отчёта не подтверждено'),el('small','Проверено архивных дней: '+num(x.archive?.verifiedDays)+' / '+num(x.archive?.eligibleDays)),el('small','Последняя проверка: '+(x.archive?.lastAttempt?.state??'—')),el('small','Независимый внешний архив не подтверждён.'));root.append(archive);
 root.append(action('Скачать финансовый отчёт CSV',()=>download(x)),el('small','USD · закрытый баланс, не эквити. Модельные расходы включены; funding и фактические комиссии не проверены. Внутрисделочная просадка отдельно в рисках портфеля.'));
}
