// #301: display-only confirmed-entry card. No orders, sends, scheduling or filter changes.
const pos=x=>Number.isFinite(x)&&x>0;
const num=x=>Number.isFinite(x)?x:null;
const same=(a,b)=>pos(a)&&pos(b)&&Math.abs(a-b)<=Math.max(1e-12,b*1e-9);
const side=d=>d==='LONG'?1:d==='SHORT'?-1:0;
const round=x=>Number.isFinite(x)?Number(x.toFixed(5)):null;
const textNum=x=>Number.isFinite(x)?String(x):'не сохранено';
const time=t=>Number.isSafeInteger(t)?new Date(t).toISOString():'не сохранено';
const assumedFee=5,assumedSlip=3;
// The old RADAR stop is its existing ATR risk boundary. This card invalidates
// at that boundary, not the unrelated SMART ENTRY observation's stop.
export function captureEntryPlan(d,snapshot){
 if(d?.status!=='CONFIRMED'||d.gate!=='PHONE_LONG_SHORT'||!side(d.direction)||snapshot?.direction!==d.direction||snapshot?.candleCloseTime!==d.candleCloseTime||!Number.isSafeInteger(snapshot.quoteAt)||snapshot.quoteAt>d.observedAt||d.observedAt-snapshot.quoteAt>=10000)return null;
 const {entry,stop,target,bid,ask}=snapshot,k=side(d.direction);
 if(![entry,stop,target,bid,ask].every(pos)||ask<bid||!same(entry,(bid+ask)/2)||(k===1?!(stop<bid&&target>ask):!(target<bid&&stop>ask)))return null;
 return {source:'ORIGINAL_RADAR_CONFIRMATION_V1',decisionId:d.id,direction:d.direction,entry,entryLow:bid,entryHigh:ask,stop,invalidation:stop,target,bid,ask,quoteAt:snapshot.quoteAt,entryBasis:'MID_REFERENCE; ORIGINAL_BID_ASK_BAND',invalidationBasis:'ORIGINAL_RADAR_ATR_STOP; CARD_CANCEL_BOUNDARY',feeBpsEntry:assumedFee,feeBpsExit:assumedFee,slippageBpsEntry:assumedSlip,slippageBpsExit:assumedSlip,costBasis:'ESTIMATED_TAKER_BOTH_SIDES; ACCOUNT_TARIFF_UNKNOWN; FUTURE_SPREAD_EQUALS_ENTRY'};
}
function fundingFor({direction,entry,entryAt,exitAt,funding}){
 if(!Number.isSafeInteger(entryAt)||!Number.isSafeInteger(exitAt)||exitAt<=entryAt)return {status:'EXIT_TIME_UNKNOWN',debitPct:null};
 if(funding?.complete!==true||!Number.isSafeInteger(funding.from)||!Number.isSafeInteger(funding.through)||funding.from>entryAt||funding.through<exitAt||!Array.isArray(funding.events))return {status:'SCHEDULE_OR_RATE_UNKNOWN',debitPct:null};
 const relevant=funding.events.filter(x=>x.at>entryAt&&x.at<=exitAt);
 if(new Set(relevant.map(x=>x.at)).size!==relevant.length||!relevant.every(x=>Number.isSafeInteger(x.at)&&Number.isFinite(x.rate)&&pos(x.mark)))return {status:'SCHEDULE_OR_RATE_UNKNOWN',debitPct:null};
 return {status:relevant.length?'ESTIMATED_SETTLEMENTS':'NO_SETTLEMENT',debitPct:round(100*side(direction)*relevant.reduce((n,x)=>n+x.rate*x.mark/entry,0))};
}
export function estimateEntryCosts({direction,entry,stop,target=null,bid,ask,feeBpsEntry=assumedFee,feeBpsExit=assumedFee,slippageBpsEntry=assumedSlip,slippageBpsExit=assumedSlip,entryAt=null,stopExitAt=null,targetExitAt=null,funding=null}={}){
 const k=side(direction),rates=[feeBpsEntry,feeBpsExit,slippageBpsEntry,slippageBpsExit];
 const inputs={feeBpsEntry,feeBpsExit,slippageBpsEntry,slippageBpsExit,spreadBps:pos(entry)&&pos(bid)&&pos(ask)&&ask>=bid?round((ask-bid)/entry*10000):null,estimate:true,feeBasis:'Оценка taker; тариф аккаунта неизвестен',slippageBasis:'Допущение; не гарантия',spreadBasis:'Исходный спред; на выходе тот же в долях цены',fundingBasis:'Только начисления между входом и выходом; при неизвестном времени результат без funding'};
 const invalid=reason=>({...inputs,reason,stopLossPct:null,targetNetPct:null,stopFunding:null,targetFunding:null});
 if(!k||![entry,stop].every(pos)||k*(entry-stop)<=0)return invalid('NO_VALID_ENTRY_OR_STOP');
 if(![bid,ask].every(pos)||ask<bid||!same(entry,(bid+ask)/2)||!rates.every(x=>Number.isFinite(x)&&x>=0&&x<=100))return invalid('NO_ORIGINAL_SPREAD_OR_COST_INPUT');
 const spread=(ask-bid)/(2*entry),ef=(k===1?ask:bid)*(1+k*slippageBpsEntry/10000);
 function leg(price,exitAt){
  const xf=price*(1-k*spread)*(1-k*slippageBpsExit/10000);
  const grossPct=100*k*(price-entry)/entry,executionPct=100*(k*(xf-ef))/entry;
  const entryFeePct=100*ef/entry*feeBpsEntry/10000,exitFeePct=100*xf/entry*feeBpsExit/10000;
  const f=fundingFor({direction,entry,entryAt,exitAt,funding});
  return {grossPct:round(grossPct),spreadSlippagePct:round(grossPct-executionPct),entryFeePct:round(entryFeePct),exitFeePct:round(exitFeePct),netPct:round(executionPct-entryFeePct-exitFeePct-(f.debitPct??0)),funding:f,entryFill:ef,exitFill:xf};
 }
 const sl=leg(stop,stopExitAt),tp=pos(target)&&k*(target-entry)>0?leg(target,targetExitAt):null;
 return {...inputs,reason:null,stopLossPct:round(-sl.netPct),targetNetPct:tp?.netPct??null,stopFunding:sl.funding,targetFunding:tp?.funding??null,stopBreakdown:sl,targetBreakdown:tp};
}
export function entryCardState(c,{now=Date.now(),quote=null,verified=false,archived=false}={}){
 if(!c||!c.confirmed)return 'NOT_ENTRY';
 if(archived||!Number.isSafeInteger(c.expiresAt)||now>=c.expiresAt)return 'EXPIRED';
 if(c.missing.length)return 'LEVELS_UNAVAILABLE';
 if(quote?.symbol!==c.symbol||!pos(quote.price)||!Number.isSafeInteger(quote.at)||quote.at>now||now-quote.at>=10000)return 'WAIT_FRESH_QUOTE';
 if(side(c.direction)*(quote.price-c.invalidation)<=0)return 'INVALIDATED';
 if(quote.price<c.entryLow||quote.price>c.entryHigh)return 'OUTSIDE_ZONE';
 return verified?'CONFIRMED_REVIEW':'WAIT_FRESH_QUOTE';
}
export function entryCardFromDecision(d,{now=Date.now(),archived=false}={}){
 if(d?.status!=='CONFIRMED'||d.gate!=='PHONE_LONG_SHORT'||d.exchange!=='BingX'||!side(d.direction)||!/^\w{1,40}$/.test(d.symbol??'')||!/^[a-f0-9]{24}$/.test(d.id??''))return null;
 const p=d.entryPlan,known=p?.source==='ORIGINAL_RADAR_CONFIRMATION_V1'&&p.decisionId===d.id&&p.direction===d.direction,k=side(d.direction);
 const e=known&&pos(p.entry)?p.entry:null,lo=known&&pos(p.entryLow)?p.entryLow:null,hi=known&&pos(p.entryHigh)?p.entryHigh:null;
 const zone=e!==null&&lo!==null&&hi!==null&&lo<=e&&e<=hi;
 const sl=known&&pos(p.stop)&&same(p.stop,p.invalidation)&&zone&&(k===1?p.stop<lo:p.stop>hi)?p.stop:null;
 const tp=known&&zone&&pos(p.target)&&(k===1?p.target>hi:p.target<lo)?p.target:null;
 const missing=[];if(!e||!zone)missing.push('ENTRY/зона не сохранены или невалидны');if(!sl)missing.push('Исходный SL/уровень отмены не сохранён или невалиден');
 const costs=estimateEntryCosts({direction:d.direction,entry:e,stop:sl,target:tp,bid:known?p.bid:null,ask:known?p.ask:null,feeBpsEntry:known?p.feeBpsEntry??assumedFee:assumedFee,feeBpsExit:known?p.feeBpsExit??assumedFee:assumedFee,slippageBpsEntry:known?p.slippageBpsEntry??assumedSlip:assumedSlip,slippageBpsExit:known?p.slippageBpsExit??assumedSlip:assumedSlip});
 const c={confirmed:true,exchange:'BingX',symbol:d.symbol,direction:d.direction,id:d.id,candleCloseTime:num(d.candleCloseTime),observedAt:num(d.observedAt),expiresAt:num(d.expiresAt),referenceClose:num(d.price),entry:e,entryLow:zone?lo:null,entryHigh:zone?hi:null,stop:sl,invalidation:sl,target:tp,entryBasis:known?p.entryBasis:null,invalidationBasis:known?p.invalidationBasis:null,missing,targetReason:tp?null:'Исходная цель не сохранена или невалидна',costs,ordersSent:0,marketPush:false};
 return {...c,state:entryCardState(c,{now,archived})};
}
// Only a matching proven lineage may enrich the card; retain original decision ID.
export function linkScenarioCard(c,terminal,outcome){
 if(!c||terminal?.source!=='ACTUAL_RADAR_JOURNAL'||terminal.symbol!==c.symbol||terminal.target!==c.candleCloseTime||terminal.radar?.id!==c.id||terminal.radar?.status!=='CONFIRMED'||terminal.radar?.direction!==c.direction||outcome?.status!=='CONFIRMED'||outcome.radarDecisionId!==c.id||outcome.verifiedBeforeRadar!==true||!/^SC-[a-f0-9]{24}$/.test(outcome.id??'')||!terminal.outcomes?.some(x=>x.id===outcome.id&&x.radarDecisionId===c.id&&x.status==='CONFIRMED'&&x.verifiedBeforeRadar===true))return c;
 return {...c,scenarioId:outcome.id};
}
export function entryPreview(c,state=c?.state){
 if(!c)return 'НЕТ ПОДТВЕРЖДЁННОГО ВХОДА';
 const k=c.costs;
 return ['ПРЕДПРОСМОТР ntfy — НЕ ОТПРАВЛЕНО',c.symbol+' '+c.direction+' · '+state,'ID: '+c.id,...(c.scenarioId?['SCENARIO ID: '+c.scenarioId]:[]),'Свеча: '+time(c.candleCloseTime),'Действует до: '+time(c.expiresAt),'Закрытие (не вход): '+textNum(c.referenceClose),'ENTRY: '+textNum(c.entry),'Зона: '+textNum(c.entryLow)+' — '+textNum(c.entryHigh),'SL / отмена: '+textNum(c.stop),'TP: '+textNum(c.target),'Комиссия: '+k.feeBpsEntry/100+'% + '+k.feeBpsExit/100+'% (оценка)','Проскальзывание: '+k.slippageBpsEntry/100+'% + '+k.slippageBpsExit/100+'% (оценка)','Спред: '+(k.spreadBps===null?'не сохранён':k.spreadBps/100+'%'),'Расчётный убыток SL: '+(k.stopLossPct===null?'нет расчёта':k.stopLossPct+'%'),'TP после затрат: '+(k.targetNetPct===null?'нет расчёта':k.targetNetPct+'%'),...c.missing,...(c.targetReason?[c.targetReason]:[]),'Funding только при начислении; время выхода неизвестно. Проценты от номинала, не от маржи. Цена стопа не гарантирует исполнение.'].join('\n');
}
