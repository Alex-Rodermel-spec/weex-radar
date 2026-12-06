// Display-only live WEEX candles. Never feed into closed-bar signals or EMA.
export const LIVE_INTERVALS=Object.freeze({'1m':60000,'3m':180000,'5m':300000,'15m':900000,'30m':1800000,'1h':3600000,'4h':14400000});
export const LIVE_WS='wss://ws-contract.weex.com/v3/ws/public';
const num=v=>typeof v==='number'||typeof v==='string'&&v.trim()!==''?Number(v):NaN;
const pos=x=>Number.isFinite(x)&&x>0;
export function liveBar(raw,interval,now,at,source){
 const d=LIVE_INTERVALS[interval];
 if(!d||!Number.isSafeInteger(now)||!Number.isSafeInteger(at)||at>now+2000||now-at>15000)return null;
 const t=num(raw?.t),end=num(raw?.T),o=num(raw?.o),h=num(raw?.h),l=num(raw?.l),c=num(raw?.c),v=num(raw?.v),b=num(raw?.V);
 if(!Number.isSafeInteger(t)||t<=0||t%d||t>now||now>=t+d||at<t||at>=t+d||![t+d,t+d-1].includes(end)||![o,h,l,c].every(pos)||h<Math.max(o,l,c)||l>Math.min(o,c)||!Number.isFinite(v)||v<0)return null;
 const buy=Number.isFinite(b)&&b>=0&&b<=v?b:null;
 return {time:t,open:o,high:h,low:l,close:c,volume:v,takerBuyVolume:buy,takerSellVolume:buy===null?null:v-buy,at,source,forming:true};
}
export function parseLiveMessage(message,symbol,interval,now){
 if(message?.e!=='kline'||message.s!==symbol||message.p!=='LAST_PRICE'||!Array.isArray(message.d)||message.d.length>20)return null;
 const candidates=message.d.filter(x=>x?.s===symbol&&x.i===interval).map(x=>liveBar(x,interval,now,num(message.E),'WS')).filter(Boolean);
 return candidates.length===1?candidates[0]:null;
}
export function restLiveBar(raw,interval,now){
 if(!Array.isArray(raw)||raw.length>550)return null;
 const a=raw.filter(Array.isArray).map(r=>liveBar({t:r[0],o:r[1],h:r[2],l:r[3],c:r[4],v:r[5],T:r[6],V:r[9]},interval,now,now,'REST')).filter(Boolean);
 return a.length===1?a[0]:null;
}
export function freshLive(b,interval,now){
 const d=LIVE_INTERVALS[interval];
 return !!(d&&b?.forming===true&&Number.isSafeInteger(b.time)&&b.time%d===0&&Number.isSafeInteger(b.at)&&b.time<=b.at&&b.at<=now+2000&&b.at<b.time+d&&now>=b.time&&now<b.time+d&&now-b.at<=15000);
}
export function displayRows(closed,live,interval,now){
 if(!Array.isArray(closed)||!closed.length)return [];
 const end=closed.at(-1).time+LIVE_INTERVALS[interval];
 return freshLive(live,interval,now)&&live.time===end?[...closed,live]:closed.slice();
}
export function preferLive(previous,next){
 if(!next)return previous;
 if(!previous||next.time>previous.time)return next;
 if(next.time<previous.time||next.at<previous.at)return previous;
 if(next.volume<previous.volume||next.high<previous.high||next.low>previous.low||next.open!==previous.open)return previous;
 return next;
}
