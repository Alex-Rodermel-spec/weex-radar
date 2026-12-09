// Read-only live snapshot from BingX public REST, never a closed-analysis input.
import {liveBar,LIVE_INTERVALS} from './desktop-live.mjs';
export {supportsLive as liveRestSupports} from './bingx-live-symbols.mjs';
import {supportsLive as liveRestSupports,liveContract} from './bingx-live-symbols.mjs';
const num=x=>typeof x==='number'||typeof x==='string'&&x.trim()?Number(x):NaN;
export function buildLiveRest({symbol,interval,raw,quote,observedAt}){
 const dt=LIVE_INTERVALS[interval];if(!liveRestSupports(symbol)||!dt||!Number.isSafeInteger(observedAt)||!Array.isArray(raw))throw Error('BAD_LIVE_REQUEST');
 const native=interval==='3m'?'1m':interval==='30m'?'15m':interval,step=LIVE_INTERVALS[native],t=Math.floor(observedAt/dt)*dt,latest=Math.floor(observedAt/step)*step;
 const rows=raw.map(x=>{const a=Array.isArray(x);return {t:num(a?x[0]:x.time??x.openTime),o:num(a?x[1]:x.open),h:num(a?x[2]:x.high),l:num(a?x[3]:x.low),c:num(a?x[4]:x.close),v:num(a?x[5]:x.volume)}}).filter(x=>x.t>=t&&x.t<=latest).sort((a,b)=>a.t-b.t);
 if(!rows.length||rows.length!==(latest-t)/step+1||rows.some((x,i)=>x.t!==t+i*step||![x.o,x.h,x.l,x.c].every(v=>Number.isFinite(v)&&v>0)||x.h<Math.max(x.o,x.l,x.c)||x.l>Math.min(x.o,x.c)||!Number.isFinite(x.v)||x.v<0))throw Error('OPEN_CANDLE_UNAVAILABLE');
 const bar=liveBar({t,T:t+dt-1,o:rows[0].o,h:Math.max(...rows.map(x=>x.h)),l:Math.min(...rows.map(x=>x.l)),c:rows.at(-1).c,v:rows.reduce((s,x)=>s+x.v,0)},interval,observedAt,observedAt,'BINGX_REST');
 const contract=liveContract(symbol),quotes=Array.isArray(quote)?quote:[quote],q=quotes.filter(x=>x?.symbol===contract);
 const at=num(q[0]?.time),price=num(q[0]?.price);
 if(!bar||q.length!==1||!Number.isSafeInteger(at)||at>observedAt+2000||observedAt-at>15000||!Number.isFinite(price)||price<=0)throw Error('LIVE_PRICE_UNAVAILABLE');
 return {exchange:'BingX',symbol,contract,interval,observedAt,source:'BINGX_REST',available:true,notTrade:true,signalPermission:false,marketPush:false,ordersSent:0,bar,price:{kind:'price',price,at}};
}
