// Display-only #301: no market requests, no signal generation or writes.
import {entryCardState,entryPreview} from './bingx-entry-card.mjs';
const M=60000,pos=x=>Number.isFinite(x)&&x>0;
export function minuteReference(symbol,one){
 return {symbol,bars:one.slice(-18).map(b=>({at:b.closeTime,close:b.close}))};
}
export function freshQuote(q,symbol,now,maxAge=10000){
 return q?.symbol===symbol&&pos(q.price)&&Number.isSafeInteger(q.at)&&q.at<=now&&now-q.at<maxAge;
}
export function priceMoves(symbol,quote,reference,now){
 const empty={1:null,5:null,15:null};
 if(!freshQuote(quote,symbol,now,15000)||reference?.symbol!==symbol||!Array.isArray(reference.bars))return empty;
 const bars=reference.bars,latest=bars.at(-1)?.at;
 if(!Number.isSafeInteger(latest)||latest>quote.at||quote.at-latest>=90000||bars.some((b,i)=>!pos(b.close)||!Number.isSafeInteger(b.at)||b.at%M!==0||i&&b.at-bars[i-1].at!==M))return empty;
 for(const n of [1,5,15]){
  const t=Math.floor((quote.at-n*M)/M)*M,b=bars.find(x=>x.at===t);
  if(b)empty[n]=100*(quote.price/b.close-1);
 }
 return empty;
}
export function zoneDistance(c,q,now){
 if(!c||!freshQuote(q,c.symbol,now)||!pos(c.entryLow)||!pos(c.entryHigh)||c.entryLow>c.entryHigh)return null;
 return q.price<c.entryLow?100*(q.price/c.entryLow-1):q.price>c.entryHigh?100*(q.price/c.entryHigh-1):0;
}
export function signedPct(x){return Number.isFinite(x)?(x<0?'−':'+')+Math.abs(x).toFixed(2).replace('.',',')+'%':'—'}
export function boardState(c,{now,quote,verified,archived=false,terminal=null}){
 if(archived||now>=c?.expiresAt)return 'EXPIRED';
 if(terminal==='INVALIDATED'||terminal==='OUTSIDE_ZONE')return terminal;
 if(c?.costs?.reason||!Number.isFinite(c?.costs?.stopLossPct))return 'LEVELS_UNAVAILABLE';
 return entryCardState(c,{now,quote,verified,archived});
}
export const PILOT_END=Date.parse('2026-12-09T19:00:00Z');
export const TERMINAL_KEY='bingx-301-entry-terminal-v1';
export function readTerminal(storage,key=TERMINAL_KEY){
 try{const a=JSON.parse(storage.getItem(key)??'[]');if(!Array.isArray(a))throw Error('INVALID_RECEIPTS');return {ok:true,rows:a.filter(x=>/^[a-f0-9]{24}$/.test(x?.c?.id??'')&&['INVALIDATED','OUTSIDE_ZONE'].includes(x.state)&&Number.isSafeInteger(x.now)&&x.quote?.symbol===x.c.symbol&&pos(x.quote.price)&&x.reason===x.state).slice(-500)}}catch{return {ok:false,rows:[]}}
}
export function recordTerminal(storage,c,state,quote,now,key=TERMINAL_KEY){
 const read=readTerminal(storage,key);if(!read.ok)return {ok:false,rows:[]};
 if(read.rows.some(x=>x.c.id===c.id))return read;
 if(!['INVALIDATED','OUTSIDE_ZONE'].includes(state)||!freshQuote(quote,c.symbol,now))return read;
 const rows=[...read.rows,{c,state,quote,now,reason:state}].slice(-500);
 try{storage.setItem(key,JSON.stringify(rows));return {ok:true,rows}}catch{return {ok:false,rows}}
}
export function boardContext(d,now){
 if(d?.continuous!==true&&(now>=PILOT_END||Number.isSafeInteger(d?.pilotEndExclusive)&&now>=d.pilotEndExclusive))return 'PILOT_ENDED';
 if(!d||d.archived!==false||d.slot!==Math.floor(now/300000)*300000||!Number.isSafeInteger(d.observedAt)||d.observedAt>now||now-d.observedAt>90000)return 'STALE';
 if(d.pending||d.verified!==d.expected||d.expected!==17)return 'PARTIAL';
 return 'CURRENT';
}
export function boardEmpty(context){return context==='PILOT_ENDED'?'Сканер остановлен · пилот завершён. Живой график не означает работу сканера.':context==='STALE'?'Нет свежего журнала · входы не проверены':context==='PARTIAL'?'Журнал неполный · подтверждения ещё проверяются':'Нет подтверждённых входов'}
export function boardPlacement(state){return ['INVALIDATED','OUTSIDE_ZONE','EXPIRED'].includes(state)?'history':state==='NOT_ENTRY'?'none':'main'}

