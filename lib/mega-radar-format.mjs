// Canonical primary-channel presentation; archive readers accept both versions.
// No signal gate, direction, order or market permission changes.
export const sideLabel=side=>side==='LONG'?'🟢 LONG':'🔴 SHORT';
export const berlin=t=>new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(t);
export function canonicalRadarTitle(title){
 if(typeof title!=='string')return title;
 const m=title.match(/^🧠 MEGA BRAIN · (ВХОДИ|ОЖИДАНИЕ) · ([A-Z0-9]{2,24}) (🟢 LONG|🔴 SHORT) · (RADAR|🔔 ОБЫЧНЫЙ|🟣 СИЛЬНЫЙ)$/u);
 if(!m)return title;
 const side=m[3].endsWith('LONG')?'LONG':'SHORT',arrow=side==='LONG'?'🟩 ⬆️ LONG':'🟥 ⬇️ SHORT';
 if(m[1]==='ВХОДИ'&&m[4]!=='RADAR')return '🟢 ВХОДИ · '+m[2]+' '+arrow+' · '+m[4];
 if(m[1]==='ОЖИДАНИЕ'&&m[4]==='RADAR')return '🔮 ПРОГНОЗ · '+m[2]+' '+arrow+' · 🔵 ОБЫЧНЫЙ';
 return title;
}
export const isConfirmedRadarTitle=title=>typeof title==='string'&&canonicalRadarTitle(title).startsWith('🟢 ВХОДИ · ');
export function primaryRadarNotice(s,notice,{early,now,timer}){
 const side=s.direction;
 if(!['LONG','SHORT'].includes(side)||! /^[A-Z0-9]{2,24}$/.test(s.symbol))return null;
 const prefix='🧠 MEGA BRAIN · ';
 if(early){
  // A watch must have a real signed timer. Other early alerts stay internal.
  if(!timer||s.watchType!=='PRE_BREAK')return null;
  const lines=notice.message.split('\n').filter(l=>/^WEEX · 📍 Сейчас:|^🔑 Подтверждение:|^❌ Отмена сценария:/.test(l));
  if(lines.length!==3)return null;
  const next=(Math.floor(now/300000)+1)*300000;
  return {title:prefix+'ОЖИДАНИЕ · '+s.symbol+' '+sideLabel(side)+' · RADAR',
   message:['Источник: RADAR',...lines,'Следующая проверка: '+berlin(next)+' (через '+Math.max(1,Math.ceil((next-now)/60000))+' мин)','Вход не подтверждён'].join('\n')};
 }
 if(notice.decision!=='ENTER')return null;
 return {title:prefix+'ВХОДИ · '+s.symbol+' '+sideLabel(side)+' · '+(s.level==='STRONG'?'🟣 СИЛЬНЫЙ':'🔔 ОБЫЧНЫЙ'),
  message:'Источник: RADAR\n'+notice.message};
}
