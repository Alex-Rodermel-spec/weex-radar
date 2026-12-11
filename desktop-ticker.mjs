// Public rolling 24-hour WEEX price change. Independent of chart timeframe.
const finite=Number.isFinite;
const num=x=>typeof x==='number'||typeof x==='string'&&x.trim()!==''?Number(x):NaN;
export const TICKER_MAX_AGE=180000;
export function normalizeTicker24h(raw,symbol,now){
 const data=raw?.data??raw,rows=Array.isArray(data)?data:[data];
 const matches=rows.filter(x=>x?.symbol===symbol);
 if(matches.length!==1||!finite(now))return null;
 const x=matches[0],open=num(x.openPrice),last=num(x.lastPrice),at=num(x.closeTime);
 if(!finite(open)||open<=0||!finite(last)||last<=0||!Number.isSafeInteger(at)||at<=0||at>now+10000||now-at>TICKER_MAX_AGE)return null;
 // The exchange provides the rolling 24h reference and latest trade.
 // Derive percent from these prices, avoiding ambiguous ratio/percent units.
 const changePct=100*(last/open-1);
 if(!finite(changePct))return null;
 return {symbol,openPrice:open,lastPrice:last,changePct,at,source:'WEEX_24H_TICKER'};
}
// WS event time is the observation timestamp; window-end C is not necessarily
// last-trade time. Compute the percentage from the documented o/c prices.
export function parseTickerMessage(m,symbol,now){
 if(m?.e!=='ticker'||m.s!==symbol||!Array.isArray(m.d)||m.d.length!==1)return null;
 const x=m.d[0];
 return normalizeTicker24h({symbol,openPrice:x?.o,lastPrice:x?.c,closeTime:m.E},symbol,now);
}
export function candleTicker24h(raw,symbol,now){
 const M=300000,D=86400000,rows=raw?.data??raw;
 if(!Array.isArray(rows)||rows.length>500||!Number.isSafeInteger(now))return null;
 const end=Math.floor((now-1000)/M)*M,start=end-D-M,by=new Map();
 for(const r of rows){
  if(!Array.isArray(r)||r.length<7)continue;
  const [t,o,h,l,c,v,z]=r.slice(0,7).map(num);
  if(!Number.isSafeInteger(t)||t<start||t>=end||t%M)continue;
  if(by.has(t)||![o,h,l,c].every(x=>finite(x)&&x>0)||h<Math.max(o,c,l)||l>Math.min(o,c,h)||!finite(v)||v<0||![t+M,t+M-1].includes(z))return null;
  by.set(t,c);
 }
 for(let t=start;t<end;t+=M)if(!by.has(t))return null;
 const open=by.get(start),last=by.get(end-M),changePct=100*(last/open-1);
 if(!finite(changePct))return null;
 return {symbol,openPrice:open,lastPrice:last,changePct,at:end,source:'WEEX_24H_CLOSED_5M'};
}
export function tickerDisplay(ticker,symbol,now){
 if(ticker?.symbol!==symbol||!['WEEX_24H_TICKER','WEEX_24H_CLOSED_5M'].includes(ticker.source)||!finite(ticker.changePct)||!Number.isSafeInteger(ticker.at)||!finite(now)||ticker.at>now+10000||now-ticker.at>(ticker.source==='WEEX_24H_CLOSED_5M'?360000:TICKER_MAX_AGE))return {text:'24ч —',tone:'muted',at:null};
 const value=ticker.changePct,rounded=Math.round(value*100)/100;
 return {text:(ticker.source==='WEEX_24H_CLOSED_5M'?'24ч (5М) ':'24ч ')+(rounded>0?'+':'')+new Intl.NumberFormat('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2}).format(rounded===0?0:rounded)+'%',tone:rounded>0?'green':rounded<0?'red':'muted',at:ticker.at};
}
