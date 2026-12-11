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
export function tickerDisplay(ticker,symbol,now){
 if(ticker?.symbol!==symbol||ticker.source!=='WEEX_24H_TICKER'||!finite(ticker.changePct)||!Number.isSafeInteger(ticker.at)||!finite(now)||ticker.at>now+10000||now-ticker.at>TICKER_MAX_AGE)return {text:'24ч —',tone:'muted',at:null};
 const value=ticker.changePct,rounded=Math.round(value*100)/100;
 return {text:'24ч '+(rounded>0?'+':'')+new Intl.NumberFormat('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2}).format(rounded===0?0:rounded)+'%',tone:rounded>0?'green':rounded<0?'red':'muted',at:ticker.at};
}
