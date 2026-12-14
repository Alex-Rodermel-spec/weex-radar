import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {mobileView,euro,openPositionsView,elapsedText} from '../mobile-brain-view.mjs';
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
 const html=readFileSync(new URL('../desktop.html',import.meta.url),'utf8');assert.ok(html.includes('get("mobile")'));assert.ok(html.includes('desktop-evolution-init.mjs'));assert.ok(html.includes('id="chart"'));assert.ok(html.includes('id="evolutionPanel"'));
 const init=readFileSync(new URL('../desktop-evolution-init.mjs',import.meta.url),'utf8');assert.ok(init.includes('intervalMs:60000'));assert.ok(init.includes("else attachEvolutionPanel"));
 const js=readFileSync(new URL('../mobile-brain.mjs',import.meta.url),'utf8');assert.ok(!js.includes('fetch('));assert.ok(js.includes("register('/sw.js'"));
});

test('mobile home retains all portfolio values behind a persistent disclosure and avoids duplicate navigation',()=>{
 const js=readFileSync(new URL('../mobile-brain.mjs',import.meta.url),'utf8');
 const css=readFileSync(new URL('../mobile-brain.css',import.meta.url),'utf8');
 assert.ok(js.includes("home.querySelector('.mb-finance')?.open??financeOpen"));
 assert.ok(js.includes('finance.open=financeOpen'));
 for(const key of ['initialEur','equity','unrealized','freeMargin','reservedMargin'])assert.ok(js.includes('p?.'+key));
 assert.ok(js.includes("tile('Позиции',p?number(v.positions.filter(x=>x.state==='OPEN').length):'—')"));
 assert.ok(!js.includes("home.append(action("));
 for(const name of ["['home'","['markets'","['chart'","['trades'","['brain'"])assert.ok(js.includes(name));
 assert.ok(css.includes('.mobile-brain .mb-dashboard .mb-grid{grid-template-columns:repeat(4,minmax(0,1fr))'));
 assert.ok(css.includes('@media(max-width:350px)'));
});

test('mobile trades retains separate account balances and filterable expandable history',()=>{
 const js=readFileSync(new URL('../mobile-brain.mjs',import.meta.url),'utf8');
 const css=readFileSync(new URL('../mobile-brain.css',import.meta.url),'utf8');
 for(const key of ['a.balance','a.net','a.closed','a.freeMargin','a.reservedMargin','h.first','h.entry','h.exitAt','h.netEur','h.source'])assert.ok(js.includes(key));
 assert.ok(js.includes("historyFilter==='ALL'||String(h.leverage)===historyFilter"));
 assert.ok(js.includes('accountOpen.get(c.dataset.account)'));
 assert.ok(js.includes('historyOpen.has(c.dataset.history)'));
 assert.ok(js.includes('number(h.exit??h.exitPrice)'));
 assert.ok(css.includes('.mobile-brain .mb-account-grid{display:grid;'));
 assert.ok(css.includes('.mobile-brain .mb-history-summary{display:grid;'));
});

test('mobile open positions combines only filled virtual accounts, not pending or control',()=>{
 const d=structuredClone(data);
 d.allSignals.accounts[0].positions=[{symbol:'ETHUSDT',state:'OPEN',entryAt:now-125000,netEur:.4,entry:100,mark:101},{symbol:'BTCUSDT',state:'PENDING',entryAt:now+60000,netEur:null}];
 d.allSignals.accounts[1].positions=[{symbol:'ALGOUSDT',state:'OPEN',entryAt:now-60000,netEur:-.1}];
 d.autoTrader.accounts[0].positions=[{symbol:'CONTROL',state:'OPEN'}];
 const p=openPositionsView(mobileView(d,now));
 assert.equal(p.available,true);assert.equal(p.pending,1);assert.equal(p.open.length,2);
 assert.deepEqual(p.open.map(x=>[x.symbol,x.leverage]),[['ALGOUSDT',5],['ETHUSDT',2]]);
 assert.ok(Math.abs(p.net-.3)<1e-8);assert.equal(elapsedText(p.open[1].elapsed),'02:05');
 d.allSignals.accounts[1].positions[0].netEur=null;
 assert.equal(openPositionsView(mobileView(d,now)).net,null);
 assert.equal(openPositionsView(mobileView(data,now)).open.length,0);
 assert.equal(openPositionsView(mobileView({...data,allSignals:null},now)).available,false);
 assert.equal(elapsedText(null),'—');
 assert.equal(elapsedText(3661),'1:01:01');
});
test('open position panel is before history and labels stale data and pending entries',()=>{
 const js=readFileSync(new URL('../mobile-brain.mjs',import.meta.url),'utf8');
 assert.ok(js.indexOf('tradeContent.append(activePanel)')<js.indexOf('const historyHead='));
 for(const label of ['ОТКРЫТЫЕ ПОЗИЦИИ','Нет открытых позиций','ещё не открыты','данные устарели','Цена на снимке'])assert.ok(js.includes(label));
 assert.ok(js.includes('elapsedText(x.elapsed)'));
});

