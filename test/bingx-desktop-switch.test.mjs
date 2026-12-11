import test from 'node:test';
import assert from 'node:assert/strict';
test('BingX desktop BTC → ETH → BTC rejects late responses and shows symbol-specific journal',async()=>{
 const nodes=new Map();
 class Element{
  constructor(tag='div'){this.tag=tag;this.children=[];this.textContent='';this.hidden=false;this.checked=false;this.attrs={};this.dataset={};this.style={};}
  append(...x){this.children.push(...x)} replaceChildren(...x){this.children=x} setAttribute(k,v){this.attrs[k]=v} addEventListener(){} getContext(){return null}
 }
 const $=id=>{if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id)};
 const originals={document:globalThis.document,window:globalThis.window,fetch:globalThis.fetch,setInterval:globalThis.setInterval};
 const requests=[],scheduled=new Map(),realNow=Date.now;
 globalThis.document={getElementById:$,createElement:t=>new Element(t),hidden:false};
 globalThis.window={addEventListener(){}};
 globalThis.setInterval=(f,n)=>{scheduled.set(n,[...(scheduled.get(n)??[]),f]);return 0};
 globalThis.fetch=url=>new Promise(resolve=>requests.push({q:new URL(url,'https://test.invalid').searchParams,resolve}));
 const tick=()=>new Promise(resolve=>setImmediate(resolve));
 const markets='BTC ETH XRP ALGO SOL BNB DOGE HYPE 1000SHIB ZEC 1000PEPE ADA LINK SUI AVAX TRX XAUT'.split(' ').map(s=>s+'USDT');
 const close=Math.floor(Date.now()/300000)*300000;
 const row=(s,p)=>({symbol:s,decision:'NO_SIGNAL',journalVerified:true,expectedClose:close,lastVerifiedClose:close,observationDirection:s==='BTCUSDT'?'LONG':'SHORT',price:p,id:'ID-'+s});
 const respond=(r,d)=>r.resolve({ok:true,json:async()=>d});
 const complete=(batch,s,p)=>{for(const r of batch){const mode=r.q.get('mode');if(mode==='pc-status')respond(r,{scope:'BINGX_301_PC_STATUS',observedAt:Date.now(),expected:17,verified:2,slot:close,rows:[row('BTCUSDT',100),row('ETHUSDT',10)]});else if(mode==='desktop-chart')respond(r,{exchange:'BingX',symbol:s,interval:'5m',available:true,notTrade:true,candleCloseTime:close,sourceInterval:'5m',chart:Array.from({length:10},(_,i)=>({time:close-(10-i)*300000,open:p,high:p,low:p,close:p}))});else respond(r,{exchange:'BingX',symbol:s,notTrade:true,observedAt:Date.now(),evidence:{sameExchangeTimeframeCloseMatched:true,closedOnly:true,five:{closeTime:close,close:p}},radar:{stage:s},early:{state:s},forecast:{available:true,direction:s,timeframes:[]},confirmation:{gate:'NOT_DIRECTIONAL'},quoteFresh:false})}};
 try{
  await import('../bingx-desktop.mjs');
  const buttons=$('markets').children.filter(x=>x.tag==='button');
  const extras=['XAU','XAG','GOOGL','MRNA','NVDA','AMD','MSFT','CSCO'];assert.equal(buttons.length,25);assert.deepEqual(buttons.filter(x=>!x.disabled).map(x=>x.children[0].textContent),[...markets,...extras]);
  const btc=requests.splice(0);assert.equal(btc.length,3);complete(btc,'BTCUSDT',100);await tick();
  assert.equal($('price').textContent,'100');assert.equal($('side').textContent,'BTCUSDT');assert.match($('receiptPanel').children[1].textContent,/ID-BTCUSDT/);assert.equal(buttons[0].children[1].textContent,'LONG WATCH');assert.equal(buttons[1].children[1].textContent,'SHORT WATCH');assert.match($('decisionTitle').textContent,/НАБЛЮДЕНИЕ · LONG · БЕЗ ВХОДА/);
  const auto=[...scheduled.get(60000)][0];auto();const slow=requests.splice(0);assert.equal($('price').textContent,'100');assert.equal($('chart').hidden,false);assert.equal($('forecast').hidden,false);complete(slow,'BTCUSDT',100);await tick();
  Date.now=()=>close+310000;
  $('overview').onclick();respond(requests.shift(),{scope:'BINGX_301_PC_STATUS',continuous:true,observedAt:Date.now(),expected:17,verified:0,pending:true,slot:close+300000,rows:[{symbol:'BTCUSDT',decision:'WAIT_CYCLE',expectedClose:close+300000}]});await tick();
  assert.equal(buttons[0].children[1].textContent,'LONG WATCH · сбор');assert.equal($('topWatches').children.length,0);
  Date.now=realNow;$('overview').onclick();complete(requests.splice(0),'BTCUSDT',100);await tick();
  const makeTF=(slot,direction)=>({scope:'TRADFI_JOURNAL_OVERVIEW',slot,rows:extras.map(key=>({key,slot,verified:true,fresh:true,latestClose:slot,status:'OBSERVATION',direction}))});
  const snapshot=(slot,tradfi,pending)=>({scope:'BINGX_301_PC_STATUS',continuous:true,observedAt:Date.now(),expected:17,verified:2,pending,slot,rows:[row('BTCUSDT',100),row('ETHUSDT',10)],tradfi});
  $('overview').onclick();respond(requests.shift(),snapshot(close,makeTF(close,'SHORT'),false));await tick();
  assert.equal(buttons[24].children[1].textContent,'SHORT WATCH');
  $('auto').checked=false;Date.now=()=>close+300000+175000;auto();assert.equal(requests.length,1);
  respond(requests.shift(),snapshot(close+300000,null,false));await tick();
  for(const tfButton of buttons.slice(17))assert.match(tfButton.children[1].textContent,/^SHORT WATCH · \d\d:\d\d$/);
  Date.now=()=>close+300000+235000;auto();assert.equal(requests.length,1);
  respond(requests.shift(),snapshot(close+300000,makeTF(close+300000,'NEUTRAL'),false));await tick();
  for(const tfButton of buttons.slice(17))assert.equal(tfButton.children[1].textContent,'NEUTRAL');
  assert.equal($('symbol').textContent,'BTCUSDT');
  Date.now=realNow;$('auto').checked=true;$('overview').onclick();complete(requests.splice(0),'BTCUSDT',100);await tick();
  const item=$('topWatches').children[1];assert.equal(item.tag,'button');assert.equal(item.textContent,'ETHUSDT SHORT WATCH');item.onclick();assert.equal(item.attrs['aria-pressed'],'true');const eth=requests.splice(0);assert.equal($('symbol').textContent,'ETHUSDT');assert.equal($('price').textContent,'—');assert.equal($('side').textContent,'—');assert.match($('receiptPanel').children[1].textContent,/ID-ETHUSDT/);
  assert.equal(eth.filter(r=>r.q.get('symbol')==='ETHUSDT').length,2);complete(eth,'ETHUSDT',10);await tick();assert.equal($('price').textContent,'10');assert.equal($('side').textContent,'ETHUSDT');
  buttons[0].onclick();const back=requests.splice(0);complete(back,'BTCUSDT',100);await tick();assert.equal($('price').textContent,'100');assert.equal($('side').textContent,'BTCUSDT');
  buttons[1].onclick();const late=requests.splice(0);buttons[0].onclick();complete(requests.splice(0),'BTCUSDT',100);await tick();complete(late,'ETHUSDT',10);await tick();assert.equal($('symbol').textContent,'BTCUSDT');assert.equal($('price').textContent,'100');assert.equal($('side').textContent,'BTCUSDT');assert.match($('receiptPanel').children[1].textContent,/ID-BTCUSDT/);
  for(const [i,s] of markets.entries()){if(i===0)continue;buttons[i].onclick();const batch=requests.splice(0);assert.equal(batch.filter(r=>r.q.get('symbol')===s).length,2);complete(batch,s,10);await tick();assert.equal($('symbol').textContent,s);assert.equal($('side').textContent,s);}

  const {DESKTOP_TRADFI}=await import('../bingx-desktop-markets.mjs');
  const tfResponse=(s,p,closed=false)=>({exchange:'BingX',scope:'DESKTOP_TRADFI_OBSERVATION',symbol:s,contract:DESKTOP_TRADFI[s],interval:'5m',notTrade:true,signalPermission:false,marketPush:false,observedAt:Date.now(),marketState:closed?'MARKET_CLOSED':'OPEN',sessionEnd:Date.now()+600000,session:'REGULAR',reason:closed?'MARKET_CLOSED':null,chart:closed?{available:false,reason:'MARKET_CLOSED'}:{exchange:'BingX',symbol:s,interval:'5m',available:true,notTrade:true,candleCloseTime:close,sourceInterval:'5m',chart:Array.from({length:10},(_,i)=>({time:close-(10-i)*300000,open:p,high:p,low:p,close:p}))},panel:closed?{available:false,reason:'MARKET_CLOSED'}:{available:true,close:p,candleCloseTime:close},journal:{verified:!closed,matched:!closed,slot:close,record:{id:'TF-'+s,status:'OBSERVATION',price:p},reason:closed?'NO_CURRENT_JOURNAL':'MATCHED'}});
  for(const [i,s] of extras.entries()){
   buttons[17+i].onclick();assert.equal($('price').textContent,'—');assert.equal($('side').textContent,'—');const batch=requests.splice(0);assert.equal(batch.length,1);
   for(const r of batch)if(r.q.get('mode')==='desktop-tradfi'){assert.equal(r.q.get('symbol'),s);respond(r,tfResponse(s,50+i))}else complete([r],s,0);
   await tick();assert.equal($('symbol').textContent,s);assert.equal($('price').textContent,String(50+i));assert.equal($('decisionTitle').textContent,'НАБЛЮДЕНИЕ · БЕЗ ВХОДА');assert.match($('receiptPanel').children[1].textContent,new RegExp('TF-'+s));
  }
  buttons[17].onclick();const closed=requests.splice(0);for(const r of closed)if(r.q.get('mode')==='desktop-tradfi')respond(r,tfResponse('XAU',50,true));else complete([r],'XAU',0);await tick();assert.equal($('price').textContent,'—');assert.equal($('decisionTitle').textContent,'РЫНОК ЗАКРЫТ');assert.doesNotMatch($('receiptPanel').children[1].textContent,/TF-CSCO/);
  buttons[18].onclick();const lateTf=requests.splice(0);buttons[16].onclick();complete(requests.splice(0),'XAUTUSDT',100);await tick();for(const r of lateTf)if(r.q.get('mode')==='desktop-tradfi')respond(r,tfResponse('XAG',99));else complete([r],'XAG',0);await tick();assert.equal($('symbol').textContent,'XAUTUSDT');assert.equal($('price').textContent,'100');assert.doesNotMatch($('receiptPanel').children[1].textContent,/TF-XAG/);
 }finally{Date.now=realNow;Object.assign(globalThis,originals)}
});
