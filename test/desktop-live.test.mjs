import test from 'node:test';
import assert from 'node:assert/strict';
import {parseLiveMessage,restLiveBar,displayRows,freshLive,preferLive} from '../desktop-live.mjs';
const t=1800000000000, now=t+10000, d=300000;
const row={t,T:t+d-1,s:'ALGOUSDT',i:'5m',o:'0.13',h:'0.135',l:'0.129',c:'0.134',v:'100',V:'60'};
const msg={e:'kline',s:'ALGOUSDT',p:'LAST_PRICE',E:now,d:[row]};
test('forming candle accepts documented WEEX message, checks market and timeframe',()=>{
 const b=parseLiveMessage(msg,'ALGOUSDT','5m',now);
 assert.equal(b.close,.134);assert.equal(b.takerSellVolume,40);assert.equal(b.forming,true);
 assert.equal(parseLiveMessage(msg,'SOLUSDT','5m',now),null);
 assert.equal(parseLiveMessage(msg,'ALGOUSDT','1m',now),null);
 assert.equal(parseLiveMessage({...msg,p:'MARK_PRICE'},'ALGOUSDT','5m',now),null);
 assert.equal(parseLiveMessage({...msg,E:now-16000},'ALGOUSDT','5m',now),null);
 assert.equal(parseLiveMessage(msg,'ALGOUSDT','5m',t+d),null);
});
test('REST snapshot validates open candle, missing taker volume stays unknown',()=>{
 const raw=[[t,.13,.135,.129,.134,100,t+d-1,0,0,'']];
 const b=restLiveBar(raw,'5m',now);assert.equal(b.source,'REST');assert.equal(b.takerBuyVolume,null);
 assert.equal(restLiveBar([...raw,...raw],'5m',now),null);
 assert.equal(restLiveBar(raw,'5m',t+d),null);
});
test('only append adjacent, fresh forming candle; confirmed rows untouched',()=>{
 const b=parseLiveMessage(msg,'ALGOUSDT','5m',now),closed=[{time:t-d,close:.13}];
 assert.equal(displayRows(closed,b,'5m',now).length,2);
 assert.equal(closed.length,1);
 assert.equal(displayRows([{time:t-2*d}],b,'5m',now).length,1);
 assert.equal(displayRows(closed,b,'5m',now+16000).length,1);
 assert.equal(freshLive(b,'5m',t+d),false);
});
test('reject out of order or regressing updates',()=>{
 const b=parseLiveMessage(msg,'ALGOUSDT','5m',now);
 assert.equal(preferLive(b,{...b,at:now-1}),b);
 assert.equal(preferLive(b,{...b,volume:90,at:now+1}),b);
 assert.equal(preferLive(b,{...b,volume:110,at:now+1}).volume,110);
});