test('closed history defaults to collapsed with progressive ten-row batches and retained filters',()=>{
 const js=readFileSync(new URL('../mobile-brain.mjs',import.meta.url),'utf8');
 const css=readFileSync(new URL('../mobile-brain.css',import.meta.url),'utf8');
 assert.ok(js.includes("historyExpanded=false,historyLimit=10"));
 assert.ok(js.includes("historyExpanded=tradeContent.querySelector('.mb-closed-history')?.open??historyExpanded"));
 assert.ok(js.includes('closedHistory.open=historyExpanded'));
 assert.ok(js.includes('filteredHistory.slice(0,historyLimit)'));
 assert.ok(js.includes('historyLimit+=10;render();'));
 assert.ok(js.includes('historyFilter=select.value;historyLimit=10;render();'));
 assert.ok(js.includes('history.length<filteredHistory.length'));
 assert.ok(js.includes('доступно записей: '));
 assert.ok(js.indexOf('tradeContent.append(activePanel)')<js.indexOf('tradeContent.append(closedHistory)'));
 assert.ok(css.includes('.mobile-brain .mb-closed-history[open]'));
});

test('actual inline terminal bootstrap auto-selects phone layout and respects explicit overrides',()=>{
 const html=readFileSync(new URL('../desktop.html',import.meta.url),'utf8');
 const script=html.match(/<script>([^]*?)<\/script>/)[1];
 function detect(search,userAgent,narrowTouch=false,mobile=false){
  const classes=[],links=[];
  runInNewContext(script,{URLSearchParams,location:{search},navigator:{userAgent,userAgentData:{mobile}},matchMedia:()=>({matches:narrowTouch}),document:{documentElement:{classList:{add:x=>classes.push(x)}},head:{append:x=>links.push(x)},createElement:()=>({})}});
  return {mobile:classes.includes('mobile-brain'),manifest:links.some(x=>x.href==='/mobile-brain.webmanifest')};
 }
 for(const [search,ua,touch,hint,expected] of [
  ['', 'Mozilla/5.0 (Linux; Android 13; SM-G780G) Mobile SamsungBrowser',true,false,true],
  ['', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)',false,false,true],
  ['', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',false,false,false],
  ['', 'Mozilla/5.0',true,false,true],
  ['', 'Mozilla/5.0',false,true,true],
  ['?mobile=0','Android',true,true,false],
  ['?mobile=1','Windows',false,false,true],
 ]) assert.deepEqual(detect(search,ua,touch,hint),{mobile:expected,manifest:expected});
});

test('mobile renderer is a valid importable ES module, not only source text',async()=>{
 const mobile=await import('../mobile-brain.mjs');
 assert.equal(typeof mobile.mountMobileBrain,'function');
});

test('new mobile paper cabinet separates actual #347 positions from pending and research; keeps null data honest',async()=>{
 const {pilotTradeSections}=await import('../mobile-brain-view.mjs');const p={balance:250,positions:[{id:'p',entryAt:now-125000,markNetBeforeFunding:-.56}],pending:[{id:'b',scheduledAt:now+120000},{id:'a',scheduledAt:now+60000}],history:[{id:'old',exitAt:now-10000},{id:'new',exitAt:now}],research:[{id:'ignored'}]};const q=pilotTradeSections(p,now);assert.equal(q.open.length,1);assert.equal(q.open[0].elapsed,125);assert.equal(q.openNet,-.56);assert.deepEqual(q.pending.map(x=>x.id),['a','b']);assert.deepEqual(q.history.map(x=>x.id),['new','old']);assert.equal(pilotTradeSections({...p,positions:[{markNetBeforeFunding:null}]},now).openNet,null);assert.equal(pilotTradeSections(null,now).openNet,null);
});
test('paper cabinet preserves disclosure state and uses existing chart selection without new fetches',()=>{
 const js=readFileSync(new URL('../mobile-brain.mjs',import.meta.url),'utf8');assert.ok(js.includes('pilotOpen.get(key)??defaultOpen'));assert.ok(js.includes('pilotOpen.set(d.dataset.pilotSection,d.open)'));assert.ok(js.includes("target.click()"));assert.ok(js.includes("prefix+'/positions'"));assert.ok(js.includes("prefix+'/pending'"));assert.ok(js.includes("prefix+'/history'"));assert.ok(js.includes("'trades/research'"));assert.ok(js.includes("'/archives'"));assert.ok(!js.includes('fetch('));
});
