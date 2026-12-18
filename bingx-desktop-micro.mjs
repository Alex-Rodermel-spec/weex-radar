// Read-only browser observation. No REST polling, server writes or trading.
import {liveContract} from './bingx-live-symbols.mjs';
import {BINGX_WS,decodeBingxFrame} from './bingx-desktop-live.mjs';
const number=x=>typeof x==='number'||typeof x==='string'&&x.trim()?Number(x):NaN;
const pos=x=>Number.isFinite(x)&&x>0;
const fresh=(t,now,ms=10000)=>Number.isSafeInteger(t)&&t<=now+1000&&now-t<=ms;
export function parseMicro(m,s,now){
 const contract=liveContract(s);if(!contract||m?.code!==undefined&&m.code!==0)return null;
 if(m?.dataType===contract+'@depth20@500ms'){
  const d=m.data;if(!d||d.s&&d.s!==contract||m.s&&m.s!==contract)return null;
  const levels=(v,desc)=>{if(!Array.isArray(v)||!v.length||v.length>20)return null;const p=v.map(x=>Array.isArray(x)?[number(x[0]),number(x[1])]:[]);if(p.some(x=>!pos(x[0])||!pos(x[1]))||new Set(p.map(x=>x[0])).size!==p.length)return null;return p.sort((a,b)=>desc?b[0]-a[0]:a[0]-b[0])};
  const bids=levels(d.bids,true),asks=levels(d.asks,false);if(!bids||!asks||bids[0][0]>=asks[0][0])return null;
  const exchangeAt=d.T==null?null:number(d.T);if(exchangeAt!==null&&!fresh(exchangeAt,now))return null;
  const bid=bids[0][0],ask=asks[0][0],mid=(bid+ask)/2,band=.001*mid;
  const covered=bids.at(-1)[0]<=mid-band&&asks.at(-1)[0]>=mid+band;
  const sum=a=>a.filter(x=>Math.abs(x[0]-mid)<=band).reduce((n,x)=>n+x[0]*x[1],0),b=sum(bids),a=sum(asks);
  return {kind:'book',symbol:s,contract,receivedAt:now,exchangeAt,bid,ask,spreadBps:10000*(ask-bid)/mid,bids,asks,covered,bidShare:covered&&b+a>0?b/(b+a):null};
 }
 if(m?.dataType===contract+'@trade'){
  const data=Array.isArray(m.data)?m.data:[m.data];if(!data.length||data.length>500)return null;
  const trades=data.map(d=>{const at=number(d?.T),price=number(d?.p),qty=number(d?.q),id=typeof d?.t==='string'?d.t:typeof d?.t==='number'&&Number.isSafeInteger(d.t)?String(d.t):null;return d?.s===contract&&fresh(at,now,60000)&&pos(price)&&pos(qty)&&typeof d.m==='boolean'?{id,at,price,qty,buyerMaker:d.m}:null});
  if(trades.some(x=>!x))return null;return {kind:'trades',symbol:s,contract,trades,receivedAt:now};
 }
 return null;
}
export function createMicroStream({makeSocket=url=>new WebSocket(url),clock=Date.now,decode=decodeBingxFrame}={}){
 let generation=0,ws=null,symbol=null,book=null,trades=[],seen=new Set(),stage='OFF',reason=null,bookCount=0,tradeCount=0,startedAt=0,lastTradeReceipt=0,overflowAt=0,requests=new Map();
 function stop(){generation++;const old=ws;ws=null;symbol=null;book=null;trades=[];seen=new Set();stage='OFF';reason=null;bookCount=tradeCount=startedAt=lastTradeReceipt=overflowAt=0;requests=new Map();if(old)try{old.close()}catch{}}
 function start(s,{depth=true}={}){stop();const contract=liveContract(s);if(!contract)return;symbol=s;startedAt=clock();stage='CONNECTING';const id=generation;let socket;try{socket=makeSocket(BINGX_WS)}catch(e){stage='FAILED';reason=String(e?.message??e);return}ws=socket;socket.binaryType='arraybuffer';
  const current=()=>id===generation&&ws===socket;
  const fail=r=>{if(!current())return;ws=null;book=null;trades=[];seen.clear();stage='FAILED';reason=r;try{socket.close()}catch{}};
  socket.onopen=()=>{if(!current())return;stage='SUBSCRIBING';try{for(const t of depth?['depth20@500ms','trade']:['trade']){const key='micro-'+id+'-'+t;requests.set(key,t);socket.send(JSON.stringify({id:key,reqType:'sub',dataType:contract+'@'+t}))}}catch{fail('SEND_FAILED')}};
  socket.onmessage=async e=>{try{if(!current())return;const raw=(await decode(e.data)).trim();if(!current())return;if(raw==='Ping'){socket.send('Pong');return}const m=JSON.parse(raw);if(m.code!==undefined&&m.code!==0){fail('SUBSCRIPTION_'+m.code);return}if(m.code===0&&m.id&&!m.data){stage='ACK';return}
   const now=clock(),v=parseMicro(m,s,now);if(!v)return;stage='DATA';
   if(v.kind==='book'){if(!book||v.exchangeAt===null||book.exchangeAt===null||v.exchangeAt>=book.exchangeAt){book=v;bookCount++}}
   else{lastTradeReceipt=now;for(const t of v.trades){const key=t.id===null?null:t.id;if(key!==null&&seen.has(key))continue;if(key!==null)seen.add(key);trades.push(t);tradeCount++}trades=trades.filter(t=>now-t.at<=60000);if(trades.length>5000){overflowAt=now;trades=trades.slice(-5000)}seen=new Set(trades.map(t=>t.id).filter(x=>x!==null))}
  }catch{fail('DECODE_OR_PARSE_FAILED')}};
  socket.onerror=()=>fail('SOCKET_ERROR');socket.onclose=e=>fail('CLOSE_'+(e?.code??'UNKNOWN'));
 }
 function snapshot(now=clock()){const b=book&&fresh(book.receivedAt,now)&& (book.exchangeAt===null||fresh(book.exchangeAt,now))?book:null;const list=trades.filter(t=>fresh(t.at,now,60000));const buy=list.filter(t=>!t.buyerMaker).reduce((n,t)=>n+t.qty,0),sell=list.filter(t=>t.buyerMaker).reduce((n,t)=>n+t.qty,0);const flow=list.length&&fresh(lastTradeReceipt,now,60000)?{buy,sell,count:list.length,buyShare:buy/(buy+sell),oldest:Math.min(...list.map(t=>t.at)),newest:Math.max(...list.map(t=>t.at)),receivedAt:lastTradeReceipt,truncated:overflowAt>now-60000,idsMissing:list.some(t=>t.id===null),completeHistory:false}:null;return {symbol,stage,reason,book:b,flow,bookCount,tradeCount,startedAt,connected:!!ws}}
 return {start,stop,snapshot};
}
export function synchronizedMicro({symbol,interval,now,chart,stream}){
 const b=stream?.book,f=stream?.flow,q=chart?.price,bar=chart?.bar;
 if(stream?.symbol!==symbol||chart?.symbol!==symbol||chart?.interval!==interval||b?.symbol!==symbol||!f||!q||!bar||!fresh(b.receivedAt,now)||!fresh(f.newest,now,10000)||!fresh(q.at,now)||!fresh(bar.at,now)||Math.max(b.receivedAt,f.newest,q.at,bar.at)-Math.min(b.receivedAt,f.newest,q.at,bar.at)>10000)return null;
 return {exchange:'BingX',symbol,interval,at:now,source:'BINGX_WS_LIMITED_BOOK_AND_RECEIVED_TRADES',chartSource:chart.source,price:q.price,priceAt:q.at,candle:{time:bar.time,at:bar.at,open:bar.open,high:bar.high,low:bar.low,close:bar.close,volume:bar.volume},book:{receivedAt:b.receivedAt,exchangeAt:b.exchangeAt,bid:b.bid,ask:b.ask,spreadBps:b.spreadBps,bidShare:b.bidShare,covered:b.covered,bids:b.bids,asks:b.asks},flow:{...f},notTrade:true};
}
export function createLocalMicroMemory({dbFactory=()=>globalThis.indexedDB,limit=10000,days=7}={}){
 let opening=null;
 const open=()=>opening??=new Promise((resolve,reject)=>{let r;try{r=dbFactory().open('bingx-301-micro-v1',1)}catch(e){reject(e);return}r.onupgradeneeded=()=>{const store=r.result.createObjectStore('snapshots',{keyPath:'key'});store.createIndex('at','at')};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('MEMORY_BLOCKED'))}).catch(e=>{opening=null;throw e});
 async function transaction(mode,work){const db=await open();return new Promise((resolve,reject)=>{const tx=db.transaction('snapshots',mode),store=tx.objectStore('snapshots');let output;tx.oncomplete=()=>resolve(output);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error??Error('MEMORY_ABORT'));try{work(store,v=>output=v)}catch(e){tx.abort();reject(e)}})}
 async function pruneAndSave(row,now=Date.now()){if(!row||row.exchange!=='BingX'||!liveContract(row.symbol)||!Number.isSafeInteger(row.at))throw Error('INVALID_SNAPSHOT');return transaction('readwrite',(s,done)=>{s.put({...row,key:row.symbol+'|'+row.interval+'|'+row.at});const idx=s.index('at'),q=idx.openCursor();q.onsuccess=()=>{const c=q.result;if(c&&c.value.at<now-days*86400000){c.delete();c.continue();return}const count=s.count();count.onsuccess=()=>{let excess=Math.max(0,count.result-limit);if(!excess){done(count.result);return}const trim=idx.openCursor();trim.onsuccess=()=>{const x=trim.result;if(x&&excess>0){x.delete();excess--;x.continue()}else done(Math.min(count.result,limit))}}}})}
 async function read(now=Date.now()){return transaction('readonly',(s,done)=>{const q=s.index('at').getAll();q.onsuccess=()=>done(q.result.filter(r=>r.at>=now-days*86400000).slice(-limit))})}
 return {save:pruneAndSave,read};
}
