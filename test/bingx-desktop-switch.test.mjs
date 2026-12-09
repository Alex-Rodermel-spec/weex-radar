import test from 'node:test';
import assert from 'node:assert/strict';
test('BingX desktop BTC → ETH → BTC rejects late responses and shows symbol-specific journal',async()=>{
 const nodes=new Map();
 class Element{
  constructor(tag='div'){this.tag=tag;this.children=[];this.textContent='';this.hidden=false;this.checked=false;this.attrs={};this.dataset={};}
  append(...x){this.children.push(...x)} replaceChildren(...x){this.children=x} setAttribute(k,v){this.attrs[k]=v} addEventListener(){} getContext(){return null}
 }
 const $=id=>{if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id)};
 const originals={document:globalThis.document,window:globalThis.window,fetch:globalThis.fetch,setInterval:globalThis.setInterval};
 const requests=[];
 globalThis.document={getElementById:$,createElement:t=>new Element(t),hidden:false};
 globalThis.window={addEventListener(){}};
 globalThis.setInterval=()=>0;
 globalThis.fetch=url=>new Promise(resolve=>requests.push({q:new URL(url,'https://test.invalid').searchParams,resolve}));
 const tick=()=>new Promise(resolve=>setImmediate(resolve));
 const markets='BTC ETH XRP ALGO SOL BNB DOGE HYPE 1000SHIB ZEC 1000PEPE ADA LINK SUI AVAX TRX XAUT'.split(' ').map(s=>s+'USDT');
 const close=Math.floor(Date.now()/300000)*300000;
 const row=(s,p)=>({symbol:s,decision:'NO_SIGNAL',journalVerified:true,expectedClose:close,lastVerifiedClose:close,price:p,id:'ID-'+s});
 const respond=(r,d)=>r.resolve({ok:true,json:async()=>d});
 const complete=(batch,s,p)=>{for(const r of batch){const mode=r.q.get('mode');if(mode==='pc-status')respond(r,{scope:'BINGX_301_PC_STATUS',observedAt:Date.now(),expected:17,verified:2,slot:close,rows:[row('BTCUSDT',100),row('ETHUSDT',10)]});else if(mode==='desktop-chart')respond(r,{exchange:'BingX',symbol:s,interval:'5m',available:true,notTrade:true,candleCloseTime:close,sourceInterval:'5m',chart:Array.from({length:10},(_,i)=>({time:close-(10-i)*300000,open:p,high:p,low:p,close:p}))});else respond(r,{exchange:'BingX',symbol:s,notTrade:true,observedAt:Date.now(),evidence:{sameExchangeTimeframeCloseMatched:true,closedOnly:true,five:{closeTime:close,close:p}},radar:{stage:s},early:{state:s},forecast:{available:true,direction:s,timeframes:[]},confirmation:{gate:'NOT_DIRECTIONAL'},quoteFresh:false})}};
 try{
  await import('../bingx-desktop.mjs');
  const buttons=$('markets').children.filter(x=>x.tag==='button');
  assert.equal(buttons.length,26);assert.deepEqual(buttons.filter(x=>!x.disabled).map(x=>x.children[0].textContent),markets);
  const btc=requests.splice(0);assert.equal(btc.length,3);complete(btc,'BTCUSDT',100);await tick();
  assert.equal($('price').textContent,'100');assert.equal($('side').textContent,'BTCUSDT');assert.match($('receiptPanel').children[1].textContent,/ID-BTCUSDT/);
  buttons[1].onclick();const eth=requests.splice(0);assert.equal($('symbol').textContent,'ETHUSDT');assert.equal($('price').textContent,'—');assert.equal($('side').textContent,'—');assert.match($('receiptPanel').children[1].textContent,/ID-ETHUSDT/);
  assert.equal(eth.filter(r=>r.q.get('symbol')==='ETHUSDT').length,2);complete(eth,'ETHUSDT',10);await tick();assert.equal($('price').textContent,'10');assert.equal($('side').textContent,'ETHUSDT');
  buttons[0].onclick();const back=requests.splice(0);complete(back,'BTCUSDT',100);await tick();assert.equal($('price').textContent,'100');assert.equal($('side').textContent,'BTCUSDT');
  buttons[1].onclick();const late=requests.splice(0);buttons[0].onclick();complete(requests.splice(0),'BTCUSDT',100);await tick();complete(late,'ETHUSDT',10);await tick();assert.equal($('symbol').textContent,'BTCUSDT');assert.equal($('price').textContent,'100');assert.equal($('side').textContent,'BTCUSDT');assert.match($('receiptPanel').children[1].textContent,/ID-BTCUSDT/);
  for(const [i,s] of markets.entries()){if(i===0)continue;buttons[i].onclick();const batch=requests.splice(0);assert.equal(batch.filter(r=>r.q.get('symbol')===s).length,2);complete(batch,s,10);await tick();assert.equal($('symbol').textContent,s);assert.equal($('side').textContent,s);}
 }finally{Object.assign(globalThis,originals)}
});
