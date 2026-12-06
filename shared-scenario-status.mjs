// Shared manual read-only scenario status; no extra polling or notification.
import {MEMORY_GROUPS} from './memory-universe.mjs';
export function mountScenarioStatus(root,selected){
 if(!root)return;
 const el=(tag,txt)=>{const a=document.createElement(tag);a.textContent=txt;return a};
 const title=el('h2','SMART SCENARIO · MEGA CORE'),button=el('button','Проверить сценарий'),status=el('p','Исследование · не вход'),body=el('div','');
 root.append(title,button,status,body);button.type='button';
 let select=null;
 if(typeof selected!=='function'){select=el('select','');for(const [g,symbols] of Object.entries(MEMORY_GROUPS)){const group=document.createElement('optgroup');group.label=({CRYPTO:'Криптовалюты',METALS:'Металлы',FX:'Валюты',EQUITY:'Акции'})[g];for(const x of symbols){const o=el('option',x);o.value=x;group.append(o)}select.append(group)}root.insertBefore(select,button)}
 const labels={WAIT_PULLBACK:'Ожидание отката',WAIT_STRUCTURE:'Ожидание подтверждения структуры',BREAK_OBSERVED:'Пробой замечен · исследование',EXPIRED:'Срок истёк',INVALIDATED:'Сценарий отменён',UNAVAILABLE:'Нет подтверждённого сценария'};
 button.onclick=async()=>{const symbol=select?select.value:selected();button.disabled=true;body.replaceChildren();status.textContent='Загрузка '+symbol+'…';try{
  const r=await fetch('/api/signals?mode=scenario-status&symbol='+encodeURIComponent(symbol),{cache:'no-store',signal:AbortSignal.timeout(10000)});const d=await r.json();if(!r.ok){status.textContent=symbol+' · нет свежих синхронизированных данных ('+(d.reason??'UNAVAILABLE')+'). Не вход.';return;}if(d.symbol!==symbol||d.state!=='OBSERVATION_ONLY'||Date.now()-d.observedAt>180000||d.observedAt>Date.now()||d.notTrade!==true)throw Error('STALE');
  status.textContent=symbol+' · '+(labels[d.stage]??'Неизвестно')+' · '+(d.direction===1?'LONG WATCH':d.direction===-1?'SHORT WATCH':'—');
  const tf=[1,3,5,15,30,60,240].map(n=>(n<60?n+'M':n/60+'H')+': '+(d.frames?.[n]===1?'↑':d.frames?.[n]===-1?'↓':d.frames?.[n]===0?'—':'?')).join(' · ');
  const wedge=[3,5,15].map(n=>{const w=d.wedge?.[n];return n+'M: '+(w?.state==='BREAK_OBSERVED'?'пробой '+(w.kind==='RISING_WEDGE'?'↓':'↑'):w?.state==='FORMING'?(w.kind==='RISING_WEDGE'?'восходящий':'нисходящий'):w?.state==='NO_PATTERN'?'нет клина':w?.state==='LATE_OR_OUTSIDE'?'поздно / вне фигуры':'нет данных')}).join(' · ');
  const fib=[30,60,240].map(n=>{const z=d.fib?.[n];return (n<60?n+'M':n/60+'H')+': '+(z?.bounds?z.bounds.map(x=>Number(x.toPrecision(7))).join('–')+' · '+({TOUCHED:'касание',WAIT_PULLBACK:'ожидание',INVALIDATED:'отменён',EXPIRED:'истёк'}[z.state]??z.state):'нет данных')}).join(' | ');
  body.append(el('small','Рынок: '+(d.group??'—')+' · '+(d.sessionPreference==='OUTSIDE_MODEL_SESSION'?'вне модельной сессии':d.sessionPreference==='IN_MODEL_SESSION'?'модельная сессия':'сессия неизвестна')+' · горизонт базовой модели: '+(d.modelHoldMinutes??'—')+' мин. Исследовательские сравнения остаются отдельными.'));
  const q=d.quality;
  if(q){body.append(el('p','SMART ABSORPTION (прокси) · '+q.absorption),el('p','SMART RETEST · '+q.pending+' в наблюдении · '+Object.entries(q.retestStates??{}).map(([k,v])=>k+': '+v).join(' · ')),el('p','SELF LEARNING · '+q.measured+' завершённых сопоставимых сценариев · '+q.missingPaths+' пропусков данных'));for(const [k,g] of Object.entries(q.scores??{})){body.append(el('small',k+' · n='+g.anchors+' · '+Object.entries(g.arms??{}).map(([a,v])=>a+': '+(v.meanNetBps===null?'—':v.meanNetBps.toFixed(2)+' bps')+' / '+v.entered+' входов').join(' | ')))}}
  body.append(el('p',tf),el('p','FIB 38,2–61,8% · '+fib),el('p','WEDGE · '+wedge),el('p','TRIANGLE · '+[3,5,15].map(n=>n+'M: '+(d.triangles?.[n]??'UNAVAILABLE')).join(' · ')),el('p','Ранний клин (1 правый бар) · '+[3,5,15].map(n=>n+'M: '+(d.earlyWedge?.[n]??'UNAVAILABLE')).join(' · ')),el('p','SMART ENTRY: сравнение 0/3/5/10/15 мин · SMART EXIT: исходный план / разворот'),el('p','Сценарии в ожидании: '+(d.timingExit?.pending??0)+' · оценено в последней записи: '+(d.timingExit?.measured??0)),el('small','FORECAST / FOLLOWER / NEWS: единое подтверждение пока не установлено. Наблюдение не является торговым сигналом.'));
 }catch{status.textContent='Нет свежего сценария для '+symbol+' (MEMORY: 31 инструмент).'}finally{button.disabled=false}};
}
