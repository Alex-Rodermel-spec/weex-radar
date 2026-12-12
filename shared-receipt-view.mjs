// Shared read-only status on desktop and mobile. Publication is not execution or advice.
export const SOURCE='sent ntfy confirmed alerts (WEEX only)';
const MAX_AGE=30000;
const pos=x=>Number.isFinite(x)&&x>0;
export function receiptView(payload,now){
 const base={notTrade:true,tradeReady:false,active:[],recent:[]};
 if(!Number.isSafeInteger(now)||payload?.source!==SOURCE||payload?.view!=='receipts'||!Number.isSafeInteger(payload.generatedAt)||payload.generatedAt>now+1000||now-payload.generatedAt>MAX_AGE||!Array.isArray(payload.signals)||payload.signals.length>80)return {...base,state:'UNAVAILABLE'};
 const rows=payload.signals.filter(a=>a&&/^[A-Z0-9]{2,24}$/.test(a.symbol)&&['LONG','SHORT'].includes(a.direction)&&Number.isSafeInteger(a.sentAt)&&a.sentAt<=now&&a.sentAt>=now-110*60000&&[a.entry,a.stop,a.take].every(pos)&&(a.direction==='LONG'?a.stop<a.entry&&a.entry<a.take:a.take<a.entry&&a.entry<a.stop)).sort((a,b)=>b.sentAt-a.sentAt);
 const latest=new Map();for(const a of rows)if(!latest.has(a.symbol))latest.set(a.symbol,a);
 const recent=[...latest.values()].map(a=>{
 const deadline=Number.isSafeInteger(a.expiresAt)&&a.expiresAt>a.sentAt&&a.expiresAt-a.sentAt<=180000;
 const state=!deadline?'UNKNOWN_DEADLINE':a.expiresAt<=now?'EXPIRED':a.decisionAtAlert==='CHECK'?'CHECK':a.decisionAtAlert==='WAIT'||a.decisionAtAlert==='SKIP'?'BLOCKED':'UNKNOWN_DECISION';
 return {symbol:a.symbol,direction:a.direction,sentAt:a.sentAt,expiresAt:deadline?a.expiresAt:null,entry:a.entry,stop:a.stop,take:a.take,state};
 });
 const active=recent.filter(a=>a.state==='CHECK');
 return {...base,state:active.length?'CHECK':'NO_ACTIVE',active,recent};
}
const clock=t=>new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(t);
export function mountReceiptPanel(root){
 if(!root)return;
 const el=(tag,txt)=>{const n=document.createElement(tag);n.textContent=txt;return n};
 const heading=el('h2','MEGA BRAIN · уведомления телефона'),status=el('p','Нажми «Проверить» для сверки с ntfy.'),button=el('button','Проверить ntfy'),list=el('div',''),note=el('small','Только опубликованные уведомления. Не разрешение на сделку. Срок — из исходного сообщения. SMART ENTRY / EXIT ещё исследуются.');
 status.setAttribute('role','status');button.type='button';root.append(heading,status,button,list,note);
 let data=null,ack=null;
 const ackText=el('small','Публикация ntfy ≠ доставка на телефон.');root.append(ackText);
 function paint(){
 const v=receiptView(data,Date.now());
 list.replaceChildren();
 status.textContent=v.state==='UNAVAILABLE'?'Нет свежей сверки — не считать отсутствием сигналов':v.state==='CHECK'?'Есть опубликованный кандидат — только проверка, не подтверждение входа':'Нет действующих кандидатов в доступном журнале';
 const latest=v.recent[0];if(latest){const k=latest.symbol+' '+latest.direction+' '+clock(latest.sentAt);const b=el('button',ack===k?'Подтверждено тобой на этом устройстве':'Я вижу это сообщение в ntfy: '+k);b.type='button';b.disabled=ack===k;b.onclick=()=>{ack=k;ackText.textContent='Ручная сверка: '+k+' · не автоматическое подтверждение доставки.';paint()};list.append(b);}
 for(const a of [...v.active,...v.recent.filter(x=>x.state!=='CHECK').slice(0,5)]){
 const line=el('p',a.symbol+' · '+a.direction+' · '+({CHECK:'ПРОВЕРИТЬ',EXPIRED:'СРОК ИСТЁК',BLOCKED:'НЕ ВХОДИ',UNKNOWN_DEADLINE:'СРОК НЕИЗВЕСТЕН',UNKNOWN_DECISION:'СТАТУС НЕИЗВЕСТЕН'}[a.state]));
 line.append(el('small',' · '+clock(a.sentAt)+(a.expiresAt?' · до '+clock(a.expiresAt):'')+' · '+a.entry));
 list.append(line);
 }
 }
 button.onclick=async()=>{button.disabled=true;data=null;status.textContent='Сверка с ntfy…';list.replaceChildren();try{const r=await fetch('/api/signals?mode=quality&view=receipts',{cache:'no-store',signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('HTTP');data=await r.json()}catch{data=null}finally{button.disabled=false;paint()}};
 setInterval(()=>{if(!button.disabled&&data)paint()},1000);
}
