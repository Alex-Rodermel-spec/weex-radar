import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
import {forecastClockAction} from '../lib/forecast-clock.mjs';
test('ordinary forecast observation link is separate, scoped and read-only',()=>{
 for(const side of ['LONG','SHORT']){
 const sent=Date.UTC(2026,11,2,17,37);
 const a=forecastClockAction({symbol:'TRXUSDT',combinedDirection:side+'_BIAS'},sent);
 assert.equal(a.action,'view');assert.equal(a.clear,false);
 const u=new URL(a.url);assert.equal(u.origin,'https://weex-radar.vercel.app');assert.equal(u.pathname,'/forecast-clock.html');
 const p=new URLSearchParams(u.hash.slice(1));assert.deepEqual([...p.keys()],['symbol','side','sent']);assert.equal(p.get('side'),side);assert.equal(Number(p.get('sent')),sent);
 }
 assert.equal(forecastClockAction({symbol:'<script>',combinedDirection:'LONG_BIAS'},123),null);
 assert.equal(forecastClockAction({symbol:'TRXUSDT',combinedDirection:'MIXED'},123),null);
 assert.equal(forecastClockAction({symbol:'TRXUSDT',combinedDirection:'LONG_BIAS'},NaN),null);
});
test('timer page is offline, non-authoritative and browser script parses',()=>{
 const html=readFileSync(new URL('../forecast-clock.html',import.meta.url),'utf8');
 new Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
 assert.match(html,/\[5,10,15\]/);
 assert.match(html,/вход не подтверждён/);
 assert.doesNotMatch(html,/fetch\(|innerHTML|localStorage|trade-confirm|ntfy\.sh/);
});
test('existing research click remains intact and action is attached separately',()=>{
 const src=readFileSync(new URL('../lib/forecast-ntfy.mjs',import.meta.url),'utf8');
 assert.match(src,/notice\.click=attachV110DepthClick/);
 assert.match(src,/await publish\(topic,\{\.\.\.notice,sequenceId:id,\.\.\.\(clockAction\?\{actions:\[clockAction\]\}:\{\}\)\}\)/);
});
