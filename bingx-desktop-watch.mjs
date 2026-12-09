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
