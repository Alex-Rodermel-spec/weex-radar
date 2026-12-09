import test from 'node:test';
import assert from 'node:assert/strict';
import {bingxWatch,freshTradeSample} from '../bingx-desktop-watch.mjs';
import {bingxDisplayFrames} from '../api/bingx-market-preview.mjs';
const M=60000,F=5*M,t=1796822400000;
test('WATCH only from current verified observation; never active, stale and error distinct',()=>{
 const r={decision:'NO_SIGNAL',observationDirection:'LONG',expectedClose:t,lastVerifiedClose:t,journalVerified:true};
 assert.deepEqual(bingxWatch(r,t,t+1000),{label:'LONG WATCH',color:'green',active:false,watch:true});
 assert.equal(bingxWatch({...r,observationDirection:'SHORT'},t,t+1000).label,'SHORT WATCH');
 assert.equal(bingxWatch({...r,observationDirection:null},t,t+1000).label,'NEUTRAL');
 assert.equal(bingxWatch({...r,journalVerified:false},t,t+1000).label,'НЕТ ДАННЫХ');
 assert.equal(bingxWatch(r,t,t+F).label,'УСТАРЕЛ');
 assert.equal(bingxWatch({...r,decision:'CONFIRMED',direction:'LONG'},t,t+180000).label,'ИСТЁК');
 assert.equal(bingxWatch({...r,decision:'CONFIRMED',direction:'LONG'},t,t+1000).active,true);
});
test('seven price-only closed frames from existing 1m/5m/15m, gaps rejected',()=>{
 const at=Math.floor(t/(240*M))*240*M+32*M;
 const data=Object.fromEntries([1,5,15].map(n=>[n+'m',{bars:Array.from({length:125},(_,i)=>{const end=Math.floor(at/(n*M))*n*M,time=end-(125-i)*n*M;return {t:time,o:100+i,h:101+i,l:99+i,c:100.5+i,v:10,b:null}})}]));
 const out=bingxDisplayFrames(data,at);
 for(const n of [1,3,5,15,30,60,240]){assert.equal(out[n].end,Math.floor(at/(n*M))*n*M);assert.equal(out[n].dir,1);assert.equal(out[n].buyShare,null)}
 data['1m'].bars.pop();assert.equal(bingxDisplayFrames(data,at)[1],null);
});
test('trade sample cannot leak across symbols or become whole-candle flow',()=>{
 const d={exchange:'BingX',symbol:'BTCUSDT',notTrade:true,observedAt:t,trades:{ok:true,received:100,valid:100,buyShare:.6,oldest:t-3000,newest:t-1000,completeHistory:false}};
 assert.equal(freshTradeSample(d,'BTCUSDT',t+1000).buy,60);
 assert.equal(freshTradeSample(d,'ETHUSDT',t+1000),null);
 assert.equal(freshTradeSample(d,'BTCUSDT',t+61000),null);
 assert.equal(freshTradeSample({...d,trades:{...d.trades,valid:99}},'BTCUSDT',t),null);
});
