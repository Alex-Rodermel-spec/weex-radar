// Display-only BingX public swap WS; never passed to trading analysis.
import {liveBar,preferLive,freshLive,LIVE_INTERVALS} from './desktop-live.mjs';
export const BINGX_WS='wss://open-api-swap.bingx.com/swap-market';
export const supportsLive=s=>s==='BTCUSDT'||s==='ETHUSDT';
export function parseBingxLive(m,s,tf,now){
 if(!supportsLive(s))return null;
 const contract=s.replace(/USDT$/,'-USDT'),d=m?.data;
 if(d?.s!==contract||m.code!==undefined&&m.code!==0)return null;
 if(m.dataType===contract+'@kline_'+tf){
  const at=Number(d.E??m.ts??m.E??now),bar=liveBar(d.K,tf,now,at,'BINGX_WS');
  return bar?{kind:'bar',bar}:null;
 }
 if(m.dataType===contract+'@lastPrice'){
  // Swap lastPrice uses E (not the spot/trade timestamp T).
  const at=Number(d.E),price=Number(d.c);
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
 let socket=null,generation=0,symbol=null,tf=null,bar=null,price=null;
 function stop(){generation++;const old=socket;socket=null;bar=price=null;symbol=tf=null;if(old)try{old.close()}catch{}}
 function start(s,i){stop();if(!supportsLive(s)||!LIVE_INTERVALS[i])return;symbol=s;tf=i;const id=generation;
  let ws;try{ws=makeSocket(BINGX_WS)}catch{onStatus('LIVE недоступен');return}
  socket=ws;ws.binaryType='arraybuffer';const current=()=>id===generation&&socket===ws;
  const fail=()=>{if(!current())return;socket=null;bar=price=null;try{ws.close()}catch{}onStatus('LIVE недоступен');onUpdate(null,null)};
  ws.onopen=()=>{if(!current())return;const c=s.replace(/USDT$/,'-USDT');try{for(const t of ['kline_'+i,'lastPrice'])ws.send(JSON.stringify({id:globalThis.crypto?.randomUUID?.()??('desktop-'+id+'-'+t),reqType:'sub',dataType:c+'@'+t}))}catch{fail()}};
  ws.onmessage=async e=>{try{const raw=(await decode(e.data)).trim();if(!current())return;if(raw==='Ping'){ws.send('Pong');return}const message=JSON.parse(raw);if(message.code!==undefined&&message.code!==0){fail();return}const v=parseBingxLive(message,s,i,clock());if(!v)return;
    if(v.kind==='bar')bar=preferLive(bar,v.bar);else if(!price||v.at>=price.at)price=v;onUpdate(bar,price);
   }catch{fail()}};
  ws.onerror=fail;ws.onclose=fail;
 }
 function snapshot(){const now=clock();return {bar:freshLive(bar,tf,now)?bar:null,price:price&&now-price.at<=15000&&price.at<=now+2000?price:null,connected:!!socket,symbol,tf}}
 return {start,stop,snapshot};
}
