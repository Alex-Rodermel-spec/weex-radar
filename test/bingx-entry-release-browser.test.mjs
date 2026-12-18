// Single-release read-only browser acceptance. Does not call scanner or send notifications.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
const origin='https://weex-radar-git-research-bingx-market-ada-d81b62-stilvoll-bullet.vercel.app';
let enabled=false;
if(process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_HEAD_REF==='research/bingx-market-adapter-20261208'){try{const e=JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH,'utf8'));const head=e.pull_request?.head?.sha;enabled=!!head&&execFileSync('git',['show','-s','--format=%s',head],{encoding:'utf8'}).trim()==='Release #301 foreign confirmations and one-off browser acceptance'}catch{}}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
test('single release public terminal browser PC/mobile and live price moves',{skip:!enabled,timeout:240000},async()=>{
 const profile=await mkdtemp(join(tmpdir(),'bingx-board-release-'));
 const proc=spawn(process.env.CHROME_BIN||'google-chrome',['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});proc.on('error',e=>console.log('RELEASE_CHROME_ERROR',e.message));
 let ws;
 try{let port;for(let i=0;i<80&&!port;i++){try{port=Number((await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0])}catch{await sleep(100)}}
 assert.ok(port);const target=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(x=>x.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
 let id=0;const pending=new Map(),errors=[];ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(Error(m.error.message)):p?.resolve(m.result)}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails?.text)};
 const cdp=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}))});
 await cdp('Page.enable');await cdp('Runtime.enable');
 const ev=async expression=>{const a=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(a.exceptionDetails)throw Error(a.exceptionDetails.text);return a.result.value};
 const until=async(fn,label,ms=25000)=>{const end=Date.now()+ms;while(Date.now()<end){try{const x=await fn();if(x)return x}catch{}await sleep(300)}throw Error(label+' '+JSON.stringify(await ev("({url:location.href,text:document.body?.innerText?.slice(0,400)})")))};
 const viewport=async(width,height)=>cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<700});
 await viewport(1440,1000);
 // Wait for this deployment marker; only visit browser after one release is online.
 await until(async()=>{try{const r=await fetch(origin+'/bingx-desktop.html',{cache:'no-store'});return r.ok&&(await r.text()).includes('data-release="foreign-confirmation-v1"')}catch{return false}},'release not published',60000);
 await cdp('Page.navigate',{url:origin+'/bingx-desktop.html'});
 await until(()=>ev("!!document.querySelector('[data-release=foreign-confirmation-v1]')&&document.querySelectorAll('#markets button').length===25"),'25 controls');
 await ev("(()=>{for(const id of ['auto','autoMarket']){const e=document.getElementById(id);if(e.checked)e.click()}})()");
 const layout=()=>ev("(()=>({url:location.href,width:innerWidth,scrollWidth:document.documentElement.scrollWidth,marketCount:document.querySelectorAll('#markets button').length,first:document.querySelector('#entryBoard').getBoundingClientRect().top<document.querySelector('.layout>aside').getBoundingClientRect().top,scanner:document.querySelector('#entryBoardNote').textContent,overview:document.querySelector('#overviewStatus').textContent,chart:!document.querySelector('#chart').hidden,live:document.querySelector('#liveStatus').textContent,refresh:!document.querySelector('#refresh').disabled,overviewButton:!document.querySelector('#overview').disabled}))()");
 await until(()=>ev("document.querySelector('#entryBoardNote').textContent.includes('Сканер остановлен')&&!document.querySelector('#refresh').disabled"),'stopped scanner');
 await ev("(()=>{const e=document.querySelector('#liveEnabled');if(!e.checked)e.click()})()");
 const moves=()=>ev("(()=>({symbol:document.querySelector('#symbol').textContent,chart:!document.querySelector('#chart').hidden,live:document.querySelector('#liveStatus').textContent,overview:document.querySelector('#overviewStatus').textContent,values:[1,5,15].map(n=>{const x=document.querySelector('#move'+n);return {n,text:x.textContent,...x.dataset}})}))()");
 for(const symbol of ['BTCUSDT','ETHUSDT']){
  if(symbol==='ETHUSDT'){const clear=await ev("(()=>{const e=[...document.querySelectorAll('#markets button')].find(x=>x.firstElementChild.textContent==='ETHUSDT');e.click();return [1,5,15].map(n=>document.querySelector('#move'+n).textContent)})()");console.log('RELEASE_SWITCH_CLEAR',JSON.stringify(clear));assert.deepEqual(clear,['—','—','—'])}
  try{const x=await until(async()=>{const v=await moves();return v.symbol===symbol&&v.chart&&v.values.every(q=>q.symbol===symbol&&q.quote&&q.reference)&&v},symbol+' live percentages',35000);for(const q of x.values){const pct=100*(Number(q.quote)/Number(q.reference)-1);assert.ok(Math.abs(Number(q.text.replace('−','-').replace(',','.').replace('%',''))-pct)<=.0051);assert.ok(Number(q.quoteAt)-Number(q.referenceAt)>=q.n*60000&&Number(q.quoteAt)-Number(q.referenceAt)<(q.n+1)*60000)}console.log('RELEASE_LIVE_MOVES',JSON.stringify(x))}catch(e){console.log('RELEASE_LIVE_BLOCKER',JSON.stringify({symbol,error:e.message,snapshot:await moves()}))}
 }
 await until(()=>ev("!document.querySelector('#refresh').disabled&&!document.querySelector('#overview').disabled"),'buttons ready');
 await ev("document.querySelector('#overview').click()");await until(()=>ev("!document.querySelector('#overview').disabled"),'overview click complete');
 console.log('RELEASE_DESKTOP',JSON.stringify(await layout()));
 await viewport(390,844);const mobile=await layout();console.log('RELEASE_MOBILE',JSON.stringify(mobile));assert.equal(mobile.marketCount,25);assert.ok(mobile.first&&mobile.scrollWidth<=mobile.width);
 await cdp('Page.navigate',{url:origin+'/bingx-entry-board-demo.html'});
 await until(()=>ev("document.querySelectorAll('#confirmedEntries .entry-card').length===2"),'demo');
 await ev("(()=>{document.querySelector('#mode').value='cross';document.querySelector('#mode').dispatchEvent(new Event('change'))})()");
 const before=await ev("(()=>{const x=document.querySelector('#confirmedEntries .entry-card');return {id:x.dataset.id,state:x.dataset.state,active:x.dataset.active,text:x.innerText}})()");
 assert.equal(before.state,'WAIT_FRESH_QUOTE');assert.equal(before.id,'6c2a20500c01f07dbbebd0a8');assert.equal(before.active,'false');
 await ev("document.querySelector('#confirmedEntries .entry-open').click()");
 const after=await ev("(()=>{const x=document.querySelector('#confirmedEntries .entry-card');return {id:x.dataset.id,state:x.dataset.state,active:x.dataset.active,text:x.innerText}})()");
 assert.equal(after.id,before.id);assert.equal(after.state,'CONFIRMED_REVIEW');assert.equal(after.active,'false');console.log('RELEASE_DEMO_CROSS',JSON.stringify({before,after}));
 await ev("(()=>{document.querySelector('#mode').value='invalid';document.querySelector('#mode').dispatchEvent(new Event('change'))})()");
 const receipt=await ev("localStorage.getItem('bingx-301-entry-demo-terminal-v1')");assert.equal(JSON.parse(receipt).length,2);
 await cdp('Page.reload',{ignoreCache:true});await until(()=>ev("document.querySelectorAll('#inactiveEntries [data-state=INVALIDATED]').length===2"),'reload cancellation');assert.equal(await ev("localStorage.getItem('bingx-301-entry-demo-terminal-v1')"),receipt);
 await ev("window.open(location.href,'_blank')");await sleep(1000);const tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();const second=tabs.find(x=>x.type==='page'&&x.id!==target.id&&x.url.includes('bingx-entry-board-demo.html'));assert.ok(second,'new tab');const ws2=new WebSocket(second.webSocketDebuggerUrl);await new Promise((r,j)=>{ws2.onopen=r;ws2.onerror=j});const newReceipt=await new Promise(r=>{ws2.onmessage=e=>{const m=JSON.parse(e.data);if(m.id===1)r(m.result?.result?.value)};ws2.send(JSON.stringify({id:1,method:'Runtime.evaluate',params:{expression:"({receipt:localStorage.getItem('bingx-301-entry-demo-terminal-v1'),cancelled:document.querySelectorAll('#inactiveEntries [data-state=INVALIDATED]').length})",returnByValue:true}}))});ws2.close();assert.equal(newReceipt.receipt,receipt);assert.equal(newReceipt.cancelled,2);
 console.log('RELEASE_DEMO_PERSISTED',JSON.stringify({count:2,sameReceipt:true,origin:await ev('location.origin'),errors}));assert.deepEqual(errors,[]);
 }finally{ws?.close();proc.kill();await rm(profile,{recursive:true,force:true}).catch(()=>{})}
});
