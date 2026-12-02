// Read-only observation clock for the separate FORECAST topic. No entry authority.
export function forecastClockAction(d, sentAt){
 const side=d?.combinedDirection==='LONG_BIAS'?'LONG':d?.combinedDirection==='SHORT_BIAS'?'SHORT':null;
 if(!side||typeof d?.symbol!=='string'||!/^[A-Z0-9]{2,24}$/.test(d.symbol)||
  !Number.isSafeInteger(sentAt)||sentAt<=0||sentAt>8_640_000_000_000_000-900000)return null;
 const fragment=new URLSearchParams({symbol:d.symbol,side,sent:String(sentAt)});
 return {action:'view',label:'Таймер 5/10/15М',url:'https://weex-radar.vercel.app/forecast-clock.html#'+fragment,clear:false};
}
