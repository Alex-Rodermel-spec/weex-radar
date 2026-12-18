import test from 'node:test';
import assert from 'node:assert/strict';
import {desktopTradfi} from '../api/bingx-market-preview.mjs';
import {DESKTOP_TRADFI} from '../bingx-desktop-markets.mjs';
const now=1796782644976,slot=Math.floor(now/300000)*300000;
const deps=(key,{closed=false,stale=false,wrong=false,missing=false}={})=>({clock:()=>now,fetchPublic:async()=>[{symbol:DESKTOP_TRADFI[key],marketStatus:closed?'close':'open',sessions:[{startTime:now-10000,endTime:now+60000,type:closed?'NO_TRADING':'REGULAR'}]}],chartRead:async(s,c,tf)=>({symbol:wrong?'XAUTUSDT':s,exchange:'BingX',available:true,interval:tf,candleCloseTime:slot-(stale?300000:0),chart:Array.from({length:10},(_,i)=>({time:slot-(10-i)*300000-(stale?300000:0),close:50}))}),journalRead:async()=>missing?{verified:false,reason:'NO_CURRENT_JOURNAL'}:{verified:true,row:{key,symbol:DESKTOP_TRADFI[key],status:'OBSERVATION',id:'TF-test',latestClose:slot,last:{c:50}}}});
test('TradFi exact eight; closed, stale, wrong symbol and missing journal fail closed',async()=>{
 for(const key of Object.keys(DESKTOP_TRADFI)){const d=await desktopTradfi(key,'5m',deps(key));assert.equal(d.contract,DESKTOP_TRADFI[key]);assert.equal(d.chart.available,true);assert.equal(d.panel.available,true);assert.equal(d.journal.matched,true);assert.equal(d.signalPermission,false)}
 for(const opts of [{closed:true},{stale:true},{wrong:true}]){const d=await desktopTradfi('XAU','5m',deps('XAU',opts));assert.equal(d.chart.available,false);assert.equal(d.panel.available,false);assert.equal(d.journal.matched,false)}
 const d=await desktopTradfi('XAU','5m',deps('XAU',{missing:true}));assert.equal(d.journal.verified,false);assert.equal(d.panel.available,true);
 for(const key of ['KO','AUD','XAUTUSDT','__proto__'])await assert.rejects(desktopTradfi(key,'5m',deps(key)),/UNSUPPORTED/);
});