const labels={CONFIRMED_REVIEW:'Подтверждён · Цена в зоне',EXPIRED:'Просрочен · история',INVALIDATED:'Отменён · история',OUTSIDE_ZONE:'Неактуален: цена вне зоны',WAIT_FRESH_QUOTE:'Нужна свежая проверка цены',LEVELS_UNAVAILABLE:'Не хватает исходных уровней',NOT_ENTRY:'Не вход'};
export function renderEntryCard(c,{state,quote=null,now=Date.now(),demo=false,onOpen=null,terminalAt=null}={}){
 const el=(tag,txt,cls)=>{const a=document.createElement(tag);if(txt!==undefined)a.textContent=txt;if(cls)a.className=cls;return a};
 const v=x=>Number.isFinite(x)?String(x).replace('.',','):'—',pct=x=>Number.isFinite(x)?signedPct(x):'—',time=x=>Number.isSafeInteger(x)?new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Berlin',dateStyle:'short',timeStyle:'medium'}).format(x)+' Berlin':'—';
 const root=el('article',undefined,'entry-card'),k=c.costs;root.dataset.id=c.id;root.dataset.state=state;root.dataset.active=String(!demo&&state==='CONFIRMED_REVIEW');
 const head=el('div',undefined,'entry-head');head.append(el('strong',c.symbol),el('b',c.direction,c.direction==='LONG'?'green':'red'));root.append(head,el('div',(demo?'ДЕМО · Не вход · ':'')+(labels[state]??state),'entry-status '+(root.dataset.active==='true'?'green':'neutral')));
 const levels=el('dl',undefined,'entry-levels');
 for(const [key,name,value,cls] of [['entry','ENTRY',v(c.entry)],['zone','Зона',v(c.entryLow)+' – '+v(c.entryHigh)],['stop','SL / отмена',v(c.stop),'red'],['target','TP',v(c.target),'green'],['expires','Действует до',time(c.expiresAt)],['loss','Убыток SL после затрат',Number.isFinite(k.stopLossPct)?'−'+v(k.stopLossPct)+'%':'—','red'],['net','TP после затрат',Number.isFinite(k.targetNetPct)?(k.targetNetPct<0?'−':'+')+v(Math.abs(k.targetNetPct))+'%':'—',k.targetNetPct<0?'red':'green'],['distance','Отклонение от зоны',pct(zoneDistance(c,quote,now))]]){
 const val=el('dd',value,cls);val.dataset.field=key;levels.append(el('dt',name),val)}
 if(onOpen&&state==='WAIT_FRESH_QUOTE'){const b=el('button','Открыть '+c.symbol.replace(/USDT$/,''),'entry-open');b.type='button';b.onclick=()=>onOpen(c.symbol);root.append(b)}if(Number.isSafeInteger(terminalAt))root.append(el('small','Зафиксировано: '+time(terminalAt)+' · '+state));root.append(levels,el('small','ID '+c.id,'entry-id'),el('small','Комиссия '+v(k.feeBpsEntry/100)+'% + '+v(k.feeBpsExit/100)+'% (оценка) · спред '+(k.spreadBps===null?'—':v(k.spreadBps/100)+'%')+' · проскальзывание '+v(k.slippageBpsEntry/100)+'% + '+v(k.slippageBpsExit/100)+'% (оценка). Funding не включён при неизвестном времени выхода. % от номинала. SL не гарантирует исполнение.'));
 const d=el('details');d.append(el('summary','Предпросмотр ntfy · не отправлено'),el('pre',entryPreview(c,state)));root.append(d);return root;
}
