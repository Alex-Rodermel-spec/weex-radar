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
const labels={CONFIRMED_REVIEW:'Подтверждён · цена в зоне',EXPIRED:'Просрочен · история',INVALIDATED:'Отменён · история',OUTSIDE_ZONE:'Неактуален · цена вне зоны',WAIT_FRESH_QUOTE:'Нет свежей сверки цены',LEVELS_UNAVAILABLE:'Не хватает исходных уровней',NOT_ENTRY:'Не вход'};
export function renderEntryCard(c,{state,quote=null,now=Date.now(),demo=false}={}){
 const el=(tag,txt,cls)=>{const a=document.createElement(tag);if(txt!==undefined)a.textContent=txt;if(cls)a.className=cls;return a};
 const v=x=>Number.isFinite(x)?String(x).replace('.',','):'—',pct=x=>Number.isFinite(x)?signedPct(x):'—',time=x=>Number.isSafeInteger(x)?new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Berlin',dateStyle:'short',timeStyle:'medium'}).format(x)+' Berlin':'—';
 const root=el('article',undefined,'entry-card'),k=c.costs;root.dataset.id=c.id;root.dataset.state=state;root.dataset.active=String(!demo&&state==='CONFIRMED_REVIEW');
 const head=el('div',undefined,'entry-head');head.append(el('strong',c.symbol),el('b',c.direction,c.direction==='LONG'?'green':'red'));root.append(head,el('div',(demo?'ДЕМО · Не вход · ':'')+(labels[state]??state),'entry-status '+(root.dataset.active==='true'?'green':'neutral')));
 const levels=el('dl',undefined,'entry-levels');
 for(const [key,name,value,cls] of [['entry','ENTRY',v(c.entry)],['zone','Зона',v(c.entryLow)+' – '+v(c.entryHigh)],['stop','SL / отмена',v(c.stop),'red'],['target','TP',v(c.target),'green'],['expires','Действует до',time(c.expiresAt)],['loss','Убыток SL после затрат',Number.isFinite(k.stopLossPct)?'−'+v(k.stopLossPct)+'%':'—','red'],['net','TP после затрат',Number.isFinite(k.targetNetPct)?(k.targetNetPct<0?'−':'+')+v(Math.abs(k.targetNetPct))+'%':'—',k.targetNetPct<0?'red':'green'],['distance','Отклонение от зоны',pct(zoneDistance(c,quote,now))]]){
 const val=el('dd',value,cls);val.dataset.field=key;levels.append(el('dt',name),val)}
 root.append(levels,el('small','ID '+c.id,'entry-id'),el('small','Комиссия '+v(k.feeBpsEntry/100)+'% + '+v(k.feeBpsExit/100)+'% (оценка) · спред '+(k.spreadBps===null?'—':v(k.spreadBps/100)+'%')+' · проскальзывание '+v(k.slippageBpsEntry/100)+'% + '+v(k.slippageBpsExit/100)+'% (оценка). Funding не включён при неизвестном времени выхода. % от номинала. SL не гарантирует исполнение.'));
 const d=el('details');d.append(el('summary','Предпросмотр ntfy · не отправлено'),el('pre',entryPreview(c,state)));root.append(d);return root;
}
