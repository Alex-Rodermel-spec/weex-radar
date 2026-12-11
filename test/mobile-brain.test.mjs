import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mobileView,euro} from '../mobile-brain-view.mjs';
const now=1797019680000;
const accounts=[2,5,10,20,50].map(leverage=>({leverage,balance:49,positions:[],recent:[]}));
const data={state:'FRESH',completedAt:now,autoTrader:{cycles:110,accounts:accounts.map(a=>({...a,balance:48,history:[{exitAt:now-120000,symbol:'BTCUSDT'},{exitAt:now,symbol:'ETHUSDT'}]}))},allSignals:{notTrade:true,initialEur:250,since:now-60000,balance:245,accounts}};
test('mobile balance belongs only to ALL SIGNALS; carried history excludes later control',()=>{
 const v=mobileView(data,now);assert.equal(v.portfolio.balance,245);assert.equal(v.controlBalance,240);assert.equal(v.history.length,5);assert.ok(v.history.every(x=>x.symbol==='BTCUSDT'));assert.equal(v.fresh,true);
});
test('unknown or stale data is not presented as live or as zero',()=>{
 assert.equal(mobileView(data,now+180001).fresh,false);assert.equal(mobileView({...data,allSignals:null},now).portfolio,null);assert.equal(mobileView(null,now).available,false);assert.equal(euro(null),'—');
});
test('mobile manifest opens complete terminal, desktop remains opt-in and same renderer',()=>{
 const manifest=JSON.parse(readFileSync(new URL('../mobile-brain.webmanifest',import.meta.url),'utf8'));
 assert.equal(manifest.display,'standalone');assert.equal(manifest.start_url,'/desktop.html?mobile=1');
 const html=readFileSync(new URL('../desktop.html',import.meta.url),'utf8');assert.ok(html.includes('get("mobile")==="1"'));assert.ok(html.includes('desktop-evolution-init.mjs'));assert.ok(html.includes('id="chart"'));assert.ok(html.includes('id="evolutionPanel"'));
 const init=readFileSync(new URL('../desktop-evolution-init.mjs',import.meta.url),'utf8');assert.ok(init.includes('intervalMs:60000'));assert.ok(init.includes("else attachEvolutionPanel"));
 const js=readFileSync(new URL('../mobile-brain.mjs',import.meta.url),'utf8');assert.ok(!js.includes('fetch('));assert.ok(js.includes("register('/sw.js'"));
});
