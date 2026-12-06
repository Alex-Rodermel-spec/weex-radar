// Price and executed pressure from the SAME candle; never a trade signal.
import {LIVE_INTERVALS,freshLive} from './desktop-live.mjs';
const pos=x=>Number.isFinite(x)&&x>0;
const valid=b=>b&&pos(b.open)&&pos(b.close)&&Number.isFinite(b.volume)&&b.volume>0&&Number.isFinite(b.takerBuyVolume)&&b.takerBuyVolume>=0&&b.takerBuyVolume<=b.volume;
export function candlePressure(b,interval,now,live=false){
 const d=LIVE_INTERVALS[interval];
 if(!d||!valid(b)||!Number.isSafeInteger(b.time)||b.time%d||b.time<=0)return null;
 if(live?!freshLive(b,interval,now):b.forming===true||b.time+d>now||now-b.time-d>d+60000)return null;
 const buy=100*b.takerBuyVolume/b.volume,move=10000*(b.close/b.open-1),sign=buy>=55?1:buy<=45?-1:0;
 const state=!sign?'BALANCED':sign*move>=10?'ALIGNED':sign*move<=-10?'OPPOSED':'WEAK';
 return {start:b.time,end:live?b.at:b.time+d,buy,sell:100-buy,move,state,sign,live,notTrade:true};
}
// Compare successive snapshots within same candle and feed, using DELTA volume.
// Avoid interpreting cumulative share changes as new executed buying/selling.
export function pressureDelta(previous,next,interval,now){
 if(!freshLive(previous,interval,now)||!freshLive(next,interval,now)||!valid(previous)||!valid(next)||previous.time!==next.time||previous.source!==next.source||next.at<=previous.at||next.at-previous.at<1000||next.at-previous.at>15000)return null;
 const volume=next.volume-previous.volume,buy=next.takerBuyVolume-previous.takerBuyVolume;
 if(volume<=0||buy<0||buy>volume)return null;
 return {start:previous.at,end:next.at,buy:100*buy/volume,sell:100*(volume-buy)/volume,move:10000*(next.close/previous.close-1),volume,volumePerSecond:volume/((next.at-previous.at)/1000),notTrade:true};
}
export function synchronizedPressure(rows,live,interval,now,enabled=true){
 const closed=candlePressure(rows?.at(-1),interval,now),current=enabled?candlePressure(live,interval,now,true):null;
 return {closed,current:current&&closed&&current.start===closed.end?current:null,notTrade:true};
}
