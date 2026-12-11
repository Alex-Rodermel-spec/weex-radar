import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {tradfiOverviewRead} from '../lib/bingx-additional-research.mjs';
import {tradfiWatch,displayFrameState,overviewTimer} from '../bingx-desktop-watch.mjs';
import {DESKTOP_TRADFI} from '../bingx-desktop-markets.mjs';
const slot=1796834400000,shards={XAU:0,XAG:0,GOOGL:2,MRNA:2,NVDA:3,AMD:3,MSFT:3,CSCO:4};
test('eight rows from four immutable manifests; null direction is not neutral',async()=>{
 const reads=[],reader=async path=>{reads.push(path);const shard=Number(path.split('/').at(-1).split('.')[0]);const rows=Object.entries(DESKTOP_TRADFI).filter(([k])=>shards[k]===shard).map(([key,symbol])=>({key,symbol,id:'TF-'+createHash('sha256').update(symbol+'|'+slot).digest('hex').slice(0,20),status:key==='CSCO'?'MARKET_CLOSED':'OBSERVATION',direction:key==='XAU'?'LONG':key==='XAG'?'SHORT':key==='AMD'?'NEUTRAL':null,latestClose:slot,marketStatus:'open',session:'REGULAR',fresh:true,eligibleForReadOnlyPreview:true,signalPermission:false,marketPush:false}));return {stream:new Response(JSON.stringify({scope:'TRADFI_OBSERVATION_ONLY',source:'SERVER_CRON_TRADFI',slot,shard,marketPush:false,ordersSent:0,rows})).body}};
 const d=await tradfiOverviewRead(slot,{reader});assert.equal(reads.length,4);assert.equal(d.verified,8);
 const v=key=>tradfiWatch(d.rows.find(r=>r.key===key),slot,slot+10000);
 assert.equal(v('XAU').label,'LONG WATCH');assert.equal(v('XAG').label,'SHORT WATCH');assert.equal(v('AMD').label,'NEUTRAL');assert.equal(v('CSCO').label,'РЫНОК ЗАКРЫТ');assert.equal(v('NVDA').reason,'DIRECTION_NOT_RECORDED');assert.equal(v('NVDA').active,false);
 assert.equal(tradfiWatch(d.rows[0],slot,slot+300000).label,'НЕТ СВЕЖИХ ДАННЫХ');
});
test('minute frame labels explicit gaps and stale data; countdown is actual next check',()=>{
 const now=slot+65000;
 assert.equal(displayFrameState({end:slot+60000,dir:1},1,now,true).label,'LONG');
 assert.equal(displayFrameState({end:slot,dir:-1},1,now,true).label,'SHORT · АРХИВ');
 assert.equal(displayFrameState(null,3,now,true).label,'НЕТ ДАННЫХ');
 assert.match(overviewTimer({nextAt:now+60000,now,enabled:true,busy:false}),/01:00/);
 assert.match(overviewTimer({nextAt:now+60000,now:now+1000,enabled:true,busy:false}),/00:59/);
});
