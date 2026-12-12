// Read-only trace of the saved SMART SCENARIO model, not AUTO TRADER or live orders.
const pos=x=>Number.isFinite(x)&&x>0;
const time=(x,now)=>Number.isSafeInteger(x)&&x>0&&x<=now;
function execution(s,now){
 if(!s||!['LONG','SHORT'].includes(s.direction)||!pos(s.paperEntry)||!time(s.entryAt,now))return null;
 const closed=pos(s.exit)&&time(s.exitAt,now)&&s.exitAt>s.entryAt;
 const active=s.state==='ACTIVE'&&!closed;
 if(!active&&!closed)return null;
 return {direction:s.direction,entryAt:s.entryAt,entryPrice:s.paperEntry,entryAction:s.direction==='LONG'?'BUY':'SELL',exitAction:s.direction==='LONG'?'SELL':'BUY',exitAt:closed?s.exitAt:null,exitPrice:closed?s.exit:null,netBps:closed&&Number.isFinite(s.netBps)?s.netBps:active&&Number.isFinite(s.markNetBps)?s.markNetBps:null,reason:closed?s.reason??null:null,closed,tp1Reached:typeof s.tp1Reached==='boolean'?s.tp1Reached:null};
}
export function scenarioTrace(p,now){
 if(!Number.isFinite(now)||p?.policy!=='dynamic-lifecycle-v1'||p.notTrade!==true||p.tradeReady!==false||!time(p.observedAt,now)||now-p.observedAt>180000)return null;
 const current=execution(p.scenario,now),last=execution(p.lastOutcome,now);
 return {current,last,shown:current??last,state:p.state,reason:p.scenario?.reason??null};
}
export function scenarioMarkers(t,rows,duration){
 if(!t?.shown||!Array.isArray(rows)||!Number.isFinite(duration)||duration<=0)return [];
 const s=t.shown,out=[];
 for(const [kind,action,at,price] of [['ENTRY',s.entryAction,s.entryAt,s.entryPrice],['EXIT',s.exitAction,s.exitAt,s.exitPrice]]){
  if(!pos(price)||!Number.isSafeInteger(at))continue;
  // entryAt is model bar open; exitAt is the completed bar's end.
  const instant=kind==='EXIT'?at-1:at;
  const index=rows.findIndex(b=>!b.forming&&Number.isSafeInteger(b.time)&&instant>=b.time&&instant<b.time+duration);
  if(index>=0)out.push({kind,action,at,price,index});
 }
 return out;
}
const fmt=x=>Number.isFinite(x)?new Intl.NumberFormat('ru-RU',{maximumSignificantDigits:9}).format(x):'—';
const stamp=x=>Number.isSafeInteger(x)?new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Berlin',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(x):'—';
const REASON={TIME:'Выход по времени',STOP:'Stop Loss',TAKE:'Take Profit',STOP_BEFORE_ENTRY:'Стоп до входа',PLAN_INVALID_BEFORE_FILL:'План отменён до входа'};
export function renderScenarioTrace(root,t,markers=[]){
 const e=(tag,text,cls)=>{const a=document.createElement(tag);a.textContent=text;if(cls)a.className=cls;return a;};
 root.replaceChildren(e('h3','SMART SCENARIO · как отработал'));
 if(!t){root.append(e('p','Нет свежих серверных данных сценария.','muted'));return;}
 const s=t.shown;
 if(!s){root.append(e('p','Нет сохранённого модельного входа. Условные уровни не являются покупкой или продажей.','muted'));return;}
 const heading=e('div',s.direction+' · '+(s.closed?'закрытая модельная сделка':'открытая модельная сделка'),'trace-heading');
 root.append(heading);
 if(!t.current&&t.last)root.append(e('small','Последняя завершённая сделка; текущий план ещё не вошёл или отменён.'));
 const row=(action,at,price)=>{const d=e('div','','trace-row');d.append(e('b',action,action==='BUY'?'green':'red'),e('span',stamp(at)),e('b',fmt(price)));return d;};
 root.append(row(s.entryAction,s.entryAt,s.entryPrice));
 if(s.closed)root.append(row(s.exitAction,s.exitAt,s.exitPrice),e('small','Длительность: '+fmt((s.exitAt-s.entryAt)/60000)+' мин · '+(REASON[s.reason]??s.reason??'Причина неизвестна')));
 else root.append(e('p','Выход ещё не зафиксирован.','neutral'));
 if(s.tp1Reached!==null)root.append(e('small','TP1: '+(s.tp1Reached?'отметка достигнута':'не достигнута')+' · не частичное исполнение'));
 if(Number.isFinite(s.netBps))root.append(e('p',(s.closed?'Нетто: ':'Текущая модельная оценка: ')+(s.netBps>0?'+':'')+(s.netBps/100).toFixed(3).replace('.',',')+'%',s.netBps>0?'green':s.netBps<0?'red':'muted'));
 const needed=s.closed?2:1;
 if(markers.length<needed)root.append(e('small','Не все отметки находятся в видимых свечах. Увеличь период или уменьши масштаб. Время и цена выше сохранены сервером.'));
 if(t.current&&!t.current.closed&&t.last&&t.last.entryAt!==s.entryAt)root.append(e('small','Предыдущая завершённая: '+t.last.direction+' · '+t.last.entryAction+' '+fmt(t.last.entryPrice)+' ('+stamp(t.last.entryAt)+') · '+t.last.exitAction+' '+fmt(t.last.exitPrice)+' ('+stamp(t.last.exitAt)+')'));
 root.append(e('small','Время Берлин. Модельные цены, не реальные ордера. Отметка EXIT относится к свече, на закрытии которой записан результат.'));
}
