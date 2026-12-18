// One-off real-network Chromium acceptance on existing CI runner; no mock WS or candles.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawn} from 'node:child_process';
import {gunzipSync} from 'node:zlib';
const END=Date.parse('2026-12-09T19:00:00Z');
const enabled=process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_HEAD_REF==='research/bingx-market-adapter-20261208'&&Date.now()<END-120000;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
test('BingX real-browser acceptance old → corrected BTC ETH BTC → offline online', {skip:!enabled,timeout:900000}, async()=>{
 const handler=(await import('../api/bingx-market-preview.mjs')).default;
 const root=resolve('.'),profile=await mkdtemp(join(tmpdir(),'bingx-chrome-'));const legacyUI=await readFile(join(root,'research/bingx-live-legacy-desktop.txt'),'utf8');
 const old="// Display-only BingX public swap WS; never passed to trading analysis.\nimport {liveBar,preferLive,freshLive,LIVE_INTERVALS} from './desktop-live.mjs';\nexport const BINGX_WS='wss://open-api-swap.bingx.com/swap-market';\nexport const supportsLive=s=>s==='BTCUSDT'||s==='ETHUSDT';\nexport function parseBingxLive(m,s,tf,now){\n if(!supportsLive(s))return null;\n const contract=s.replace(/USDT$/,'-USDT'),d=m?.data;\n if(d?.s!==contract)return null;\n if(m.dataType===contract+'@kline_'+tf){\n  const at=Number(d.E??m.E??now),bar=liveBar(d.K,tf,now,at,'BINGX_WS');\n  return bar?{kind:'bar',bar}:null;\n }\n if(m.dataType===contract+'@lastPrice'){\n  const at=Number(d.T),price=Number(d.c);\n  if(Number.isSafeInteger(at)&&at<=now+2000&&now-at<=15000&&Number.isFinite(price)&&price>0)return {kind:'price',at,price};\n }\n return null;\n}\nexport async function decodeBingxFrame(data){\n if(typeof data==='string')return data;\n const bytes=data instanceof Blob?data:new Blob([data]);\n if(bytes.size>256000)throw Error('FRAME_TOO_LARGE');\n return new Response(bytes.stream().pipeThrough(new DecompressionStream('gzip'))).text();\n}\nexport function createBingxLive({onUpdate,onStatus,makeSocket=url=>new WebSocket(url),clock=Date.now,decode=decodeBingxFrame}){\n let socket=null,generation=0,symbol=null,tf=null,bar=null,price=null;\n function stop(){generation++;const old=socket;socket=null;bar=price=null;symbol=tf=null;if(old)try{old.close()}catch{}}\n function start(s,i){stop();if(!supportsLive(s)||!LIVE_INTERVALS[i])return;symbol=s;tf=i;const id=generation;\n  let ws;try{ws=makeSocket(BINGX_WS)}catch{onStatus('LIVE недоступен');return}\n  socket=ws;ws.binaryType='arraybuffer';const current=()=>id===generation&&socket===ws;\n  const fail=()=>{if(!current())return;socket=null;bar=price=null;try{ws.close()}catch{}onStatus('LIVE недоступен');onUpdate(null,null)};\n  ws.onopen=()=>{if(!current())return;const c=s.replace(/USDT$/,'-USDT');try{for(const t of ['kline_'+i,'lastPrice'])ws.send(JSON.stringify({id:'desktop-'+id+'-'+t,reqType:'sub',dataType:c+'@'+t}))}catch{fail()}};\n  ws.onmessage=async e=>{try{const raw=await decode(e.data);if(!current())return;if(raw==='Ping'){ws.send('Pong');return}const v=parseBingxLive(JSON.parse(raw),s,i,clock());if(!v)return;\n    if(v.kind==='bar')bar=preferLive(bar,v.bar);else if(!price||v.at>=price.at)price=v;onUpdate(bar,price);\n   }catch{fail()}};\n  ws.onerror=fail;ws.onclose=fail;\n }\n function snapshot(){const now=clock();return {bar:freshLive(bar,tf,now)?bar:null,price:price&&now-price.at<=15000&&price.at<=now+2000?price:null,connected:!!socket,symbol,tf}}\n return {start,stop,snapshot};\n}\n";
 const server=createServer(async(req,res)=>{try{
  const u=new URL(req.url,'http://127.0.0.1');
  if(u.pathname==='/api/bingx-market-preview'){
   req.query=Object.fromEntries(u.searchParams);res.status=n=>{res.statusCode=n;return res};res.json=d=>{res.setHeader('content-type','application/json');res.end(JSON.stringify(d));return res};
   // Actual public REST chart/brain; no private blob or signal writes.
   if(req.query.mode==='pc-status'){res.status(503).json({error:'CI_LOCAL_NO_PRIVATE_JOURNAL'});return}
   if(!['desktop-chart','brain','desktop-live'].includes(req.query.mode)){res.status(403).json({error:'CI_READ_ONLY'});return}
   return await handler(req,res)
  }
  const legacy=u.pathname.startsWith('/legacy/'),path=u.pathname.replace(/^\/legacy/,'');
  if(!/^\/[a-zA-Z0-9._-]+\.(?:html|mjs|css)$/.test(path)){res.statusCode=404;res.end();return}
  res.setHeader('content-type',path.endsWith('.html')?'text/html; charset=utf-8':path.endsWith('.css')?'text/css':'text/javascript');res.end(legacy&&path==='/bingx-desktop.html'?(await readFile(join(root,path),'utf8')).replace("connect-src 'self' wss://open-api-swap.bingx.com;","connect-src 'self';"):legacy&&path==='/bingx-desktop-live.mjs'?old:legacy&&path==='/bingx-desktop.mjs'?legacyUI:await readFile(join(root,path)))
 }catch(e){res.statusCode=500;res.end(String(e))}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 const chrome=process.env.CHROME_BIN||'google-chrome';const proc=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});proc.on('error',e=>console.log('CHROME_ERROR',e.message));
 let ws;try{
  let port;for(let i=0;i<100&&!port;i++){try{port=Number((await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0])}catch{await sleep(100)}}
  assert.ok(port,'Chrome CDP available');const target=(await (await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(x=>x.type==='page');
  ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
  let id=0;const pending=new Map(),frames=[],errors=[],handshakes=[],sent=[],samples=new Set();ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(Error(m.error.message)):p?.resolve(m.result)}else if(m.method==='Network.webSocketHandshakeResponseReceived'){handshakes.push({status:m.params.response.status,statusText:m.params.response.statusText});console.log('WS_HANDSHAKE',JSON.stringify(handshakes.at(-1)))}else if(m.method==='Network.webSocketFrameSent'){sent.push(m.params.response.opcode);console.log('WS_SENT',m.params.response.opcode)}else if(m.method==='Network.webSocketCreated'){console.log('WS_CREATED',m.params.url)}else if(m.method==='Network.webSocketFrameReceived'){frames.push(m.params.response.opcode);try{const f=m.params.response,raw=f.opcode===2?gunzipSync(Buffer.from(f.payloadData,'base64')).toString():f.payloadData,x=JSON.parse(raw),key=x.dataType??(x.code===0?'ack':'other');if(!samples.has(key)&&samples.size<12){samples.add(key);console.log('WS_WIRE',JSON.stringify({key,frame:x}).slice(0,2000))}}catch{};if(frames.length>10000)frames.shift()}else if(m.method==='Log.entryAdded'){const entry=m.params.entry;if(/WebSocket|Content Security Policy|connect-src|ERR_/.test(entry.text))console.log('BROWSER_NETWORK_LOG',entry.text)}else if(m.method==='Network.webSocketFrameError'||m.method==='Runtime.exceptionThrown'){errors.push(m.params.errorMessage??m.params.exceptionDetails?.text)}};
  const cdp=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}))});
  await cdp('Page.enable');await cdp('Runtime.enable');await cdp('Network.enable');await cdp('Log.enable');
  // Track actual native sockets only for deliberate WS-only fault injection.
  await cdp('Page.addScriptToEvaluateOnNewDocument',{source:"window.__testSockets=[];window.WebSocket=new Proxy(window.WebSocket,{construct(t,a){const w=Reflect.construct(t,a);if(String(a[0]).includes('open-api-swap.bingx.com'))window.__testSockets.push(w);return w}})"});
  const ev=async expression=>{const a=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(a.exceptionDetails)throw Error(a.exceptionDetails.text);return a.result.value};
  const snap=()=>ev("(()=>({symbol:document.querySelector('#symbol')?.textContent,status:document.querySelector('#liveStatus')?.textContent,readout:document.querySelector('#liveReadout')?.textContent,big:document.querySelector('#price')?.textContent,color:document.querySelector('#price')?.className,computedColor:getComputedStyle(document.querySelector('#price')).color,priceTime:document.querySelector('#priceTime')?.textContent,diagnostic:document.querySelector('#wsDiagnostic')?.textContent,closed:document.querySelector('#closedPrice')?.textContent,hidden:document.querySelector('#chart')?.hidden,rightPrice:document.querySelector('.brain-live')?.getAttribute('data-price'),rightSymbol:document.querySelector('.brain-live')?.getAttribute('data-symbol'),rightSource:document.querySelector('.brain-live')?.getAttribute('data-source'),rightTimer:document.querySelector('#decisionTimer')?.textContent,smartTimer:document.querySelector('.brain-timer')?.textContent}))()");
  const until=async(fn,label,ms=35000)=>{const end=Date.now()+ms;while(Date.now()<end){try{const x=await fn();if(x)return x}catch{}await sleep(400)}throw Error(label+' '+JSON.stringify(await snap())+' frames='+frames.length+' errors='+JSON.stringify(errors.slice(-5)))};
  const ready=async(path)=>{await cdp('Page.navigate',{url:path.startsWith('https://')?path:origin+path});await until(async()=>{const s=await snap();return s?.symbol==='BTCUSDT'&&s.hidden===false},'closed chart');await ev("(()=>{const e=document.querySelector('#liveEnabled');if(!e.checked)e.click()})()")};
  const permanent='https://weex-radar-git-research-bingx-market-ada-d81b62-stilvoll-bullet.vercel.app/bingx-desktop.html';
  await cdp('Page.navigate',{url:permanent});await sleep(3500);
  const deployed=await ev("({url:location.origin,title:document.title,terminal:!!document.querySelector('#liveEnabled'),text:document.body?.innerText?.slice(0,160)})");
  console.log('BROWSER_PERMANENT_ACCESS',JSON.stringify(deployed));
  await ready('/legacy/bingx-desktop.html');await sleep(5000);const legacy=await snap();console.log('BROWSER_LEGACY',JSON.stringify({...legacy,receivedFrames:frames.length,errors:errors.slice(-5)}));assert.match(legacy.readout,/Живая цена · —/,'old swap timestamp reproduces missing price');
  // Permanent branch alias is the acceptance target, not the local copy.
  await ready(permanent);
  assert.equal(await ev('location.href'),permanent,'actual permanent terminal URL');
  console.log('BROWSER_ACCEPTANCE_ORIGIN',await ev('location.href'));
  await cdp('Page.reload',{ignoreCache:true});await until(async()=>await ev("!!document.querySelector('#liveEnabled')?.checked && !document.querySelector('#chart')?.hidden"),'F5 retains LIVE and chart');
  const active=async symbol=>until(async()=>{const s=await snap();return s?.symbol===symbol&&s.hidden===false&&s.status==='LIVE · BingX WS'&&/закрытие через \d\d:\d\d/.test(s.readout)&&!/Живая цена · —/.test(s.readout)&&s},symbol+' actual live');
  // Three snapshots: initial and two normal automatic 60s refreshes, no click or F5.
  const overviewSnap=()=>ev("(()=>({at:Number(document.querySelector('#overviewStatus').getAttribute('data-observed-at')),summary:document.querySelector('#overviewStatus').textContent,rows:Array.from(document.querySelectorAll('#markets button')).map(b=>({symbol:b.children[0].textContent,status:b.children[1].textContent,reason:b.children[1].title})),symbol:document.querySelector('#symbol').textContent,frames:Array.from(document.querySelectorAll('#dynamicPlanPanel .brain-tf>div')).map(d=>d.innerText),timer:document.querySelector('#dynamicPlanPanel .brain-timer')?.textContent,busy:document.querySelector('#refresh').disabled,live:document.querySelector('#liveStatus').textContent}))()");
  let before=await until(async()=>{const x=await overviewSnap();return x.at>0&&x.rows.length===25&&!x.busy&&x.frames.length>=7&&x},'overview initial',40000);
  console.log('BROWSER_OVERVIEW_INITIAL',JSON.stringify(before));
  for(let i=1;i<=2;i++){const old=before.at;before=await until(async()=>{const x=await overviewSnap();return x.at>old&&x.rows.length===25&&!x.busy&&x},'automatic overview '+i,85000);assert.equal(before.symbol,'BTCUSDT');assert.ok(before.rows.every(r=>r.status&&r.status!=='—'));console.log('BROWSER_OVERVIEW_AUTO_'+i,JSON.stringify(before))}
  const minuteTest=async symbol=>{const a=await until(async()=>{const s=await overviewSnap();return s.symbol===symbol&&!s.busy&&s.frames.length>=7&&s.timer?.includes('следующая проверка через')&&s},symbol+' minutes',40000);await sleep(2200);const b=await overviewSnap();console.log('BROWSER_MINUTES_TIMER',JSON.stringify({symbol,frames:a.frames,timerA:a.timer,timerB:b.timer,live:b.live}));assert.ok(a.frames.some(x=>x.startsWith('1M'))&&a.frames.some(x=>x.startsWith('3M')));assert.notEqual(a.timer,b.timer);};
  await minuteTest('BTCUSDT');
  const sync=await until(async()=>{const x=await snap();return x.rightPrice===x.big&&x.rightSymbol===x.symbol&&x.rightSource==='BINGX_WS'&&x.rightTimer===x.smartTimer&&x},'right LIVE/timer',20000);console.log('BROWSER_RIGHT_SYNC',JSON.stringify(sync));
  const microSnap=()=>ev("(()=>{const e=document.querySelector('#bookStatus');return {symbol:e.dataset.symbol,book:Number(e.dataset.bookCount),trade:Number(e.dataset.tradeCount),bookFresh:e.dataset.bookFresh,tradeFresh:e.dataset.tradeFresh,status:e.textContent,flow:document.querySelector('#bookJoint').textContent,memory:document.querySelector('#memoryStatus').textContent}})()");
  const microEnable=()=>ev("(()=>{const e=document.querySelector('#memoryEnabled');if(!e.checked)e.click()})()");
  const microResults=[];
  async function checkMicro(symbol){if(Date.now()>=END-90000)return;let a=await microSnap(),b=a;const end=Date.now()+6500;while(Date.now()<end){await sleep(600);b=await microSnap();if(a.symbol===symbol&&b.symbol===symbol&&b.book>a.book&&b.trade>a.trade&&b.bookFresh==='true'&&b.tradeFresh==='true')break;if(a.symbol!==symbol&&b.symbol===symbol)a=b}const result={symbol,bookDelta:b.symbol===symbol?b.book-(a.symbol===symbol?a.book:0):0,tradeDelta:b.symbol===symbol?b.trade-(a.symbol===symbol?a.trade:0):0,status:b.status,flow:b.flow,memory:b.memory,verified:a.symbol===symbol&&b.symbol===symbol&&b.book>a.book&&b.trade>a.trade&&b.bookFresh==='true'&&b.tradeFresh==='true'};microResults.push(result);console.log('BROWSER_MICRO',JSON.stringify(result));}
  await microEnable();await checkMicro('BTCUSDT');
  const bt=await active('BTCUSDT');assert.equal(bt.big,bt.readout.split(' | ')[0].split(' · ')[1]);console.log('BROWSER_BTC',JSON.stringify({...bt,receivedFrames:frames.length}));const firstFrames=frames.length;await sleep(2500);const bt2=await active('BTCUSDT');assert.notEqual(bt.readout,bt2.readout,'countdown/readout changes');console.log('BROWSER_BTC_TICK',JSON.stringify({...bt2,receivedFrames:frames.length}));assert.ok(frames.length>firstFrames,'WS frame counter increases');const bt3=await until(async()=>{const s=await active('BTCUSDT');return s.readout.split(' | ')[0]!==bt.readout.split(' | ')[0]&&s.readout.split(' | ')[1]?.split(' · закрытие через ')[0]!==bt.readout.split(' | ')[1]?.split(' · закрытие через ')[0]&&s},'fresh quote timestamp',20000);assert.equal(bt3.big,bt3.readout.split(' | ')[0].split(' · ')[1]);console.log('BROWSER_BTC_QUOTE_UPDATE',JSON.stringify(bt3));
  // Both colors from actual live ticks without navigation or F5.
  const up=await until(async()=>{const s=await snap();return s.status==='LIVE · BingX WS'&&s.color==='big green'&&s},'actual rising tick',20000);
  assert.equal(up.computedColor,'rgb(102, 220, 176)');console.log('BROWSER_COLOR_UP',JSON.stringify(up));
  const down=await until(async()=>{const s=await snap();return s.status==='LIVE · BingX WS'&&s.color==='big red'&&s},'actual falling tick',20000);
  assert.equal(down.computedColor,'rgb(255, 132, 147)');console.log('BROWSER_COLOR_DOWN',JSON.stringify(down));
  const select=async s=>ev("Array.from(document.querySelectorAll('#markets button')).find(b=>b.children[0]?.textContent==="+JSON.stringify(s)+").click()");
  await select('ETHUSDT');const ethReset=await snap();assert.equal(ethReset.color,'big');assert.ok(ethReset.big==='—'||ethReset.big!==down.big);console.log('BROWSER_ETH_RESET',JSON.stringify(ethReset));const eth=await active('ETHUSDT');console.log('BROWSER_ETH',JSON.stringify(eth));assert.notEqual(eth.closed,bt.closed);await checkMicro('ETHUSDT');if(Date.now()<END-90000){await select('ALGOUSDT');try{await active('ALGOUSDT')}catch{}await checkMicro('ALGOUSDT')}
  await select('BTCUSDT');const btcReset=await snap();assert.equal(btcReset.color,'big');console.log('BROWSER_BTC_RESET',JSON.stringify(btcReset));const back=await active('BTCUSDT');console.log('BROWSER_BTC_RETURN',JSON.stringify(back));assert.notEqual(back.closed,eth.closed);await checkMicro('BTCUSDT');
  // Expand in the same open tab, ALGO first. Record independent price and bar
  // receipt counters, not a changing countdown alone. No reload in this loop.
  const markets='ALGO XRP SOL BNB DOGE HYPE 1000SHIB ZEC 1000PEPE ADA LINK SUI AVAX TRX XAUT ETH BTC'.split(' ').map(x=>x+'USDT');
  const results=[];
  const counters=s=>({price:Number(s.diagnostic.match(/ · price (\d+)/)?.[1]??0),bar:Number(s.diagnostic.match(/ · bar (\d+)/)?.[1]??0)});
  for(const symbol of markets){
   if(Date.now()>=END-90000)break;await select(symbol);
   const reset=await snap();
   try{
    assert.equal(reset.symbol,symbol);assert.equal(reset.color,'big');
    const first=await until(async()=>{const s=await snap();return s.symbol===symbol&&s.hidden===false&&s.status==='LIVE · BingX WS'&&counters(s).price>0&&counters(s).bar>0&&s},symbol+' initial WS',20000);
    const start=counters(first);
    const next=await until(async()=>{const s=await snap(),n=counters(s);return s.symbol===symbol&&s.status==='LIVE · BingX WS'&&n.price>start.price&&n.bar>start.bar&&s.readout!==first.readout&&s},symbol+' new price AND bar packets',22000);
    const result={symbol,mode:'WS',first,next,priceDelta:counters(next).price-start.price,barDelta:counters(next).bar-start.bar};results.push(result);console.log('BROWSER_CORE_LIVE',JSON.stringify(result));
   }catch(e){const last=await snap(),result={symbol,mode:last.status?.includes('REST')?'REST':last.status==='LIVE · BingX WS'?'WS_NO_SECOND_SAMPLE':'UNAVAILABLE',last,reason:String(e.message).slice(0,1300)};results.push(result);console.log('BROWSER_CORE_LIVE',JSON.stringify(result))}
   await checkMicro(symbol);
  }
  console.log('BROWSER_CORE_TOTAL',JSON.stringify({tested:results.length,ws:results.filter(x=>x.mode==='WS').length,origin:await ev('location.href'),other:results.filter(x=>x.mode!=='WS').map(x=>({symbol:x.symbol,mode:x.mode,reason:x.reason}))}));
  // Eight exact TradFi contracts, same permanent page, no F5.
  const extras=['XAU','XAG','GOOGL','MRNA','NVDA','AMD','MSFT','CSCO'],tfResults=[];
  for(const symbol of extras){if(Date.now()>=END-90000)break;await select(symbol);const reset=await snap();let result={symbol};
   try{assert.equal(reset.symbol,symbol);assert.equal(reset.color,'big');
    const first=await until(async()=>{const s=await snap();return s.symbol===symbol&&s.hidden===false&&s.status==='LIVE · BingX WS'&&counters(s).price>0&&counters(s).bar>0&&s},symbol+' initial WS',25000);
    const start=counters(first),next=await until(async()=>{const s=await snap(),n=counters(s);return s.symbol===symbol&&s.status==='LIVE · BingX WS'&&n.price>start.price&&n.bar>start.bar&&s.readout!==first.readout&&s},symbol+' fresh WS price and bar',25000);
    result={symbol,mode:'WS',first,next,priceDelta:counters(next).price-start.price,barDelta:counters(next).bar-start.bar};
   }catch(e){const last=await snap();result={symbol,mode:last.status?.includes('REST')?'REST':last.status?.includes('РЫНОК ЗАКРЫТ')?'MARKET_CLOSED':'UNAVAILABLE',last,reason:String(e.message).slice(0,1200)}}
   tfResults.push(result);console.log('BROWSER_TRADFI_LIVE',JSON.stringify(result));await checkMicro(symbol);
  }
  console.log('BROWSER_TRADFI_TOTAL',JSON.stringify({tested:tfResults.length,ws:tfResults.filter(x=>x.mode==='WS').length,origin:await ev('location.href'),other:tfResults.filter(x=>x.mode!=='WS').map(x=>({symbol:x.symbol,mode:x.mode,reason:x.reason}))}));
  console.log('BROWSER_MICRO_TOTAL',JSON.stringify({tested:[...new Set(microResults.map(x=>x.symbol))],verified:[...new Set(microResults.filter(x=>x.verified).map(x=>x.symbol))],results:microResults}));
  if(Date.now()>=END-90000){await ev("document.querySelector('#bookEnabled').checked&&document.querySelector('#bookEnabled').click()");return}
  // Read actual IndexedDB data, verify reload persists and inspect the actual JSON export Blob.
  const memoryRead=()=>ev("import('./bingx-desktop-micro.mjs').then(m=>m.createLocalMicroMemory().read()).then(rows=>rows.map(r=>({key:r.key,symbol:r.symbol,at:r.at,source:r.source,bookAt:r.book.receivedAt,priceAt:r.priceAt})))");
  const saved=await memoryRead();console.log('BROWSER_MEMORY_BEFORE_RELOAD',JSON.stringify({count:saved.length,symbols:[...new Set(saved.map(x=>x.symbol))]}));assert.ok(saved.every(x=>x.key.startsWith(x.symbol+'|')&&x.source==='BINGX_WS_LIMITED_BOOK_AND_RECEIVED_TRADES'&&Math.abs(x.bookAt-x.priceAt)<=10000));
  await ev("document.querySelector('#bookEnabled').checked&&document.querySelector('#bookEnabled').click()");await cdp('Page.reload',{ignoreCache:true});await until(async()=>await ev("!!document.querySelector('#memoryExport')"),'memory reload');const after=await memoryRead();assert.ok(saved.every(x=>after.some(y=>y.key===x.key)));const exported=await ev("new Promise(resolve=>{const original=URL.createObjectURL;URL.createObjectURL=function(b){b.text().then(x=>{URL.createObjectURL=original;const j=JSON.parse(x);resolve({scope:j.scope,count:j.rows.length,keys:j.rows.map(r=>r.key)})});return original.call(URL,b)};document.querySelector('#memoryExport').click();setTimeout(()=>resolve(null),5000)})");assert.ok(exported&&exported.scope==='BINGX_BROWSER_MICRO_SNAPSHOTS'&&exported.count===after.length);console.log('BROWSER_MEMORY_RELOAD_EXPORT',JSON.stringify({before:saved.length,after:after.length,exported:exported.count,nonempty:after.length>0}));
  await select('XAU');await minuteTest('XAU');
  await select('BTCUSDT');await active('BTCUSDT');
  // Close actual native exchange socket, leave internet/REST available.
  await ev("window.__testSockets.filter(w=>w.readyState===1).forEach(w=>w.close(1000,'test interruption'))");
  const backup=await until(async()=>{const s=await snap();return s.status==='LIVE · BingX REST (5 сек) · резерв'&&s.hidden===false&&s},'explicit REST backup',15000);
  console.log('BROWSER_REST_BACKUP',JSON.stringify(backup));
  const wsAgain=await active('BTCUSDT');console.log('BROWSER_WS_AFTER_BACKUP',JSON.stringify(wsAgain));
  await cdp('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});const offline=await until(async()=>{const s=await snap();return s.status==='LIVE недоступен'&&s.hidden===false&&s.readout.includes('Живая цена · —')&&s},'offline');assert.equal(offline.closed,wsAgain.closed);assert.equal(offline.color,'big');console.log('BROWSER_OFFLINE',JSON.stringify(offline));
  await cdp('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});const recovered=await active('BTCUSDT');console.log('BROWSER_RECOVERED',JSON.stringify({...recovered,receivedFrames:frames.length,handshakes,sentFrames:sent.length,errors}));assert.ok(frames.length>0&&recovered.status==='LIVE · BingX WS');
 }finally{ws?.close();proc.kill();server.close();await rm(profile,{recursive:true,force:true}).catch(()=>{})}
});
