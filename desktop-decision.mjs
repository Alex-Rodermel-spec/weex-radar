// Desktop-only read model. No dispatch, trade execution or prediction engine.
import {marketWatch,freshWeexRow} from './desktop-watch.mjs';
const pos=x=>Number.isFinite(x)&&x>0;
const side=x=>x==='LONG'||x==='SHORT';
const fresh=(at,now,max)=>Number.isSafeInteger(at)&&at<=now&&now-at<=max;
export function decisionView({symbol,now,overviewAt,radar,early,forecast,pressure,structure}){
 const result={symbol,state:'NO_ENTRY',title:'НЕТ ПОДТВЕРЖДЁННОГО ВХОДА',direction:null,deadline:null,entry:null,take:null,stop:null,quote:null,rr:null,tradeReady:false,source:null,reason:'Нет проверенного единого решения.',context:{}};
 const r=fresh(overviewAt,now,90000)&&radar?.symbol===symbol&&freshWeexRow(radar,now)?radar:null;
 const w=r?marketWatch(r,now):null;
 const e=early?.symbol===symbol&&fresh(early.candleCloseTime,now,60000)&&early.level==='EARLY_WATCH'&&side(early.direction)&&Number.isSafeInteger(early.expiresAt)&&early.expiresAt>now&&early.expiresAt<=early.candleCloseTime+60000?early:null;
 const f=forecast?.symbol===symbol&&fresh(forecast.at,now,92000)?forecast:null;
 const p=pressure?.symbol===symbol&&fresh(pressure.at,now,92000)&&Number.isFinite(pressure.buy5)&&pressure.buy5>=0&&pressure.buy5<=100?pressure:null;
 const st=structure?.symbol===symbol&&fresh(structure.at,now,structure.maxAge)&&side(structure.direction)?structure:null;
 result.context={radar:w?.label??'Нет свежего обзора',early:e?e.direction+(e.watchType==='PRE_BREAK'?' · до пробоя':' · минутный пробой'):'Нет активного наблюдения',forecast:f?f.side+' · '+Math.abs(f.score)+'/100':'Нет свежих данных',pressure:p?'BUY '+p.buy5.toFixed(1)+'% / SELL '+(100-p.buy5).toFixed(1)+'%':'Нет свежих данных',structure:st?st.direction+' · '+st.interval:'Нет свежих данных'};
 // A RADAR candidate has levels anchored to the CLOSED 5m price, not an actual fill.
 if(w?.kind==='RADAR'&&[r.price,r.stop,r.take,r.livePrice].every(pos)&&Number.isSafeInteger(r.expiresAt)&&r.expiresAt<=r.candleCloseTime+180000&&(r.direction==='LONG'?r.stop<r.price&&r.price<r.take:r.take<r.price&&r.price<r.stop)){
  return {...result,state:'RADAR_CHECK',title:r.direction+' · КАНДИДАТ',direction:r.direction,deadline:r.expiresAt,entry:r.price,take:r.take,stop:r.stop,quote:r.livePrice,rr:Math.abs(r.take-r.price)/Math.abs(r.stop-r.price),source:'RADAR · отдельный обзор, не ntfy',reason:e&&e.direction!==r.direction?'Раннее наблюдение против RADAR. Вход не подтверждён.':'Уровни исходного RADAR. Единого подтверждения входа нет.'};
 }
 if(e)return {...result,state:'EARLY_WATCH',title:'НАБЛЮДЕНИЕ · '+e.direction,direction:e.direction,deadline:e.expiresAt,source:e.watchType==='PRE_BREAK'?'EARLY · до пробоя':'EARLY · после минутного пробоя',reason:'Таймер показывает остаток срока наблюдения, не время до входа.'};
 if(w?.kind==='WATCH')return {...result,state:'WATCH',title:'НАБЛЮДЕНИЕ · '+w.side,direction:w.side,source:'WATCH · 5М/15М',reason:'Совпадение технических признаков. Точка входа не установлена.'};
 return result;
}
