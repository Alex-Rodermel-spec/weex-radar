// UI only; never qualifies signals.
const F=300000,side=v=>v==='LONG'||v==='SHORT';
export function bingxWatch(r,slot,now){
 const plain=(label,color='muted')=>({label,color,active:false,watch:false});
 if(!r)return plain('НЕТ ДАННЫХ');
 if(!Number.isSafeInteger(slot)||slot!==Math.floor(now/F)*F||r.expectedClose!==slot)return plain('УСТАРЕЛ');
 if(r.decision==='WAIT_CYCLE')return plain('СБОР','neutral');
 if(!r.journalVerified||r.lastVerifiedClose!==slot)return plain('НЕТ ДАННЫХ','red');
 if(r.decision==='EXPIRED_CONFIRMATION'||r.decision==='CONFIRMED'&&now>=slot+180000)return plain('ИСТЁК');
 if(r.decision==='CONFIRMED'&&side(r.direction))return {label:r.direction,color:r.direction==='LONG'?'green':'red',active:true,watch:false};
 if(r.decision==='NO_SIGNAL'&&side(r.observationDirection))return {label:r.observationDirection+' WATCH',color:r.observationDirection==='LONG'?'green':'red',active:false,watch:true};
 return plain(r.decision==='NO_SIGNAL'?'NEUTRAL':'НЕТ ДАННЫХ','neutral');
}
export function freshTradeSample(d,symbol,now){
 const q=d?.trades;
 if(d?.exchange!=='BingX'||d.symbol!==symbol||d.notTrade!==true||!Number.isFinite(d.observedAt)||now<d.observedAt||now-d.observedAt>60000||q?.ok!==true||q.completeHistory!==false||q.valid!==q.received||!Number.isInteger(q.valid)||q.valid<1||q.valid>100||!Number.isFinite(q.oldest)||!Number.isFinite(q.newest)||q.oldest>q.newest||q.newest>d.observedAt+1000||now-q.newest>60000||!Number.isFinite(q.buyShare)||q.buyShare<0||q.buyShare>1)return null;
 return {buy:q.buyShare*100,sell:(1-q.buyShare)*100,count:q.valid,oldest:q.oldest,newest:q.newest};
}

// Direction missing is not neutral. Never promote a TradFi journal row into a signal.
export function tradfiWatch(row,slot,now){
 const no=reason=>({label:'НЕТ СВЕЖИХ ДАННЫХ',color:'muted',reason,active:false});
 if(!row||!row.verified||row.slot!==slot||slot!==Math.floor(now/F)*F)return no(row?.reason??'NO_CURRENT_JOURNAL');
 if(row.status==='MARKET_CLOSED')return {label:'РЫНОК ЗАКРЫТ',color:'muted',reason:'MARKET_CLOSED',active:false};
 if(!row.fresh||row.latestClose!==slot)return no(row.reason??'STALE_OR_UNAVAILABLE');
 if(row.direction==='LONG'||row.direction==='SHORT')return {label:row.direction+' WATCH',color:row.direction==='LONG'?'green':'red',reason:'DIRECTION_RECORDED',active:false};
 if(row.direction==='NEUTRAL')return {label:'NEUTRAL',color:'neutral',reason:'DIRECTION_RECORDED',active:false};
 return {...no('DIRECTION_NOT_RECORDED'),label:'НЕТ НАПРАВЛЕНИЯ'};
}
export function displayFrameState(frame,n,now,sourceFresh){
 const expected=Math.floor((now-1000)/(n*60000))*n*60000;
 if(!sourceFresh)return {label:'НЕТ ДАННЫХ',reason:'Расчёт отсутствует или устарел',color:'muted'};
 if(!frame||!Number.isSafeInteger(frame.end)||![1,0,-1].includes(frame.dir))return {label:'НЕТ ДАННЫХ',reason:'Недостаточно непрерывных закрытых свечей',color:'muted'};
 if(frame.end>expected)return {label:'НЕТ ДАННЫХ',reason:'Время свечи не совпало',color:'muted'};
 const label=frame.dir===1?'LONG':frame.dir===-1?'SHORT':'NEUTRAL',stale=frame.end!==expected;
 return {label:label+(stale?' · АРХИВ':''),reason:stale?'Новая закрытая свеча ещё не получена':'Последняя закрытая свеча',end:frame.end,color:stale?'muted':frame.dir===1?'green':frame.dir===-1?'red':'neutral'};
}
export function overviewTimer({nextAt,now,enabled,busy}){
 if(!enabled)return 'TIMER · автообновление выключено';
 if(busy)return 'TIMER · выполняется проверка';
 const sec=Math.max(0,Math.ceil((nextAt-now)/1000));
 return 'TIMER · следующая проверка через '+String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0');
}


// Display only: retain prior observed direction during the next cycle's brief
// collection window. Never hold a confirmed entry, never convert missing to neutral.
export function holdMarketDirection(now,slot,current,previous,{collecting=false,waitMs=90000}={}){
 const currentSlot=Math.floor(now/F)*F,stable=/^(LONG WATCH|SHORT WATCH|NEUTRAL)$/;
 if(slot===currentSlot&&stable.test(current?.label))
  return {view:current,remember:{slot,label:current.label,color:current.color}};
 if(collecting&&previous?.slot===currentSlot-F&&now-currentSlot<waitMs&&stable.test(previous.label))
  return {view:{...current,label:previous.label,color:previous.color,updating:true,from:previous.slot,watch:false,active:false},remember:previous};
 return {view:current,remember:previous};
}


// TradFi's scheduled writer starts two minutes after the slot, unlike core.
export const TRADFI_COLLECTION_MS=240000;
export function waitingForTradfi(row,slot,now,continuous){
 const current=Math.floor(now/F)*F;
 if(continuous!==true||now-current>=TRADFI_COLLECTION_MS)return false;
 return slot===current-F||slot===current&&(!row?.verified||row.reason==='NO_CURRENT_JOURNAL');
}
