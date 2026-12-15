// Display-only quote overlay. The saved paper ledger remains authoritative.
// No signal, order, notification, persistence or execution calls.
import {LIVE_WS,parseLiveMessage,freshLive} from './desktop-live.mjs';
import {MEMORY_SYMBOLS} from './memory-universe.mjs';
import {usd,number,elapsedText} from './mobile-brain-view.mjs';
const finite=Number.isFinite,MAX_SNAPSHOT=180000,MAX_QUOTE=12000,MAX_OPEN=MEMORY_SYMBOLS.length;
const validPosition=p=>p&&typeof p.id==='string'&&MEMORY_SYMBOLS.includes(p.symbol)&&[1,-1].includes(p.d)&&finite(p.entryAt)&&finite(p.entryPrice)&&p.entryPrice>0&&finite(p.notional)&&p.notional>0&&finite(p.cost)&&p.cost>=0;
export function paperSnapshot(data,now){
 const p=data?.unifiedPilot,at=data?.completedAt;
 if(p?.policy!=='weex-unified-paper-347-v1'||p.notTrade!==true||p.ordersSent!==0||p.initial!==250||!finite(p.balanceBeforeFunding)||!Array.isArray(p.positions)||p.positions.length>MAX_OPEN||!p.positions.every(validPosition)||new Set(p.positions.map(x=>x.id)).size!==p.positions.length)return null;
 return {p,at,fresh:data.state==='FRESH'&&finite(at)&&at<=now+1000&&now-at<=MAX_SNAPSHOT};
}
function validQuote(q,p,now){return q?.symbol===p.symbol&&['WS','REST'].includes(q.source)&&finite(q.price)&&q.price>0&&finite(q.at)&&q.at>=p.entryAt&&q.at<=now+2000&&now-q.at<=MAX_QUOTE;}
export function livePaperView(data,quotes,now){
 const s=paperSnapshot(data,now);if(!s)return {state:'NO_DATA',positions:[],net:null,equity:null,liveCount:0,total:0};
 const {p,fresh}=s;
 const positions=p.positions.map(x=>{
  const q=quotes.get(x.symbol),live=fresh&&validQuote(q,x,now),price=live?q.price:x.mark;
  const net=live?x.notional*(x.d*(price/x.entryPrice-1)-x.cost/10000):x.markNetBeforeFunding;
  const level=live&&finite(x.stop)&&finite(x.target)?x.d*(price-x.stop)<=0?'SL':x.d*(price-x.target)>=0?'TP':null:null;
  return {id:x.id,symbol:x.symbol,price,net,netPct:finite(net)?100*net/x.notional:null,source:live?q.source:'SNAPSHOT',at:live?q.at:s.at,elapsed:fresh&&now>=x.entryAt?Math.floor((now-x.entryAt)/1000):null,level};
 });
 const total=positions.length,liveCount=positions.filter(x=>x.source!=='SNAPSHOT').length;
 const all=fresh&&total>0&&liveCount===total&&positions.every(x=>finite(x.net));
 const net=all?positions.reduce((n,x)=>n+x.net,0):p.positions.every(x=>finite(x.markNetBeforeFunding))?p.positions.reduce((n,x)=>n+x.markNetBeforeFunding,0):null;
 return {state:!fresh?'STALE_SNAPSHOT':!total?'NO_POSITIONS':all?'LIVE':liveCount?'PARTIAL':'SNAPSHOT',positions,net,equity:all?p.balanceBeforeFunding+net:p.equityBeforeFunding,liveCount,total};
}
// One portfolio socket, subscribed only to open instruments. REST fallback
// reuses the existing read-only chart endpoint. Epoch guards reject late data.
export function createPaperLiveFeed({paint=()=>{},clock=Date.now,Socket=globalThis.WebSocket,fetchImpl=globalThis.fetch}={}){
 let data=null,enabled=false,socket=null,key='',epoch=0,retryAt=0,openedAt=0,lastWs=0;
 const quotes=new Map(),wsAt=new Map(),pollAt=new Map(),busy=new Map();
 function stop(){
  epoch++;key='';quotes.clear();wsAt.clear();pollAt.clear();lastWs=0;retryAt=0;
  for(const ctl of busy.values())ctl.abort();busy.clear();
  const old=socket;socket=null;if(old){old.onopen=old.onmessage=old.onclose=old.onerror=null;try{old.close();}catch{}}
 }
 function dropSocket(now){
  const old=socket;socket=null;if(old){old.onopen=old.onmessage=old.onclose=old.onerror=null;try{old.close();}catch{}}
  retryAt=now+15000;
 }
 function symbols(now){const s=paperSnapshot(data,now);return enabled&&s?.fresh?[...new Set(s.p.positions.map(x=>x.symbol))].sort():[];}
 function put(symbol,bar,source,now){
  if(!freshLive(bar,'1m',now)||bar.source!==source||!finite(bar.close)||bar.close<=0)return;
  const old=quotes.get(symbol);if(old&&bar.at<old.at)return;
  quotes.set(symbol,{symbol,price:bar.close,at:bar.at,source});
 }
 function open(ss,now){
  if(socket||now<retryAt||typeof Socket!=='function')return;
  retryAt=now+15000;const gen=epoch;
  try{
   const ws=new Socket(LIVE_WS);socket=ws;openedAt=now;lastWs=0;
   ws.onopen=()=>{if(socket!==ws||epoch!==gen)return;try{ws.send(JSON.stringify({method:'SUBSCRIBE',params:ss.map(s=>s+'@kline_1m_LAST_PRICE'),id:355}));}catch{dropSocket(clock());}};
   ws.onmessage=e=>{if(socket!==ws||epoch!==gen||typeof e.data!=='string'||e.data.length>100000)return;try{
    const m=JSON.parse(e.data);if(m.event==='ping'||m.type==='ping'){ws.send(JSON.stringify({method:'PONG',id:1}));return;}
    if(!ss.includes(m.s))return;const at=clock(),v=parseLiveMessage(m,m.s,'1m',at);
    if(v){lastWs=at;wsAt.set(m.s,at);put(m.s,v,'WS',at);paint(livePaperView(data,quotes,at));}
   }catch{}};
   ws.onerror=ws.onclose=()=>{if(socket===ws&&epoch===gen)dropSocket(clock());};
  }catch{socket=null;}
 }
 async function fallback(symbol,now){
  if(busy.size>=4||busy.has(symbol)||now-(pollAt.get(symbol)??-Infinity)<5000||now-(wsAt.get(symbol)??-Infinity)<MAX_QUOTE)return;
  const gen=epoch,ctl=new AbortController();busy.set(symbol,ctl);pollAt.set(symbol,now);
  const timeout=setTimeout(()=>ctl.abort(),7000);
  try{
   const r=await fetchImpl('/api/desktop-chart?live=1&symbol='+encodeURIComponent(symbol)+'&interval=1m',{cache:'no-store',signal:ctl.signal});
   if(!r.ok||gen!==epoch||ctl.signal.aborted)return;
   const d=await r.json();const at=clock();
   if(gen===epoch&&!ctl.signal.aborted&&d.symbol===symbol&&d.interval==='1m'&&d.available===true&&d.notTrade===true&&d.ordersSent===0&&at-(wsAt.get(symbol)??-Infinity)>=MAX_QUOTE){
    put(symbol,d.live,'REST',at);paint(livePaperView(data,quotes,at));
   }
  }catch{}finally{clearTimeout(timeout);if(busy.get(symbol)===ctl)busy.delete(symbol);}
 }
 function tick(){
  const now=clock(),ss=symbols(now),next=ss.join(',');
  if(next!==key){stop();key=next;}
  if(ss.length){if(socket&&now-(lastWs||openedAt)>25000)dropSocket(now);open(ss,now);for(const s of ss)void fallback(s,now);}
  paint(livePaperView(data,quotes,now));
 }
 return {tick,setSnapshot(next){data=next;tick();},setEnabled(value){enabled=!!value;tick();},stop(){enabled=false;stop();paint(livePaperView(data,quotes,clock()));}};
}
const money=n=>finite(n)?(n>0?'+':'')+usd(n):'—';
const tone=n=>!finite(n)?'muted':n>0?'green':n<0?'red':'muted';
const stamp=t=>finite(t)?new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(t):'—';
// Small in-place UI updates: preserve open details, scroll and chart selection.
export function paintPaperLive(root,v){
 if(!root)return;
 const by=new Map(v.positions.map(x=>[x.id,x]));
 for(const n of root.querySelectorAll('[data-paper-live-role]')){
  const role=n.dataset.paperLiveRole,x=by.get(n.closest('[data-paper-live-id]')?.dataset.paperLiveId);
  let value='—',cls=null;
  if(role==='status'){value=v.state==='LIVE'?'LIVE '+v.liveCount+'/'+v.total+' · оценка до funding':v.state==='PARTIAL'?'LIVE '+v.liveCount+'/'+v.total+' · общий PnL по снимку':v.state==='STALE_SNAPSHOT'?'Серверный снимок устарел':v.state==='NO_POSITIONS'?'Нет открытых позиций':v.state==='NO_DATA'?'Нет подтверждённого портфеля':'LIVE недоступен · серверный снимок';}
  else if(role==='equity')value=usd(v.equity)+(v.state==='LIVE'?' · LIVE':' · снимок');
  else if(role==='total'){value=money(v.net)+(v.state==='LIVE'?' · LIVE':' · снимок');cls=tone(v.net);}
  else if(x){
   if(role==='price')value=number(x.price);
   if(role==='pnl'){value=money(x.net);cls=tone(x.net);}
   if(role==='return'){value=finite(x.netPct)?(x.netPct>0?'+':'')+x.netPct.toFixed(2)+'%':'—';cls=tone(x.netPct);}
   if(role==='elapsed')value=elapsedText(x.elapsed);
   if(role==='source')value=(x.source==='WS'?'LIVE · WebSocket':x.source==='REST'?'REST · снимок':'Серверный снимок')+' · '+stamp(x.at)+(x.level?' · цена за '+x.level+'; ждём серверное исполнение':'');
  }
  if(n.textContent!==value)n.textContent=value;
  if(cls){n.classList.remove('green','red','muted');n.classList.add(cls);}
 }
}
export function liveRole(node,role){node.dataset.paperLiveRole=role;return node;}
