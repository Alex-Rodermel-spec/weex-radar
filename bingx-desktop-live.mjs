// Display-only BingX public swap WS; never passed to trading analysis.
import {liveBar,preferLive,freshLive,LIVE_INTERVALS} from './desktop-live.mjs';
export const BINGX_WS='wss://open-api-swap.bingx.com/swap-market';
import {supportsLive} from './bingx-live-symbols.mjs';
export {supportsLive} from './bingx-live-symbols.mjs';
export function parseBingxLive(m,s,tf,now){
 if(!supportsLive(s))return null;
 const contract=s.replace(/USDT$/,'-USDT'),d=m?.data;
 if(m.code!==undefined&&m.code!==0)return null;
 if(m.dataType===contract+'@kline_'+tf){
  // Actual swap wire capture: top-level s, data array, T = candle OPEN time.
  // The documented object form is accepted separately. The array has no
  // exchange event timestamp: use local receipt time for display freshness only.
  let bar=null;
  if(Array.isArray(d)){
   if(m.s!==contract||d.length<1||d.length>20)return null;
   const dt=LIVE_INTERVALS[tf],start=Math.floor(now/dt)*dt;
   const matches=d.filter(k=>Number(k?.T)===start&&(!k.s||k.s===contract));
   if(matches.length!==1)return null;
   const k=matches[0];
   bar=liveBar({t:start,T:start+dt-1,o:k.o,h:k.h,l:k.l,c:k.c,v:k.v},tf,now,now,'BINGX_WS');
  }else if(d?.s===contract){
   const at=Number(d.E??m.ts??m.E??now);
   bar=liveBar(d.K,tf,now,at,'BINGX_WS');
  }
  return bar?{kind:'bar',bar}:null;
 }
 if(m.dataType===contract+'@lastPrice'&&d?.s===contract){
  // BingX public reference documents T; accept E event timestamps as well.
  const at=Number(d.T??d.E),price=Number(d.c);
  if(Number.isSafeInteger(at)&&at<=now+2000&&now-at<=15000&&Number.isFinite(price)&&price>0)return {kind:'price',at,price};
 }
 return null;
}
export async function decodeBingxFrame(data){
 if(typeof data==='string')return data;
 const bytes=data instanceof Blob?data:new Blob([data]);
 if(bytes.size>256000)throw Error('FRAME_TOO_LARGE');
 return new Response(bytes.stream().pipeThrough(new DecompressionStream('gzip'))).text();
}
export function createBingxLive({onUpdate,onStatus,makeSocket=url=>new WebSocket(url),clock=Date.now,decode=decodeBingxFrame}){
 let socket=null,generation=0,symbol=null,tf=null,bar=null,price=null,diagnostic={stage:'IDLE',opened:false,sent:0,acks:0,frames:0,accepted:0,priceUpdates:0,barUpdates:0,reason:null};
 function stop(){generation++;diagnostic={stage:'IDLE',opened:false,sent:0,acks:0,frames:0,accepted:0,priceUpdates:0,barUpdates:0,reason:null};const old=socket;socket=null;bar=price=null;symbol=tf=null;if(old)try{old.close()}catch{}}
 function start(s,i){stop();if(!supportsLive(s)||!LIVE_INTERVALS[i])return;symbol=s;tf=i;const id=generation;diagnostic.stage='CONNECTING';
  let ws;try{ws=makeSocket(BINGX_WS)}catch(e){diagnostic.stage='FAILED';diagnostic.reason='CONSTRUCTOR '+String(e?.name??'Error')+': '+String(e?.message||e).slice(0,400);onStatus('LIVE недоступен');return}
  socket=ws;ws.binaryType='arraybuffer';const current=()=>id===generation&&socket===ws;
  const fail=(reason='SOCKET_ERROR')=>{if(!current())return;diagnostic.stage='FAILED';diagnostic.reason=typeof reason==='string'?reason:'SOCKET_ERROR';socket=null;bar=price=null;try{ws.close()}catch{}onStatus('LIVE недоступен');onUpdate(null,null)};
  ws.onopen=()=>{if(!current())return;diagnostic.opened=true;diagnostic.stage='SUBSCRIBING';const c=s.replace(/USDT$/,'-USDT');try{for(const t of ['kline_'+i,'lastPrice']){ws.send(JSON.stringify({id:globalThis.crypto?.randomUUID?.()??('desktop-'+id+'-'+t),reqType:'sub',dataType:c+'@'+t}));diagnostic.sent++}}catch{fail('SEND_FAILED')}};
  ws.onmessage=async e=>{try{if(!current())return;diagnostic.frames++;const raw=(await decode(e.data)).trim();if(!current())return;if(raw==='Ping'){ws.send('Pong');return}const message=JSON.parse(raw);if(message.code!==undefined&&message.code!==0){fail('SUBSCRIPTION_'+message.code);return}if(message.code===0&&message.id&&!message.data){diagnostic.acks++;diagnostic.stage='ACK';return}const v=parseBingxLive(message,s,i,clock());if(!v){diagnostic.stage='PACKET_UNMATCHED';return}diagnostic.accepted++;diagnostic.stage='DATA';
    if(v.kind==='bar'){const next=preferLive(bar,v.bar);if(next!==bar){bar=next;diagnostic.barUpdates++}}else if(!price||v.at>=price.at){price=v;diagnostic.priceUpdates++}onUpdate(bar,price);
   }catch{fail('DECODE_OR_PARSE_FAILED')}};
  ws.onerror=()=>fail(diagnostic.opened?'AFTER_OPEN_ERROR':'HANDSHAKE_ERROR');ws.onclose=e=>fail('CLOSE_'+(e?.code??'UNKNOWN'));
 }
 function snapshot(){const now=clock();return {bar:freshLive(bar,tf,now)?bar:null,price:price&&now-price.at<=15000&&price.at<=now+2000?price:null,connected:!!socket,symbol,tf,diagnostic:{...diagnostic}}}
 return {start,stop,snapshot};
}

// Display-only tick comparison. Equal quotes retain the last color; never flash.
export function quoteTint(previous,symbol,source,quote){
 if(!quote||!Number.isFinite(quote.price)||quote.price<=0||!Number.isSafeInteger(quote.at))return null;
 const same=previous?.symbol===symbol&&previous?.source===source;
 if(same&&quote.at<previous.at)return previous;
 const color=!same?'':quote.price>previous.price?'green':quote.price<previous.price?'red':previous.color;
 return {symbol,source,price:quote.price,at:quote.at,color};
}
