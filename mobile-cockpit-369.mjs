// #369 display-only cockpit. Only read fields supplied by existing diagnostics.
import {MEMORY_GROUPS,memoryGroup} from './memory-universe.mjs';
import {usd,unifiedPilotMobileView} from './mobile-brain-view.mjs';
import {study371} from './mobile-workspace-371.mjs';
const finite=Number.isFinite,M=60000;
export const signedPct=x=>finite(x)?(x>0?'+':'')+x.toFixed(2)+'%':'—';
export const tradeNetPct=(net,notional)=>finite(net)&&finite(notional)&&notional>0?100*net/notional:null;
const count=n=>Number.isSafeInteger(n)&&n>=0?n:null;
const fmt=n=>n===null||n===undefined?'—':String(n);
const money=n=>finite(n)?(n>0?'+':'')+usd(n):'—';
export function cockpitView(data,now){
 const fresh=data?.state==='FRESH'&&finite(data.completedAt)&&data.completedAt<=now+1000&&now-data.completedAt<=3*M;
 const p=unifiedPilotMobileView(data),profiles=data?.marketProfiles;
 const train=profiles?.cohorts?.TRAIN??{},candidates=profiles?.candidates??{};
 const replay=data?.profileReplay;
 const replayFresh=fresh&&finite(replay?.slot)&&replay.slot<=now&&now-replay.slot<3*M;
 const archive=data?.ledgerEvidence?.archive,study=data?.entryExit370;
 const groups=Object.entries(MEMORY_GROUPS).map(([group,symbols])=>({
 group,total:symbols.length,directions:['LONG','SHORT'].map(direction=>{
  const key=group+'/'+direction,b=train[key]?.BASE_30,a=train[key]?.ATR_COST,c=candidates[key];
  const h=p?.history.filter(x=>memoryGroup(x.symbol)===group&&x.direction===direction);
  const net=h?.length&&h.every(x=>finite(x.netBeforeFunding))?h.reduce((s,x)=>s+x.netBeforeFunding,0):null;
  const expected=count(a?.expected),paired=count(a?.paired);
  return {direction,n:h?h.length:null,net,baseN:count(b?.measured),atrN:count(a?.measured),expected,paired,
   pairedLift:paired>0&&finite(a?.pairedNet)?a.pairedNet/paired:null,
   nomination:typeof c?.arm==='string'?c.arm:null,holdout:c?.holdoutPassed===true,active:c?.paperActivation===true};
 })}));
 const qualified=Object.values(candidates).filter(c=>c?.holdoutPassed===true).length;
 const active=Object.values(candidates).filter(c=>c?.paperActivation===true).length;
 const measured=Object.keys(train).length===8&&Object.values(train).every(c=>count(c?.BASE_30?.measured)!==null)?Object.values(train).reduce((s,c)=>s+c.BASE_30.measured,0):null;
 const review=data?.astra?.lastReview;
 const currentReview=fresh&&data?.astra?.state==='REVIEW_RECEIVED'&&review?.state==='REVIEW_RECEIVED';
 const net=p?.net,base=finite(p?.initial)&&p.initial>0?p.initial:null;
 const historyComplete=!!p&&p.history.length===p.trades&&p.history.every(t=>finite(t.netBeforeFunding)&&finite(t.costBps)&&finite(t.notional)&&t.notional>0);
 const cost=historyComplete?p.history.reduce((s,t)=>s+t.costBps*t.notional/10000,0):null;
 const gross=historyComplete?p.history.reduce((s,t)=>s+t.netBeforeFunding,0)+cost:null;
 return {fresh,available:['FRESH','STALE'].includes(data?.state),commit:data?.commit??null,at:data?.completedAt,groups,qualified,active,measured,profiles:profiles?{state:profiles.state,phase:profiles.phase,cycles:count(profiles.cycles),missing:count(profiles.missingCycles),resolved:count(profiles.resolved),pending:count(profiles.pending)}:null,
 replay:{state:replayFresh?replay.state:replay?'STALE':'NOT_CHECKED',at:replay?.slot},
 astra:{state:data?.astra?.state??'UNKNOWN',review:review?.state==='REVIEW_RECEIVED'?review.review??null:null,at:review?.at,currentReview,hourlyLocal:fresh?data?.astra?.hourlyLocal??null:null},
 archive:archive?{state:archive.state,rotation:archive.rotationRequired===true,backup:archive.independentBackup===true,count:count(archive.verifiedCount)}:null,
 study:study?{state:study.state,phase:study.phase,cycles:count(study.cycles),resolved:count(study.resolved),pending:count(study.pending),missing:count(study.missingCycles),candidates:Object.values(study.candidates??{}).filter(x=>x.arm).length,holdout:Object.values(study.candidates??{}).filter(x=>x.holdoutPassed).length}:null,
 pilotReplay:fresh&&finite(data?.pilotReplay?.slot)&&now-data.pilotReplay.slot<3*M?data.pilotReplay.state:'NOT_CHECKED',
 pilot:p?{cycles:count(p.cycles),missing:count(p.missingCycles),halt:p.halt??null,trades:count(p.trades),wins:count(p.wins),losses:count(p.losses),returnPct:base&&finite(net)?100*net/base:null,winRate:p.trades>0&&finite(p.wins)?100*p.wins/p.trades:null,cost,gross,net,historyComplete}:null};
}
export async function ledgerSnapshot370(data,now){
 const v=cockpitView(data,now),p=unifiedPilotMobileView(data);
 if(!v.fresh||!v.pilot?.historyComplete||!p||!finite(p.balance)||!finite(p.slot)||new Set(p.history.map(x=>x.id)).size!==p.history.length||Math.abs(p.history.reduce((s,h)=>s+h.netBeforeFunding,0)-p.net)>1e-6)throw Error('INCOMPLETE_LEDGER_SNAPSHOT');
 const payload=JSON.stringify({policy:'paper347-local-diagnostic-backup-v1',slot:p.slot,commit:data.commit,initial:p.initial,balance:p.balance,history:p.history,positions:p.positions,pending:p.pending,notTrade:true,ordersSent:0,historyDeleted:false});
 const hash=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(payload));
 return {slot:p.slot,sha256:Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join(''),payload,source:'SERVER_DIAGNOSTIC_SNAPSHOT',rotationPerformed:false};
}
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n;};
const tone=n=>!finite(n)?'muted':n>0?'green':n<0?'red':'muted';
function item(title,value,sub,cls='muted'){
 const n=el('div',undefined,'mb369-tile');n.append(el('small',title),el('b',value,cls),el('small',sub));return n;
}
export function renderCockpit(root,data,now,{refresh,studyRender}={}){
 const x=cockpitView(data,now),wrap=el('div',undefined,'mb369-cockpit');
 const head=el('div',undefined,'mb369-head');head.append(el('b','ЦЕНТР САМООБУЧЕНИЯ'),el('small',(x.commit??'—')+' · '+(x.fresh?'Свежий снимок':'Нет свежих данных'),x.fresh?'green':'neutral'));
 if(refresh){const b=el('button','Обновить','mb369-refresh');b.type='button';b.onclick=refresh;head.append(b);}
 wrap.append(head);
 if(!x.available){wrap.append(el('p','Серверные данные недоступны.','neutral'));root.append(wrap);return;}
 const p=x.pilot,pr=x.profiles,s=study371(data,now);
 const grid=el('div',undefined,'mb369-grid');
 grid.append(item('MARKET MEMORY',fmt(p?.cycles)+' циклов #347','Пропуски: '+fmt(p?.missing),x.fresh&&p?.missing===0?'green':'neutral'),
 item('EXACT REPLAY',x.replay.state==='EXACT_STATE_MATCH'?'Совпадение':x.replay.state==='NOT_CHECKED'?'Не проверено':x.replay.state,'Проверка соседних циклов',x.replay.state==='EXACT_STATE_MATCH'?'green':'neutral'),
 item('OPTUNA','Прогон не подтверждён','Механизм #370 · без отчёта полного TRAIN'),
 item('ASTRA',x.astra.currentReview?'Отчёт получен':x.astra.state,'Ежедневный анализ · каждый час локальная диагностика · без новых ордеров',x.astra.currentReview?'green':'muted'),
 item('GATEKEEPER #370',s.available?fmt(s.holdout)+' / 8 прошли HOLDOUT':'—',s.available?'FORWARD: '+fmt(s.forward)+' / 8 · в портфеле '+fmt(s.active):'Нет данных',s.fresh&&s.active>0?'green':'neutral'),
 item('SELF EVOLUTION #370',s.available?(s.phase??'—')+' · '+fmt(s.cycles)+' циклов':'—','Завершено: '+fmt(s.resolved),s.fresh?'green':'neutral'),
 item('WATCHDOG',p?.halt?'Стоп портфеля':p&&x.fresh&&p.missing===0?'Без пропусков':'Проверить состояние',p?.halt?String(p.halt):'Циклы #347 · не проверка всей защиты',p?.halt?'red':p&&x.fresh&&p.missing===0?'green':'neutral'),
 item('АРХИВ',x.archive?.state??'Нет данных','Проверено записей: '+fmt(x.archive?.count),x.fresh&&x.archive?.backup&&!x.archive.rotation?'green':'neutral'),
 item('REPLAY #370',s.fresh&&data.entryExitReplay?.slot===data.entryExit370?.slot?data.entryExitReplay.state:'Не проверено','Соседние циклы · не полный прогон',s.fresh&&data.entryExitReplay?.slot===data.entryExit370?.slot&&['EXACT_STATE_MATCH','EXACT_SEED_MATCH'].includes(data.entryExitReplay.state)?'green':'neutral'),
 item('REPLAY #347',x.pilotReplay==='EXACT_PILOT_STATE_MATCH'?'Совпадение':x.pilotReplay,'Реальное состояние paper-ядра · соседние циклы',x.pilotReplay==='EXACT_PILOT_STATE_MATCH'?'green':'neutral'));
 wrap.append(grid);
 if(studyRender)studyRender(wrap);
 if(x.study)wrap.append(el('small','Исследование #370: кандидаты '+x.study.candidates+'/8 · HOLDOUT '+x.study.holdout+'/8 · без переключения портфеля.'));
 if(x.pilot?.historyComplete&&x.fresh){const b=el('button','Скачать копию журнала #347','mb-history-more');b.type='button';b.onclick=async()=>{b.disabled=true;try{const doc=await ledgerSnapshot370(data,Date.now());const url=URL.createObjectURL(new Blob([JSON.stringify(doc,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='WEEX-paper347-'+doc.slot+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);b.textContent='Копия подготовлена к сохранению';}catch{b.textContent='Не удалось подготовить копию';}finally{b.disabled=false;}};wrap.append(b,el('small','Локальный снимок журнала с SHA-256, не подтверждение внешнего бэкапа или ротации.'));}
 if(x.archive?.rotation||x.archive&&!x.archive.backup)wrap.append(el('p','АРХИВ · '+(x.archive.rotation?'Требуется ротация. ':'')+(!x.archive.backup?'Независимая копия не подтверждена.':''),'mb369-warning neutral'));
 const previous=el('details',undefined,'mb371-previous');previous.append(el('summary','8 ГРУПП · РЕЗУЛЬТАТ #347 / TRAIN'),el('small','Предыдущие профили #367 · отдельно от #370'));
 const market=el('div',undefined,'mb369-market-grid');
 const names={CRYPTO:'Крипта',FX:'Валюты',METALS:'Металлы',EQUITY:'Акции'};
 for(const g of x.groups){const c=el('section',undefined,'mb369-tile');c.append(el('b',names[g.group]+' · '+g.total));
  for(const d of g.directions){const r=el('div',undefined,'mb369-direction');r.append(el('small',d.direction),el('b',d.n===0?'Нет сделок':money(d.net),tone(d.net)),el('small','Закрыто: '+fmt(d.n)+' · TRAIN BASE / ATR: '+fmt(d.baseN)+' / '+fmt(d.atrN)));
   if(d.pairedLift!==null)r.append(el('small','ATR Δ / пару: '+(d.pairedLift>0?'+':'')+d.pairedLift.toFixed(2)+' bps',tone(d.pairedLift)));
   r.append(el('small',d.nomination?'Кандидат: '+d.nomination:'Кандидата нет'));c.append(r);}
  market.append(c);}
 previous.append(market,el('small','USD — история портфеля; TRAIN #367 — отдельное моделирование. Не суммировать.'));wrap.append(previous);
 wrap.append(el('h3','ЭКОНОМИКА И ОБУЧЕНИЕ'));
 const econ=el('div',undefined,'mb369-grid');econ.append(item('До расходов',money(p?.gross),'Закрытая история',tone(p?.gross)),item('Модельные расходы',finite(p?.cost)?usd(p.cost):'—','Без подтверждённого funding'),item('Net PnL',money(p?.net),'До funding',tone(p?.net)),item('Win rate',finite(p?.winRate)?p.winRate.toFixed(1)+'%':'—',fmt(p?.wins)+' / '+fmt(p?.trades)+' прибыльных'));wrap.append(econ);
 const details=el('details',undefined,'mb369-review');details.append(el('summary','Последний отчёт ASTRA'));
 if(x.astra.hourlyLocal){const h=x.astra.hourlyLocal;details.append(el('small','Локальный срез за час: '+h.state+(h.state==='OBSERVED'?' · '+fmt(h.n)+' сделок · '+money(h.netBeforeFunding)+' до funding · расходы '+money(h.modeledCost):'')));}
 if(x.astra.review){for(const [k,name] of [['finding','Вывод'],['limitation','Ограничение'],['nextTest','Следующий тест']]){details.append(el('b',name),el('p',x.astra.review[k]??'—'));}if(finite(x.astra.at))details.append(el('small',new Date(x.astra.at).toLocaleString('ru-RU',{timeZone:'Europe/Berlin'})+' · Берлин'));}else details.append(el('p','Нет подтверждённого отчёта.','muted'));
 wrap.append(details,el('h3','ПОСЛЕДНИЕ ПРОВЕРКИ'),el('small','Точный реплей: '+x.replay.state+(finite(x.replay.at)?' · '+new Date(x.replay.at).toLocaleString('ru-RU',{timeZone:'Europe/Berlin'}):'')),el('small','Новые профили: '+(pr?'завершено сценариев '+fmt(pr.resolved)+' · в проверке '+fmt(pr.pending):'нет данных')+' · допущено к портфелю '+(pr?x.active:'—')),el('p','Приоритет: ATR / расходы → H60 / H120 → Time-Decay → независимый тест. Подтверждённое улучшение PnL пока не следует из этих данных.','mb369-note'));
 root.append(wrap);
}
