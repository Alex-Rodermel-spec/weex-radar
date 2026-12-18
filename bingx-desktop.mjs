import {displayRows,LIVE_INTERVALS,freshLive} from './desktop-live.mjs';
import {createBingxPaper} from './bingx-paper-scenario.mjs';
let paperStorage=null;try{paperStorage=globalThis.localStorage;}catch{}const paper=createBingxPaper(paperStorage);
import {entryCardState,entryPreview} from './bingx-entry-card.mjs';
import {priceMoves,signedPct,boardState,renderEntryCard,freshQuote,boardContext,boardEmpty,boardPlacement,readTerminal,recordTerminal,TERMINAL_KEY} from './bingx-entry-board.mjs';
import {createMicroStream,createLocalMicroMemory,synchronizedMicro} from './bingx-desktop-micro.mjs';
import {createBingxLive,supportsLive,quoteTint} from './bingx-desktop-live.mjs';
import {liveContract,tradfiSessionActive} from './bingx-live-symbols.mjs';
import {DESKTOP_TRADFI} from './bingx-desktop-markets.mjs';
import {bingxWatch,freshTradeSample,tradfiWatch,displayFrameState,holdMarketDirection,waitingForTradfi,TRADFI_COLLECTION_MS,overviewTimer} from './bingx-desktop-watch.mjs';
const $=id=>document.getElementById(id),api='/api/bingx-market-preview',symbols='BTC ETH XRP ALGO SOL BNB DOGE HYPE 1000SHIB ZEC 1000PEPE ADA LINK SUI AVAX TRX XAUT'.split(' ').map(s=>s+'USDT');
const intervals={'1m':1,'3m':3,'5m':5,'15m':15,'30m':30,'1h':60,'4h':240};
let selected='BTCUSDT',interval='5m',chartRows=null,rawStructure=null,structure=null,chartAt=0,liveValue=null,visibleCount=75,cursor=null,busy=false,seq=0,lastBrain=null,lastStatus=null,lastTradfi=null,chartSymbol=null,chartTF=null,liveKey=null,lastLiveConnect=0,lastClosedRetry=0,restLive=null,restGeneration=0,restBusy=false,lastRestPoll=0,restBackoffUntil=0,restError=null,priceTint=null;
let nextAutoCheckAt=Date.now()+60000,liveDisplay=null,brainReason='Ожидание расчёта';
const chartHint='Наведи курсор на свечу · колесо мыши для масштаба';
const emaLayers=[['ema9','#66dcb0'],['ema20','#eec980'],['ema50','#8eb9fa'],['ema200','#b69af7']];
const layers=new Set(['ema9','ema20','ema50','zigzag','triangle','wedge','fib','range','structure','levels','volume']);
const clock=t=>Number.isFinite(t)?new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(t):'—';
const stamp=t=>new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Berlin',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).format(t);
const fmt=x=>Number.isFinite(x)?new Intl.NumberFormat('ru-RU',{maximumSignificantDigits:9}).format(x):'—';
const pos=x=>Number.isFinite(x)&&x>0,marketButtons=new Map(),selectButtons=new Map();
const el=(tag,text,cls)=>{const a=document.createElement(tag);a.textContent=text;if(cls)a.className=cls;return a};
const msg=(id,t)=>{$(id).textContent=t};
const endpoint=async q=>{const r=await fetch(api+'?'+q,{cache:'no-store',signal:AbortSignal.timeout(22000)}),d=await r.json();if(!r.ok||d.exchange&&d.exchange!=='BingX')throw Error(d.error??'HTTP '+r.status);return d};
$('overlays').addEventListener('change',e=>{const k=e.target.dataset.layer;if(!k)return;if(e.target.checked)layers.add(k);else layers.delete(k);draw()});
for(const [key,min] of Object.entries(intervals)){const b=el('button',min<60?min+'M':min/60+'H');b.setAttribute('aria-pressed',String(key===interval));b.onclick=()=>{if(interval===key)return;interval=key;visibleCount=75;cursor=null;for(const x of $('tf').children)x.setAttribute('aria-pressed',String(x===b));refresh(false)};$('tf').append(b)}
for(const s of symbols){if(s==='BTCUSDT'||s==='XAUTUSDT')$('markets').append(el('div',s==='BTCUSDT'?'КРИПТОВАЛЮТЫ · 16':'МЕТАЛЛЫ · XAUT','market-group'));const b=el('button',''),name=el('span',s),tag=el('span','—','market-label muted');b.append(name,tag);marketButtons.set(s,tag);b.setAttribute('aria-pressed',String(s===selected));selectButtons.set(s,b);b.title='BingX · график и журнал '+s;b.onclick=()=>{if(s===selected)return;selected=s;visibleCount=75;for(const [key,btn] of selectButtons)btn.setAttribute('aria-pressed',String(key===s));refresh(false)};$('markets').append(b)}
function draw(){if(!chartRows)return;const rows=displayRows(chartRows.slice(-visibleCount),$('liveEnabled').checked&&!document.hidden?liveValue:null,interval,Date.now()),canvas=$('chart'),ctx=canvas.getContext('2d');if(!ctx)return;const w=Math.max(280,canvas.clientWidth),h=canvas.clientHeight||360,dpr=Math.min(devicePixelRatio||1,2);canvas.width=w*dpr;canvas.height=h*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);const left=10,right=85,top=15,bottom=28,pw=w-left-right,volumeH=layers.has('volume')?Math.max(28,Math.round(h*.16)):0,ph=h-top-bottom-volumeH;const levels=rows.flatMap(b=>[b.low,b.high,...emaLayers.filter(([k])=>layers.has(k)).map(([k])=>b[k])].filter(pos));let lo=Math.min(...levels),hi=Math.max(...levels);const pad=Math.max((hi-lo)*.08,hi*.00001);lo-=pad;hi+=pad;const y=p=>top+(hi-p)/(hi-lo)*ph,x=i=>left+(i+.5)*pw/rows.length;ctx.font='11px system-ui';for(let j=0;j<=4;j++){const yy=top+j*ph/4;ctx.strokeStyle='#2d4055';ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(w-right,yy);ctx.stroke();ctx.fillStyle='#9caec2';ctx.fillText(fmt(hi-j*(hi-lo)/4),w-right+5,yy+4)}const bw=Math.max(1,Math.min(10,pw/rows.length*.65));rows.forEach((b,i)=>{const xx=x(i);ctx.strokeStyle=ctx.fillStyle=b.close>=b.open?'#66dcb0':'#ff8493';ctx.beginPath();ctx.moveTo(xx,y(b.high));ctx.lineTo(xx,y(b.low));ctx.stroke();if(b.forming){ctx.save();ctx.globalAlpha=.55;ctx.fillRect(xx-bw/2,Math.min(y(b.open),y(b.close)),bw,Math.max(1,Math.abs(y(b.close)-y(b.open))));ctx.globalAlpha=1;ctx.strokeStyle='#eec980';ctx.setLineDash([2,2]);ctx.strokeRect(xx-bw/2-1,Math.min(y(b.open),y(b.close))-1,bw+2,Math.max(3,Math.abs(y(b.close)-y(b.open))+2));ctx.restore()}else ctx.fillRect(xx-bw/2,Math.min(y(b.open),y(b.close)),bw,Math.max(1,Math.abs(y(b.close)-y(b.open))))});for(const [key,color] of emaLayers){if(!layers.has(key))continue;ctx.strokeStyle=color;ctx.beginPath();let started=false;rows.forEach((b,i)=>{if(!pos(b[key]))return;if(started)ctx.lineTo(x(i),y(b[key]));else{ctx.moveTo(x(i),y(b[key]));started=true}});ctx.stroke()}
 const index=new Map(rows.map((b,i)=>[b.time,i]));
 const ix=t=>x((t-rows[0].time)/(intervals[interval]*60000));
 ctx.save();ctx.beginPath();ctx.rect(left,top,pw,ph);ctx.clip();
 if(layers.has('fib')&&structure?.fibonacci){const f=structure.fibonacci;const [lo,hi]=f.zone;ctx.fillStyle='#66dcb01a';ctx.fillRect(left,y(hi),pw,y(lo)-y(hi));ctx.setLineDash([3,5]);ctx.strokeStyle='#66dcb0';ctx.fillStyle='#66dcb0';ctx.font='10px system-ui';for(const [k,v] of Object.entries(f.levels)){if(v<Math.min(...levels)||v>Math.max(...levels))continue;ctx.beginPath();ctx.moveTo(left,y(v));ctx.lineTo(w-right,y(v));ctx.stroke();ctx.fillText('FIB '+(100*Number(k)).toFixed(1)+'%',left+3,y(v)-3)}}
 if(layers.has('range')&&structure?.range){const r=structure.range;ctx.fillStyle='#eec98018';ctx.strokeStyle='#eec980';ctx.setLineDash([4,4]);const xx=ix(r.start)-bw/2,ww=ix(r.end)-ix(r.start)+bw;ctx.fillRect(xx,y(r.high),ww,y(r.low)-y(r.high));ctx.strokeRect(xx,y(r.high),ww,y(r.low)-y(r.high))}
 if(layers.has('triangle')&&structure?.triangle){const t=structure.triangle;ctx.strokeStyle='#f0c879';ctx.setLineDash([6,4]);for(const k of ['upper','lower']){ctx.beginPath();ctx.moveTo(ix(t.start),y(t[k+'Start']));ctx.lineTo(ix(t.end),y(t[k+'End']));ctx.stroke()}}
 if(layers.has('wedge')&&structure?.wedge){const s=structure.wedge,t=s.break??s.pattern;if(t){const end=s.break?t.confirmedAt-intervals[interval]*60000:t.at-intervals[interval]*60000;ctx.strokeStyle=t.d===1?'#66dcb0':'#ff8493';ctx.setLineDash([3,3]);for(const k of ['upper','lower']){const slope=t[k+'Slope'],value=t[k];ctx.beginPath();ctx.moveTo(ix(t.start),y(value+slope*(t.start-t.at)));ctx.lineTo(ix(end),y(value+slope*(end-t.at)));ctx.stroke()}ctx.setLineDash([]);if(s.break&&index.has(end)){ctx.fillStyle=ctx.strokeStyle;ctx.fillText('WEDGE '+(t.d===1?'↑':'↓'),ix(end)-40,y(t.price)-12)}}}
 if(layers.has('zigzag')&&structure?.points){ctx.setLineDash([]);ctx.strokeStyle='#e5edf7';ctx.lineWidth=1.5;ctx.beginPath();structure.points.forEach((p,i)=>{if(i)ctx.lineTo(ix(p.time),y(p.price));else ctx.moveTo(ix(p.time),y(p.price))});ctx.stroke();for(const p of structure.points){if(!index.has(p.time))continue;ctx.fillStyle='#e5edf7';ctx.beginPath();ctx.arc(ix(p.time),y(p.price),3,0,Math.PI*2);ctx.fill()}}
 if(layers.has('levels')&&structure?.market){ctx.setLineDash([5,4]);for(const [k,col] of [['support','#66dcb0'],['resistance','#ff8493']]){const p=structure.market[k];if(!p)continue;const start=Math.max(left,ix(p.confirmedAt-intervals[interval]*60000));ctx.strokeStyle=col;ctx.beginPath();ctx.moveTo(start,y(p.price));ctx.lineTo(w-right,y(p.price));ctx.stroke();ctx.fillStyle=col;ctx.font='10px system-ui';ctx.fillText((k==='support'?'S ':'R ')+fmt(p.price),Math.max(left,w-right-92),Math.max(top+11,y(p.price)-4))}}
 if(layers.has('structure')&&structure?.market){ctx.setLineDash([]);ctx.font='10px system-ui';for(const p of structure.market.pivots){if(!index.has(p.time))continue;const xx=ix(p.time),yy=y(p.price);ctx.fillStyle='#d5e0ec';ctx.fillText(p.label,xx-7,Math.max(top+10,Math.min(top+ph-2,yy+(p.kind==='HIGH'?-7:13))));const t=p.confirmedAt-intervals[interval]*60000;if(index.has(t)){ctx.strokeStyle='#d5e0ec';ctx.beginPath();ctx.arc(ix(t),y(rows[index.get(t)].close),2.5,0,Math.PI*2);ctx.stroke()}}
 for(const b of structure.market.breaks){if(!index.has(b.time))continue;const xx=ix(b.time),yy=y(b.price),col=b.direction==='LONG'?'#66dcb0':'#ff8493';ctx.fillStyle=col;ctx.fillRect(xx-2,yy-2,4,4);ctx.fillText(b.type+(b.direction==='LONG'?' ↑':' ↓'),xx-10,Math.max(top+10,Math.min(top+ph-2,yy+(b.direction==='LONG'?-14:19))))}}
 ctx.restore();
 if(volumeH){const vmax=Math.max(0,...rows.map(b=>Number.isFinite(b.volume)&&b.volume>=0?b.volume:0));const base=top+ph+volumeH;ctx.strokeStyle='#2d4055';ctx.beginPath();ctx.moveTo(left,top+ph+2);ctx.lineTo(w-right,top+ph+2);ctx.stroke();if(vmax>0){rows.forEach((b,i)=>{if(!Number.isFinite(b.volume)||b.volume<0)return;const vh=b.volume/vmax*(volumeH-7);if(Number.isFinite(b.takerBuyVolume)&&Number.isFinite(b.takerSellVolume)&&b.volume>0){const bh=vh*b.takerBuyVolume/b.volume;ctx.fillStyle='#66dcb0';ctx.fillRect(x(i)-bw/2,base-bh,bw,bh);ctx.fillStyle='#ff8493';ctx.fillRect(x(i)-bw/2,base-vh,bw,vh-bh)}else{ctx.fillStyle='#8794a5';ctx.fillRect(x(i)-bw/2,base-vh,bw,vh)}});ctx.fillStyle='#9caec2';ctx.font='10px system-ui';ctx.fillText('VOL '+fmt(vmax),w-right+5,top+ph+13)}}
 ctx.fillStyle='#9caec2';ctx.fillText(intervals[interval]>=60?stamp(rows[0].time):clock(rows[0].time),left,h-7);ctx.fillText(intervals[interval]>=60?stamp(rows.at(-1).time):clock(rows.at(-1).time),w-right-(intervals[interval]>=60?90:55),h-7);
 if(cursor&&cursor.x>=left&&cursor.x<w-right&&cursor.y>=top&&cursor.y<=top+ph){const idx=Math.max(0,Math.min(rows.length-1,Math.floor((cursor.x-left)/pw*rows.length))),r=rows[idx];ctx.save();ctx.strokeStyle='#94abc7';ctx.setLineDash([4,4]);ctx.beginPath();ctx.moveTo(x(idx),top);ctx.lineTo(x(idx),top+ph);ctx.moveTo(left,cursor.y);ctx.lineTo(w-right,cursor.y);ctx.stroke();ctx.restore();$('ohlc').textContent=stamp(r.time)+(r.forming?' (LIVE · не закрыта)':' (открытие)')+' · O '+fmt(r.open)+' · H '+fmt(r.high)+' · L '+fmt(r.low)+' · C '+fmt(r.close)+' · V '+(Number.isFinite(r.volume)?fmt(r.volume):'—')+' · BUY/SELL '+(Number.isFinite(r.takerBuyVolume)&&Number.isFinite(r.takerSellVolume)?fmt(r.takerBuyVolume)+' / '+fmt(r.takerSellVolume):'—')+' · курсор '+fmt(hi-(cursor.y-top)/ph*(hi-lo))}else $('ohlc').textContent=chartHint
}
function selectStructure(){
 const a=rawStructure?.adaptive,adaptive=$('adaptive').checked&&a?.notTrade===true;
 structure=rawStructure?(adaptive?{...rawStructure,points:a.points,market:a}:rawStructure):null;
 if(!chartRows)return;
 const n=chartRows.filter(b=>Number.isFinite(b.takerBuyVolume)&&Number.isFinite(b.takerSellVolume)).length;
 $('structureStatus').textContent=(adaptive?'ATR ZigZag: ':'ZigZag: ')+(structure?.points?.length??0)+' экстремумов · пробоев '+(structure?.market?.breaks?.length??0)+' · структура '+(structure?.market?.bias??'—')+' · треугольник: '+(structure?.triangle?'есть':'нет')+' · клин: '+(structure?.wedge?.state==='BREAK_OBSERVED'?'пробой':structure?.wedge?.pattern?(structure.wedge.pattern.kind==='RISING_WEDGE'?'восходящий':'нисходящий'):(structure?.wedge?.state==='NO_PATTERN'?'нет':structure?.wedge?.state==='LATE_OR_OUTSIDE'?'поздно / вне фигуры':'нет данных'))+' · сжатие: '+(structure?.range?'есть':'нет')+' · FIB: '+(structure?.fibonacci?'38,2–61,8% ('+interval+')':'нет подтверждённого импульса')+' · BUY/SELL: '+n+'/'+chartRows.length+' · не сигнал';
}
$('adaptive').onchange=()=>{selectStructure();draw()};

function zoom(delta){if(!chartRows)return;visibleCount=Math.max(12,Math.min(chartRows.length,visibleCount+delta));cursor=null;draw()}
$('zoomIn').onclick=()=>zoom(-12);$('zoomOut').onclick=()=>zoom(12);$('zoomReset').onclick=()=>{visibleCount=75;cursor=null;draw()};
$('chart').addEventListener('wheel',e=>{if(!chartRows)return;e.preventDefault();zoom(e.deltaY<0?-8:8)},{passive:false});
$('chart').addEventListener('pointermove',e=>{const r=$('chart').getBoundingClientRect();cursor={x:e.clientX-r.left,y:e.clientY-r.top};draw()});$('chart').addEventListener('pointerleave',()=>{cursor=null;draw()});

const tradfiButtons=new Map(),isTradfi=s=>Object.hasOwn(DESKTOP_TRADFI,s);
$('markets').append(el('div','TRADFI · 8 · наблюдение','market-group'));
for(const s of Object.keys(DESKTOP_TRADFI)){
 const b=el('button',''),name=el('span',s),tag=el('span','НАБЛЮДЕНИЕ','market-label muted');
 b.append(name,tag);tradfiButtons.set(s,tag);selectButtons.set(s,b);b.setAttribute('aria-pressed','false');b.title=DESKTOP_TRADFI[s]+' · только наблюдение';
 b.onclick=()=>{if(s===selected)return;selected=s;visibleCount=75;for(const [key,btn] of selectButtons)btn.setAttribute('aria-pressed',String(key===s));refresh(false)};$('markets').append(b);
}
const liveClient=createBingxLive({onUpdate:()=>renderLive(),onStatus:()=>renderLive()});
function clearRestLive(){restGeneration++;restLive=null;restBusy=false;lastRestPoll=0;restError=null}
const liveAllowed=()=>supportsLive(selected)&&(!isTradfi(selected)||tradfiSessionActive(lastTradfi,selected,Date.now()));
function wsComplete(s){return !!(s.symbol===selected&&s.tf===interval&&s.bar&&s.price)}
function restSnapshot(now){
 const r=restLive;if(!r||r.symbol!==selected||r.interval!==interval||now-r.observedAt>15000||r.observedAt>now+2000||!freshLive(r.bar,interval,now)||now-r.price.at>15000||r.price.at>now+2000)return null;
 return {symbol:r.symbol,tf:r.interval,bar:r.bar,price:r.price,source:'BINGX_REST'};
}
async function pollRestLive(){
 const now=Date.now();if(restBusy||now<restBackoffUntil||now-lastRestPoll<5000||now-lastLiveConnect<4000||!liveKey||document.hidden||navigator.onLine===false||wsComplete(liveClient.snapshot()))return;
 const id=restGeneration,s=selected,tf=interval;restBusy=true;lastRestPoll=now;
 const current=()=>id===restGeneration&&s===selected&&tf===interval&&$('liveEnabled').checked&&!document.hidden&&navigator.onLine!==false;
 try{const r=await endpoint('mode=desktop-live&symbol='+encodeURIComponent(s)+'&interval='+tf);
  if(!current())return;
  if(r.exchange!=='BingX'||r.source!=='BINGX_REST'||r.symbol!==s||r.contract!==liveContract(s)||r.interval!==tf||r.notTrade!==true||r.signalPermission!==false||r.marketPush!==false||r.available!==true||!Number.isSafeInteger(r.observedAt)||!freshLive(r.bar,tf,Date.now())||!pos(r.price?.price)||!Number.isSafeInteger(r.price.at)||Date.now()-r.price.at>15000||r.price.at>Date.now()+2000)throw Error('INVALID_LIVE_SNAPSHOT');
  restLive=r;restError=null;
 }catch(e){if(current()){restLive=null;restError=String(e?.message??e);if(/100410|429|418/.test(restError))restBackoffUntil=Date.now()+30000}}finally{if(current()){restBusy=false;renderLive()}}
}
function resetPriceTint(){priceTint=null;const p=$('price');if(p.className!=='big')p.className='big'}
function renderLivePrice(price,enabled,source,closed){
 priceTint=enabled?quoteTint(priceTint,selected,source,price):null;
 const p=$('price'),value=fmt(enabled?priceTint?.price:closed),cls='big'+(priceTint?.color?' '+priceTint.color:'');
 if(p.textContent!==value)p.textContent=value;
 if(p.className!==cls)p.className=cls;
}
function renderLive(){
 const now=Date.now(),ws=liveClient.snapshot(),s=wsComplete(ws)?{...ws,source:'BINGX_WS'}:restSnapshot(now)??ws,enabled=$('liveEnabled').checked&&liveAllowed()&&!document.hidden&&globalThis.navigator?.onLine!==false;
 const valid=enabled&&s.symbol===selected&&s.tf===interval;
 const b=valid&&s.bar&&chartRows&&chartSymbol===selected&&chartTF===interval&&s.bar.time===chartAt?s.bar:null;
 liveValue=b;
 const price=valid&&s.price&&s.price.at<=now+1000&&now-s.price.at<=15000?s.price:null,seconds=b?Math.max(0,Math.ceil((b.time+LIVE_INTERVALS[interval]-now)/1000)):null;
 msg('liveStatus',!supportsLive(selected)?'LIVE · инструмент не поддержан':isTradfi(selected)&&!liveAllowed()?(lastTradfi?.marketState==='MARKET_CLOSED'?'РЫНОК ЗАКРЫТ · LIVE остановлен':'LIVE · ожидаем расписание'):!$('liveEnabled').checked||document.hidden?'LIVE выключен':b&&price?(s.source==='BINGX_REST'?'LIVE · BingX REST (5 сек) · резерв':'LIVE · BingX WS'):'LIVE недоступен');
 const closed=chartRows?.at(-1)?.close;msg('closedPrice',chartAt?fmt(closed)+' · '+clock(chartAt):'—');renderLivePrice(price,enabled,s.source??'BINGX_WS',closed);msg('priceTime',enabled?(price?'LIVE · '+clock(price.at):'LIVE · нет свежей цены'):'Закрытие · '+clock(chartAt||null));msg('wsDiagnostic','WS: '+ws.diagnostic.stage+' · open '+Number(ws.diagnostic.opened)+' · sub '+ws.diagnostic.sent+' · ack '+ws.diagnostic.acks+' · packets '+ws.diagnostic.frames+' · data '+ws.diagnostic.accepted+' · price '+ws.diagnostic.priceUpdates+' · bar '+ws.diagnostic.barUpdates+(ws.diagnostic.reason?' · '+ws.diagnostic.reason:'')+(restError?' · REST: '+restError:''));
 msg('liveReadout',(price?'Живая цена · '+fmt(price.price)+' · '+clock(price.at):'Живая цена · —')+' | '+(b?'Формируется · O '+fmt(b.open)+' H '+fmt(b.high)+' L '+fmt(b.low)+' C '+fmt(b.close)+' · закрытие через '+String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0'):'Формирующаяся свеча · —')+' | Последняя закрытая · '+(chartAt?clock(chartAt)+' · '+fmt(chartRows?.at(-1)?.close):'—'));
 liveDisplay={symbol:selected,interval,price,bar:b,source:valid?s.source??'BINGX_WS':null,status:$('liveStatus').textContent,readout:$('liveReadout').textContent};paintRightLive();paintEntryBoard();paintMoves();
 draw();
}
function syncLive(force=false){
 const key=$('liveEnabled').checked&&liveAllowed()&&!document.hidden?selected+'|'+interval:null;
 $('liveEnabled').disabled=!supportsLive(selected);
 if(force||key!==liveKey){resetPriceTint();liveClient.stop();clearRestLive();liveKey=key;liveValue=null;if(key){lastLiveConnect=Date.now();liveClient.start(selected,interval)}}
 renderLive();
}
function clearChart(reason='Загрузка '+selected+'…'){resetPriceTint();chartRows=null;rawStructure=null;structure=null;chartAt=0;cursor=null;liveValue=null;chartSymbol=null;chartTF=null;msg('chartLabel','BingX · '+selected+' · '+interval);msg('liveReadout','—');$('chart').hidden=true;$('chartEmpty').hidden=false;msg('chartStatus',reason);msg('chartEmpty',reason);msg('price','—');msg('closedPrice','—');msg('priceTime','—');msg('structureStatus','Нет подтверждённых данных структуры');msg('ohlc',chartHint);paintMoves();paintEntryBoard()}
function showChart(d){
 const rows=d.chart,duration=intervals[interval]*60000;
 if(d.exchange!=='BingX'||d.symbol!==selected||d.interval!==interval||d.available!==true||d.notTrade!==true||!Array.isArray(rows)||rows.length<10||rows.length>300||!Number.isSafeInteger(d.candleCloseTime)||Date.now()-d.candleCloseTime>duration+60000||d.candleCloseTime>Date.now()+1000||!rows.every((b,i)=>[b.open,b.high,b.low,b.close].every(pos)&&Number.isSafeInteger(b.time)&&(!i||b.time===rows[i-1].time+duration)))throw Error('STALE_OR_WRONG_SOURCE');
 chartRows=rows;chartSymbol=selected;chartTF=interval;rawStructure=d.structure?.notTrade===true?d.structure:null;chartAt=d.candleCloseTime;selectStructure();$('chartEmpty').hidden=true;$('chart').hidden=false;draw();msg('chartStatus','BingX · закрытие '+clock(chartAt)+' · '+fmt(rows.at(-1).close)+' · Berlin');msg('chartLabel','BingX · '+selected+' · '+interval+' · '+(d.sourceInterval!==interval?'агрегация '+d.sourceInterval:'нативные свечи')+' · исходные индикаторы');renderLive();renderDecision();
}
function renderMarket(d){
 if(d.scope!=='BINGX_301_PC_STATUS'||d.expected!==17||!Array.isArray(d.rows))throw Error('BAD_STATUS');
 lastStatus=d;paintMarket();renderDecision();
}
let watchKey=null;const lastDirection=new Map();
const TRADFI_CACHE='bingx-tradfi-last-observed';
try{const saved=JSON.parse(globalThis.sessionStorage?.getItem(TRADFI_CACHE)??'[]');
 if(Array.isArray(saved))for(const pair of saved.slice(0,8)){if(!Array.isArray(pair))continue;const [k,v]=pair;if(Object.hasOwn(DESKTOP_TRADFI,k)&&Number.isSafeInteger(v?.slot)&&/^(LONG WATCH|SHORT WATCH|NEUTRAL)$/.test(v.label)&&['green','red','neutral'].includes(v.color))lastDirection.set(k,v);}
}catch{}
let tradfiCacheState=null;
function saveTradfiBadges(){try{const value=JSON.stringify(Object.keys(DESKTOP_TRADFI).flatMap(k=>lastDirection.has(k)?[[k,lastDirection.get(k)]]:[]));if(value!==tradfiCacheState){globalThis.sessionStorage?.setItem(TRADFI_CACHE,value);tradfiCacheState=value;}}catch{}}

function showMarketBadge(s,t,raw,d,now,collecting,reason,time,waitMs){
 const {view:v,remember}=holdMarketDirection(now,d.slot,raw,lastDirection.get(s),{collecting,waitMs});if(remember)lastDirection.set(s,remember);
 const label=v.label+(v.updating?(waitMs?' · '+clock(v.from).slice(0,5):' · сбор'):'');if(t.textContent!==label)t.textContent=label;t.className='market-label '+v.color+(v.updating?' updating':'');t.title=v.updating?'Обновляется · последнее направление '+clock(v.from):reason+' · '+clock(time);
}
function paintMarket(){
 const d=lastStatus;if(!d)return;const now=Date.now(),map=new Map(d.rows.map(r=>[r.symbol,r]));
 const active=[],watches=[],cycle=Math.floor(now/300000)*300000;
 for(const [s,t] of marketButtons){const r=map.get(s),v=bingxWatch(r,d.slot,now),collecting=d.continuous===true&&(d.slot===cycle-300000||d.slot===cycle&&d.pending===true&&(!r||r.decision==='WAIT_CYCLE'));showMarketBadge(s,t,v,d,now,collecting,(r?.diagnostic?.advisorReason??r?.reason??'нет записи')+(v.watch?' · наблюдение, не вход':''),r?.expectedClose);if(v.active)active.push(r);if(v.watch)watches.push(r);}
 const tf=d.tradfi?.scope==='TRADFI_JOURNAL_OVERVIEW'&&d.tradfi.slot===d.slot?d.tradfi:null,tm=new Map((tf?.rows??[]).map(r=>[r.key,r]));
 let tfVerified=0,tfDirections=0,tfCollecting=false;
 for(const [s,t] of tradfiButtons){
  const r=tm.get(s),collecting=waitingForTradfi(r,d.slot,now,d.continuous);
  let v=tradfiWatch(r,d.slot,now);
  if(v.label==='РЫНОК ЗАКРЫТ')lastDirection.delete(s);
  if(collecting){tfCollecting=true;v={label:'СБОР',color:'neutral',reason:'Ожидаем запись TradFi текущего цикла'}}
  showMarketBadge(s,t,v,d,now,collecting,v.reason,r?.latestClose,TRADFI_COLLECTION_MS);
  if(r?.verified&&d.slot===cycle)tfVerified++;
  if(['LONG','SHORT','NEUTRAL'].includes(r?.direction)&&r.fresh&&d.slot===cycle)tfDirections++;
 }
 saveTradfiBadges();
 msg('overviewStatus',d.verified+'/17 core · '+watches.length+' WATCH · '+active.length+' входов · TradFi '+tfVerified+'/8 записей, '+tfDirections+'/8 направлений'+(tfCollecting?' · TradFi обновляется':'')+' · журнал '+clock(d.slot)+' · обзор '+clock(d.observedAt)+(d.pending?' · идёт сбор':'')+(overviewTask?' · обновляется…':''));
 $('overviewStatus').setAttribute('data-observed-at',String(d.observedAt));
 const top=$('topWatches'),empty=d.pending||d.continuous&&d.slot===cycle-300000&&now-cycle<90000?'Обновляется список WATCH':d.verified?'Нет WATCH · 0':'Нет данных',key=JSON.stringify([empty,...watches.map(r=>[r.symbol,r.observationDirection])]);
 if(key!==watchKey){watchKey=key;top.replaceChildren();for(const r of watches){const market=selectButtons.get(r.symbol);if(!market)continue;const button=el('button',r.symbol+' '+r.observationDirection+' WATCH',r.observationDirection==='LONG'?'green':'red');button.type='button';button.title='Открыть график '+r.symbol+' · наблюдение, не вход';button.dataset.market=r.symbol;button.onclick=()=>market.onclick();top.append(button);}if(!top.children.length)msg('topWatches',empty)}
 for(const button of top.children)button.setAttribute('aria-pressed',String(button.dataset.market===selected));
}
function appendFrame(grid,n,f,now,fresh){
 const v=displayFrameState(f,n,now,fresh),a=el('div',''),label=el('b',v.label,v.color);
 a.append(el('small',n>=60?n/60+'H':n+'M'),label,el('small',(v.end?clock(v.end)+' · ':'')+v.reason));a.title=v.reason;grid.append(a);
}
function timerText(now){return overviewTimer({nextAt:nextAutoCheckAt,now,enabled:$('auto').checked&&!document.hidden,busy});}
function paintTimers(now=Date.now()){msg('decisionTimer',timerText(now));paintEntryBoard();paintMoves()}
function paintRightLive(){const target=$('dynamicPlanPanel').querySelector?.('.brain-live');if(!target)return;const d=liveDisplay?.symbol===selected&&liveDisplay.interval===interval?liveDisplay:null;target.replaceChildren(el('small','LIVE · '+selected+' · '+interval),el('b',d?.price?fmt(d.price.price):'—'),el('small',d?.status??'Нет данных'),el('small',d?.price?clock(d.price.at):'Нет свежей цены'),el('small',d?.bar?'Свеча '+clock(d.bar.time)+' · C '+fmt(d.bar.close):'Нет формирующейся свечи'));target.title=d?.readout??'Нет данных';target.setAttribute('data-symbol',selected);target.setAttribute('data-price',d?.price?fmt(d.price.price):'');target.setAttribute('data-price-at',String(d?.price?.at??''));target.setAttribute('data-source',d?.source??'');}
function appendRightLive(grid){grid.append(el('div','','brain-live'));}
function renderDecision(){
 paintEntryBoard();paintMoves();
 if(isTradfi(selected)){renderTradfiDecision();return}
 const now=Date.now(),currentSlot=Math.floor(now/300000)*300000,d=lastStatus&&now-lastStatus.observedAt<=90000&&lastStatus.slot===currentSlot?lastStatus.rows?.find(r=>r.symbol===selected):null,b=lastBrain,fresh=b?.symbol===selected&&Number.isFinite(b.observedAt)&&now-b.observedAt>=0&&now-b.observedAt<=90000,agree=fresh&&d?.journalVerified===true&&b.evidence?.five?.closeTime===d.lastVerifiedClose&&d.lastVerifiedClose===currentSlot&&(interval!=='5m'||(chartSymbol===selected&&chartTF==='5m'&&chartAt===d.lastVerifiedClose&&Math.abs(chartRows.at(-1).close-d.price)<=Math.max(1e-10,Math.abs(d.price)*1e-7)))&&Math.abs(b.evidence.five.close-d.price)<=Math.max(1e-10,Math.abs(d.price)*1e-7);
 const state=d?.decision??(lastStatus&&lastStatus.slot<currentSlot?'WAIT_CYCLE':'NO_DATA'),watch=bingxWatch(d,currentSlot,now);msg('decisionSymbol',selected);renderReceipt(d);
 const c=d?.entryCard,gate=state==='CONFIRMED'&&agree&&b.confirmation?.gate==='PHONE_LONG_SHORT'&&b.confirmation.direction===d.direction&&now<d.expectedClose+180000,quote=fresh&&b.quoteFresh&&b.book?{symbol:selected,price:(b.book.bid+b.book.ask)/2,at:b.book.exchangeTime}:null,cardState=checkedBoardState(c,{now,verified:gate,quote:boardQuote(now),archived:lastStatus?.archived===true||state==='EXPIRED_CONFIRMATION'}),active=gate&&cardState==='CONFIRMED_REVIEW';
 msg('decisionTitle',active?d.direction+' · ПОДТВЕРЖДЁН':state==='NO_SIGNAL'?(watch.watch?'НАБЛЮДЕНИЕ · '+d.observationDirection+' · БЕЗ ВХОДА':'NEUTRAL · НЕТ ВХОДА'):state==='EXPIRED_CONFIRMATION'?'ПОДТВЕРЖДЕНИЕ ИСТЕКЛО':state==='WAIT_CYCLE'?'ОЖИДАНИЕ ЦИКЛА':state==='CONFIRMED'?(c?.missing?.length?'ПОДТВЕРЖДЕНИЕ · УРОВНИ НЕ СОХРАНЕНЫ':cardState==='EXPIRED'?'ПОДТВЕРЖДЕНИЕ ИСТЕКЛО':cardState==='OUTSIDE_ZONE'||cardState==='INVALIDATED'?'НЕАКТУАЛЬНО · ЦЕНА ВНЕ ЗОНЫ / ОТМЕНА':'ЖУРНАЛ: ПОДТВЕРЖДЕНИЕ · СВЕРКА'):'НЕТ ДАННЫХ');
 $('decisionTitle').className='decision-head '+(active?(d.direction==='LONG'?'green':'red'):'neutral');
 msg('decisionSource','BingX #301 · '+selected+' · журнал '+clock(d?.expectedClose??currentSlot)+' · расчёт 5m '+clock(fresh?b.evidence?.five?.closeTime:null)+' · график '+clock(chartAt||null)+(d?.id?' · ID '+d.id:'')+(d?.ntfyId?' · ntfy '+d.ntfyId:d?.journalVerified?' · без нового пуша':''));
 msg('decisionReason',(d?.reason??'Нет свежей записи')+(agree&&b.radar?.reason?' · '+b.radar.reason:'')+(agree?' · совпали 5m и цена':fresh?' · расчёт и журнал относятся к разным контекстам / нет сверки':' · расчёт не получен или устарел'));
 const p=fresh&&b.timer?.expiresAt>now?b.timer:null, model=paper.view(selected,now),s=model?.scenario,panel=$('dynamicPlanPanel');
 const modelLabel={WAIT_TRIGGER:'ожидание пробоя',WAIT_ENTRY:'проверка модельного входа',ACTIVE:'модельная позиция · сопровождение',EXIT:'модельный выход',COMPLETE:'модельный сценарий завершён',CANCELLED:'модельный сценарий отменён'};
 panel.replaceChildren(el('p',s?'SMART ENTRY · '+s.direction+' · '+(modelLabel[s.state]??'модель')+' · не вход':p?('SMART ENTRY · НАБЛЮДЕНИЕ · БЕЗ ВХОДА · '+p.state+' · '+(p.direction??'—')):'SMART ENTRY · '+(fresh?(b.timer?.reason??'нет свежего плана'):brainReason),'brain-status'));

 const grid=el('div','','brain-tf');for(const n of [240,60,30,15,5,3,1])appendFrame(grid,n,b?.displayFrames?.[n],now,fresh);appendRightLive(grid);panel.append(grid);paintRightLive();
 if(s)panel.append(el('small','Зафиксированный модельный план BingX · '+clock(s.createdAt)+(s.entryAt?' · вход '+clock(s.entryAt):''),'brain-note'));
 const levels=el('div','','brain-levels');for(const [k,v,cls] of [['ENTRY · условный',s?.entry??p?.entry,''],['ENTRY · модельный',s?.paperEntry,''],['TP1 · отметка'+(s?.tp1Reached?' ✓':''),s?.take1??p?.take1,'green'],['TP2 · цель',s?.take2??p?.take2,'green'],['SL',s?.stop??p?.stop,'red'],['EXIT · модельный',s?.exit,'']])levels.append(el('span',k,cls),el('b',fmt(v),cls));panel.append(levels);
 if(s){
  const next=s.state==='WAIT_ENTRY'?s.first:model.nextCheckAt;
  if(['WAIT_TRIGGER','WAIT_ENTRY','ACTIVE'].includes(s.state))panel.append(el('p','TIMER · '+clock(next)+' · проверка 1М','brain-timer'));
  if(Number.isFinite(s.netBps??s.markNetBps)){const net=(s.netBps??s.markNetBps)/100;panel.append(el('p',(s.state==='ACTIVE'?'Модельный результат':'Модельный итог')+': '+(net>=0?'+':'')+fmt(net)+'%',net>=0?'green':'red'));}
  if(s.reason)panel.append(el('small',({TARGET:'Достигнута TP2',STOP:'Достигнут стоп',STOP_GAP:'Стоп с разрывом цены',TIME:'Модельный выход по времени',OBSERVATION_GAP:'Пропущена минутная проверка',MISSING_EXIT_PATH:'Не хватает свечей для расчёта выхода',MISSING_ENTRY_BAR:'Не хватает свечей для модельного входа',PLAN_INVALID_BEFORE_FILL:'План отменён до входа',TRIGGER_EXPIRED:'Время проверки истекло'})[s.reason]??'Обновление на закрытых свечах BingX','brain-note'));
 }
 panel.append(el('small','Модель: издержки 0,26%, только в этом браузере. Не сделка, не подтверждение и не пуш. FLOW, NEWS и FOLLOWER не участвуют.','brain-note'));
 const sc=$('scenarioStatus');sc.replaceChildren(el('p',p?'НАБЛЮДЕНИЕ · БЕЗ ВХОДА · '+p.state+' · '+p.reason:'Нет свежего сценария'),el('small','7 TF: контекст по закрытой цене. План наблюдения, не прогноз времени входа. Модельное сопровождение сохраняется на этом устройстве.'));
 msg('decisionEntry',fmt(c?.entry));msg('decisionTake',fmt(c?.target));msg('decisionStop',fmt(c?.stop));msg('decisionRR',c?.costs?.targetNetPct!=null&&c.costs.stopLossPct>0?fmt(c.costs.targetNetPct/c.costs.stopLossPct)+' (после затрат)':'—');
 msg('decisionQuote',fresh&&b.quoteFresh?fmt((b.book.bid+b.book.ask)/2):'—');msg('decisionTimer',timerText(now));
 const ctx=$('decisionContext');ctx.replaceChildren();for(const [k,v] of [['RADAR',fresh?(b.radar.stage??b.confirmation.gate):'—'],['EARLY',fresh?b.early.state:'—'],['FORECAST',fresh?b.forecast.direction:'—'],['PRESSURE',microKey===selected&&micro.snapshot(now).flow?'WS · полученные сделки':'НЕТ СВЕЖЕГО ПОТОКА'],['STRUCTURE',structure?.market?.bias??'—']]){const a=el('div','');a.append(el('small',k),el('b',v??'—'));ctx.append(a)}
}
function tradfiReason(r){return ({MARKET_CLOSED:'РЫНОК ЗАКРЫТ',NO_TRADFI_SCHEDULE:'НЕТ РАСПИСАНИЯ',NO_CURRENT_JOURNAL:'НЕТ ЗАПИСИ ТЕКУЩЕГО ЦИКЛА',NOT_MATCHED:'НЕТ СОВПАДЕНИЯ С 5M',STALE_OR_GAPPED_CHART:'ГРАФИК УСТАРЕЛ / ПРОПУСКИ',STALE_OR_GAPPED_5M:'5M УСТАРЕЛ / ПРОПУСКИ',CYCLE_CHANGED:'СМЕНИЛСЯ ЦИКЛ',MATCHED:'СОВПАДАЕТ С 5M'})[r]??r??'НЕТ ДАННЫХ'}
function renderTradfiDecision(){
 const now=Date.now(),d=lastTradfi?.symbol===selected?lastTradfi:null;
 const active=tradfiSessionActive(d,selected,now);
 const current=active&&d.panel?.available===true&&d.panel.candleCloseTime===Math.floor((now-1000)/300000)*300000,p=current?d.panel:null;
 const j=d?.journal,verified=j?.verified===true&&j.slot===Math.floor(now/300000)*300000;
 const o=active&&d.observation?.available&&now-d.observation.observedAt<=90000?d.observation:null,pPlan=o?.plan?.expiresAt>now?o.plan:null;
 const title=!d?'ОЖИДАНИЕ ДАННЫХ':d.marketState==='MARKET_CLOSED'||(d.marketState==='OPEN'&&now>=d.sessionEnd)?'РЫНОК ЗАКРЫТ':!p?'НЕТ СВЕЖИХ ДАННЫХ':o?.watch?'НАБЛЮДЕНИЕ · '+o.watch+' · БЕЗ ВХОДА':'НАБЛЮДЕНИЕ · БЕЗ ВХОДА';
 msg('decisionSymbol',selected);msg('decisionTitle',title);$('decisionTitle').className='decision-head neutral';
 msg('decisionSource','BingX · '+DESKTOP_TRADFI[selected]+' · TradFi');
 msg('decisionReason',(p?'5m · '+clock(p.candleCloseTime):tradfiReason(d?.reason??d?.panel?.reason))+' · торговые подтверждения не подключены');
 for(const id of ['decisionEntry','decisionTake','decisionStop','decisionRR','decisionQuote'])msg(id,'—');msg('decisionTimer',timerText(now));
 const panel=$('dynamicPlanPanel');panel.replaceChildren(el('p','SMART ENTRY · НАБЛЮДЕНИЕ · '+(pPlan?pPlan.state+' · '+pPlan.direction:'нет свежего плана')));
 const grid=el('div','','brain-tf');for(const n of [240,60,30,15,5,3,1])appendFrame(grid,n,o?.frames?.[n],now,!!o);appendRightLive(grid);panel.append(grid);paintRightLive();
 const levels=el('div','','brain-levels');for(const [k,v] of [['ENTRY · условный',pPlan?.entry],['TP1 · отметка',pPlan?.take1],['TP2 · цель',pPlan?.take2],['SL',pPlan?.stop]])levels.append(el('span',k),el('b',fmt(v)));panel.append(levels,el('small','Контекст цены 5M/15M; не подтверждение входа, без ntfy и ордеров. Пробелы сессии не заполняются.'));
 $('scenarioStatus').replaceChildren(el('p',title),el('small',pPlan?.reason??'Только чтение рынка; без пушей и ордеров.'));
 const ctx=$('decisionContext');ctx.replaceChildren();for(const [k,v] of [['СЕССИЯ',d?.session??'—'],['5M CLOSE',fmt(p?.close)],['EMA20',fmt(p?.ema20)],['EMA50',fmt(p?.ema50)],['СТРУКТУРА',p?.structure??'—']]){const a=el('div','');a.append(el('small',k),el('b',v));ctx.append(a)}
 const r=verified?j.record:null,root=$('receiptPanel');root.replaceChildren(el('p',selected+' · '+(r?.status??'НЕТ СВЕЖЕЙ ЗАПИСИ')),el('small','Журнал · '+clock(j?.slot)+(r?.id?' · ID '+r.id:'')),el('p',verified&&current&&j.matched?'СОВПАДАЕТ С 5M · '+fmt(r.price):tradfiReason(verified?(j.matched?'NOT_MATCHED':j.reason):'NO_CURRENT_JOURNAL')),el('small','SERVER_CRON_TRADFI · наблюдение · без ntfy'));
 // Common list is journal-only, independent of selected-card calculation.
 if(d&&!active&&chartRows)msg('chartStatus','АРХИВ · '+title);
 if(!active){$('forecast').hidden=true;if(liveKey)syncLive();}
}
function renderTradfi(d){
 if(d.exchange!=='BingX'||d.scope!=='DESKTOP_TRADFI_OBSERVATION'||d.symbol!==selected||d.contract!==DESKTOP_TRADFI[selected]||d.interval!==interval||d.signalPermission!==false||d.marketPush!==false||d.notTrade!==true)throw Error('WRONG_TRADFI_SOURCE');
 lastTradfi=d;syncLive();
 if(d.chart?.available===true&&d.marketState==='OPEN'&&Date.now()<d.sessionEnd)showChart(d.chart);else if(chartRows&&chartSymbol===selected&&chartTF===interval){msg('chartStatus','АРХИВ · '+tradfiReason(d.chart?.reason??d.reason));renderLive()}else clearChart(tradfiReason(d.chart?.reason??d.reason));
 const o=d.observation,f=o?.forecast;$('forecast').hidden=!f?.available;
 msg('forecastStatus',f?.available?'TradFi · '+clock(o.observedAt)+' · '+f.alignment:'TradFi · нет свежего прогноза · '+(f?.reason??o?.reason??''));
 if(f?.available){msg('side',f.direction??'—');msg('score','—');msg('entry','—');$('frames').replaceChildren();for(const q of f.timeframes??[]){const tile=el('div','','tile');tile.append(el('small',q.minutes+'М · '+clock(q.closedAt)),el('b',q.direction,q.direction==='LONG_BIAS'?'green':q.direction==='SHORT_BIAS'?'red':'neutral'));$('frames').append(tile)}}
 msg('early',o?.early?'EARLY · '+o.early.state+' · '+(o.early.reason??'')+' · наблюдение':'EARLY · нет достаточной закрытой истории');renderTradfiDecision();syncMicro();
}
function renderBrain(b){
 if(b.exchange!=='BingX'||b.symbol!==selected||b.notTrade!==true||!b.evidence?.sameExchangeTimeframeCloseMatched||!b.evidence?.closedOnly)throw Error('WRONG_SOURCE');
 paper.update(b,selected);lastBrain=b;brainReason='Расчёт получен';msg('early','EARLY · '+(b.early?.state??'—')+' · '+(b.early?.reason??'')+' · не вход');
 const f=b.forecast;$('forecast').hidden=!f?.available;msg('forecastStatus',f?.available?'BingX · '+clock(b.observedAt)+' · '+f.alignment:'Нет данных · '+(f?.reason??''));
 if(f?.available){msg('side',f.direction??'—');msg('score','—');msg('entry','—');$('frames').replaceChildren();for(const q of f.timeframes??[]){const tile=el('div','','tile');tile.append(el('small',q.minutes+'М · '+clock(q.closedAt)),el('b',q.direction,q.direction==='LONG_BIAS'?'green':q.direction==='SHORT_BIAS'?'red':'neutral'));$('frames').append(tile)}}
 paintTradeSample();if(!$('bookEnabled').checked)msg('bookStatus',b.quoteFresh?'Разовый снимок BingX: BID '+fmt(b.book.bid)+' · ASK '+fmt(b.book.ask)+' · '+fmt(b.book.spreadBps)+' bps':'Нет свежего снимка стакана');
 renderDecision();
}

const terminalEntryStates=new Map(),observedHistory=new Map();let boardKey='',terminalStorageOK=true;
const receiptStorage={getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v)};
function loadTerminal(){const x=readTerminal(receiptStorage);terminalStorageOK=x.ok;for(const r of x.rows){terminalEntryStates.set(r.c.id,r.state);if(!observedHistory.has(r.c.id))observedHistory.set(r.c.id,r)}}
loadTerminal();window.addEventListener('storage',e=>{if(e.key===TERMINAL_KEY){loadTerminal();boardKey='';paintEntryBoard();renderDecision()}});
function boardQuote(now){
 if(document.hidden||globalThis.navigator?.onLine===false)return null;
 const d=liveDisplay,q=d?.symbol===selected&&d.interval===interval&&d.price?{symbol:selected,price:d.price.price,at:d.price.at}:null;
 if(freshQuote(q,selected,now))return q;
 const b=lastBrain;const m=b?.symbol===selected&&b.quoteFresh&&b.book?{symbol:selected,price:(b.book.bid+b.book.ask)/2,at:b.book.exchangeTime}:null;
 return freshQuote(m,selected,now)?m:null;
}
function checkedBoardState(c,opts){
 if(!c)return 'NOT_ENTRY';
 const s=boardState(c,{...opts,terminal:terminalEntryStates.get(c.id)});
 if(['INVALIDATED','OUTSIDE_ZONE'].includes(s)&&!observedHistory.has(c.id)){terminalEntryStates.set(c.id,s);observedHistory.set(c.id,{c,state:s,quote:opts.quote,now:opts.now,reason:s});$('entryLocalHistory').open=true;const saved=recordTerminal(receiptStorage,c,s,opts.quote,opts.now);terminalStorageOK=saved.ok;if(saved.ok)loadTerminal();}
 if(terminalEntryStates.size>500)terminalEntryStates.delete(terminalEntryStates.keys().next().value);
 return !terminalStorageOK&&s==='CONFIRMED_REVIEW'?'WAIT_FRESH_QUOTE':s;
}
function paintMoves(){
 const now=Date.now(),d=liveDisplay,quote=!document.hidden&&globalThis.navigator?.onLine!==false&&$('liveEnabled').checked&&d?.symbol===selected&&d.interval===interval&&d.price?{symbol:selected,price:d.price.price,at:d.price.at}:null;
 const ref=isTradfi(selected)?(lastTradfi?.symbol===selected&&tradfiSessionActive(lastTradfi,selected,now)?lastTradfi.observation?.minuteReference:null):lastBrain?.symbol===selected?lastBrain.minuteReference:null;
 const values=priceMoves(selected,quote,ref,now);
 for(const n of [1,5,15]){const e=$('move'+n),v=values[n];e.textContent=signedPct(v);e.className=Number.isFinite(v)?v>0?'green':v<0?'red':'muted':'muted';const t=quote?Math.floor((quote.at-n*60000)/60000)*60000:null,r=ref?.bars?.find(x=>x.at===t);e.dataset.symbol=selected;e.dataset.quote=Number.isFinite(v)?String(quote.price):'';e.dataset.quoteAt=Number.isFinite(v)?String(quote.at):'';e.dataset.reference=Number.isFinite(v)?String(r?.close):'';e.dataset.referenceAt=Number.isFinite(v)?String(t):'';e.title=Number.isFinite(v)?fmt(quote.price)+' · '+clock(quote.at)+' / '+fmt(r.close)+' · '+clock(t):'Нет свежих данных'}
}
function paintEntryBoard(){
 const now=Date.now(),d=lastStatus,currentSlot=Math.floor(now/300000)*300000,b=lastBrain,q=boardQuote(now);
 const context=boardContext(d,now),current=context==='CURRENT'||context==='PARTIAL';
 const active=[],inactive=[];let waiting=0;
 for(const r of d?.rows??[]){
  const c=r.entryCard;if(r.journalVerified!==true||!c||r.id!==c.id||r.symbol!==c.symbol||r.direction!==c.direction)continue;
  if(r.decision==='EXPIRED_CONFIRMATION'||d.archived||now>=c.expiresAt)continue; // immutable history link, no active cards
  if(r.decision!=='CONFIRMED')continue;
  const isSelected=r.symbol===selected;
  const verified=!!(current&&isSelected&&b?.symbol===selected&&now-b.observedAt>=0&&now-b.observedAt<=90000&&b.confirmation?.gate==='PHONE_LONG_SHORT'&&b.confirmation.direction===r.direction&&b.evidence?.five?.closeTime===r.lastVerifiedClose&&r.lastVerifiedClose===currentSlot&&Math.abs(b.evidence.five.close-r.price)<=Math.max(1e-10,Math.abs(r.price)*1e-7)&&(interval!=='5m'||(chartSymbol===selected&&chartTF==='5m'&&chartAt===r.lastVerifiedClose&&Math.abs(chartRows.at(-1).close-r.price)<=Math.max(1e-10,Math.abs(r.price)*1e-7))));
  const state=checkedBoardState(c,{now,quote:isSelected?q:null,verified,archived:!current});
  if(boardPlacement(state)==='main'){active.push({c,state,quote:isSelected?q:null});if(state==='WAIT_FRESH_QUOTE')waiting++}
 }
 const key=JSON.stringify([active.map(x=>[x.c,x.state,x.quote?.price]),inactive.map(x=>[x.c,x.state,x.quote?.price]),waiting,context,terminalStorageOK,d?.archived,[...observedHistory.values()].map(x=>[x.c.id,x.state,x.quote?.price])]);
 if(key===boardKey)return;boardKey=key;
 $('confirmedEntries').replaceChildren(...(active.length?active.map(x=>renderEntryCard(x.c,{...x,now,onOpen:s=>selectButtons.get(s)?.click()})): [el('p',boardEmpty(context),'entry-empty')]));
 $('inactiveEntries').replaceChildren(...inactive.map(x=>renderEntryCard(x.c,{...x,now})));
 $('entryInactive').hidden=!inactive.length;
 $('entryObservedHistory').replaceChildren(...[...observedHistory.values()].reverse().map(x=>renderEntryCard(x.c,{...x,terminalAt:x.now})));$('entryLocalHistory').hidden=!observedHistory.size;
 msg('entryBoardNote',(!terminalStorageOK?'Локальная история отмен недоступна · активный вход запрещён. ': '')+(context==='PILOT_ENDED'?'Сканер остановлен · пилот завершён. LIVE отдельно.':!current?'Нет свежего журнала.':waiting?waiting+' подтверждений требуют сверки; не готовые входы.':context==='PARTIAL'?'Журнал неполный; WATCH отдельно.':'Только подтверждения со свежей сверкой цены активны. WATCH отдельно.'));
}

let overviewTask=null;
function overview(){
 if(overviewTask)return overviewTask;
 const b=$('overview');b.disabled=true;b.textContent='Читаю журнал…';b.setAttribute('aria-busy','true');msg('overviewStatus','Обновляю обзор 25 рынков · '+clock(Date.now()));
 let outcome='Ошибка';
 overviewTask=(async()=>{try{const d=await endpoint('mode=pc-status&overview=1');renderMarket(d);outcome='Обзор';}catch(e){lastStatus=null;watchKey=null;$('topWatches').replaceChildren();msg('topWatches','Нет данных');msg('overviewStatus','НЕТ ДАННЫХ · '+e.message);for(const t of [...marketButtons.values(),...tradfiButtons.values()]){t.textContent='НЕТ СВЕЖИХ ДАННЫХ';t.className='market-label red';t.title='Нет свежего журнала'}renderDecision()}finally{overviewTask=null;b.disabled=false;b.setAttribute('aria-busy','false');b.textContent=outcome+' 25 · '+clock(Date.now());paintMarket()}})();
 return overviewTask;
}
function renderReceipt(r){
 const root=$('receiptPanel'),a=el('a','История всех подтверждений');a.href='/bingx-history.html';
 root.replaceChildren(el('p',selected+' · '+(r?.journalVerified===true?r.decision:'НЕТ СВЕЖЕЙ ЗАПИСИ')),el('small','Журнал · '+clock(r?.expectedClose)+(r?.journalVerified&&r.id?' · ID '+r.id:'')));
 if(r?.journalVerified&&r.receiptMatch&&r.ntfyId)root.append(el('p','ntfy '+r.ntfyId+' · '+(r.ownerPhoneConfirmed?'телефон подтверждён владельцем':'телефон не подтверждён')));
 const demoA=el('a','ALGO SHORT · архив');demoA.href='/bingx-history.html?start=1796772900000';const demoB=el('a','AVAX LONG · архив');demoB.href='/bingx-history.html?start=1796827200000';root.append(a,el('p','Демо · не вход'),demoA,el('p',''),demoB);
}
function clearBrain(reason='Загрузка '+selected+'…'){
 lastBrain=null;brainReason=reason; $('forecast').hidden=true;$('frames').replaceChildren();for(const id of ['side','score','entry'])msg(id,'—');
 for(const id of ['early','forecastStatus'])msg(id,reason);if(!$('bookEnabled').checked)msg('bookStatus',reason);
 paintTradeSample();
}
let sampleSeq=0,tradeSample=null,sampleSymbol=null;
function paintTradeSample(){
 const q=freshTradeSample(tradeSample,selected,Date.now()),root=$('pressure');
 root.hidden=!q;msg('pressureStatus',q?'BingX · '+q.count+' последних сделок · '+clock(q.oldest)+'–'+clock(q.newest):'Полный BUY/SELL свечи неизвестен. Снимок сделок по кнопке.');
 if(q){msg('buy','BUY '+q.buy.toFixed(1)+'%');msg('sell','SELL '+q.sell.toFixed(1)+'%');$('buyBar').style.width=q.buy.toFixed(1)+'%';msg('flow','Объём агрессивных исполненных сделок в выборке, не весь рынок');msg('reaction','Не сигнал и не фильтр входа');}
}
async function readTradeSample(){
 const s=selected,id=++sampleSeq;sampleSymbol=s;tradeSample=null;paintTradeSample();
 if(isTradfi(s)&&!liveAllowed()){msg('pressureStatus','TradFi · сессия закрыта или неизвестна');return;}
 $('tradeSampleLoad').disabled=true;msg('pressureStatus','Получаю последние сделки · '+s);
 try{const d=await endpoint('mode=microstructure&symbol='+encodeURIComponent(s));if(id!==sampleSeq||selected!==s)return;tradeSample=d;paintTradeSample();}
 catch(e){if(id===sampleSeq&&selected===s)msg('pressureStatus','Снимок недоступен · '+e.message)}
 finally{if(id===sampleSeq)$('tradeSampleLoad').disabled=false}
}
$('tradeSampleLoad').onclick=readTradeSample;
let lineageSeq=0;
async function readLineage(){
 const id=++lineageSeq,s=selected,root=$('lineagePanel');
 if(!root)return;
 root.textContent='Читаю журнал · '+s;
 if(isTradfi(s)){root.textContent='TradFi · EARLY не активирован';return}
 try{const d=await endpoint('mode=scenario-journal&symbol='+encodeURIComponent(s));if(id!==lineageSeq||selected!==s)return;
 if(d.symbol!==s||d.scope!=='PROSPECTIVE_SCENARIO_LINEAGE')throw Error('WRONG_LINEAGE');
 root.replaceChildren(el('small',s+' · отдельный журнал · без ордеров / ntfy'));
 for(const w of d.windows){root.append(el('p','Цель '+clock(w.target)+' · 1m проверок '+w.coverage.checked+'/5 · ошибок '+w.coverage.unavailable+' · пропуски '+w.coverage.missing+' · ещё не закрыты '+w.coverage.pending));
  for(const x of w.scenarios){root.append(el('p',x.id+' · '+x.direction+' · '+x.status),el('small','Уровень '+fmt(x.level)+' · EARLY '+clock(x.firstDetectedAt)+' · последнее '+clock(x.lastDetectedAt)+' · '+x.checks+' проверок'),el('p',x.at?'RADAR '+clock(x.at)+' · '+x.reason+(Number.isFinite(x.leadSeconds)?' · фора '+x.leadSeconds.toFixed(1)+' сек':''):'RADAR ещё не связан'),el('small',x.radarDecisionId?'Решение '+x.radarDecisionId:'—'))}
  if(!w.scenarios.length)root.append(el('small',w.coverage.checked?'Нет записанных EARLY в окне':'Минутное покрытие не доказано'));
  if(w.radar)root.append(el('small','RADAR '+w.radar.id+' · '+w.radar.status+' · '+w.radar.reason+' · без EARLY '+w.counts.radarWithoutEarly+' · неизвестное покрытие '+w.counts.radarCoverageUnknown));
 }
 }catch(e){if(id===lineageSeq&&selected===s)root.textContent='Журнал недоступен · '+e.message}
}
if($('lineageReload'))$('lineageReload').onclick=readLineage;
if($('lineageDetail'))$('lineageDetail').addEventListener('toggle',()=>{if($('lineageDetail').open)readLineage()});
async function refresh(includeOverview=true){
 const id=++seq,tf=interval,symbol=selected;if(sampleSymbol!==symbol){sampleSeq++;sampleSymbol=symbol;tradeSample=null;$('tradeSampleLoad').disabled=false;paintTradeSample()}busy=true;$('refresh').disabled=true;$('refresh').textContent='Обновляю '+symbol+'…';$('refresh').setAttribute('aria-busy','true');msg('symbol',symbol);const sameView=chartSymbol===symbol&&chartTF===tf&&Array.isArray(chartRows);if(!sameView){clearChart();clearBrain();}if(lastTradfi?.symbol!==symbol)lastTradfi=null;syncLive();syncMicro();paintLiveFlow();paintMarket();renderDecision();
 const current=()=>id===seq&&symbol===selected&&tf===interval;
 if(!sameView&&$('lineagePanel')){$('lineagePanel').textContent='Журнал · '+symbol+' · открой для проверки';lineageSeq++;if($('lineageDetail')?.open)readLineage()}
 if(isTradfi(symbol)){
  await Promise.allSettled([endpoint('mode=desktop-tradfi&symbol='+encodeURIComponent(symbol)+'&interval='+tf).then(d=>{if(current())renderTradfi(d)}).catch(e=>{if(current()){lastTradfi=null;syncLive();if(chartRows&&chartSymbol===symbol)msg('chartStatus','АРХИВ · '+e.message);else clearChart('НЕТ ДАННЫХ · '+e.message);clearBrain('НЕТ ДАННЫХ · '+e.message);renderDecision()}}),includeOverview?overview():Promise.resolve()]);if(current()){finishRefresh();renderDecision()}return;
 }
 await Promise.allSettled([endpoint('mode=desktop-chart&symbol='+encodeURIComponent(symbol)+'&interval='+tf).then(d=>{if(current())showChart(d)}).catch(e=>{if(current()){if(chartRows&&chartSymbol===symbol&&chartTF===tf&&supportsLive(symbol)){msg('chartStatus','АРХИВ · последняя закрытая '+clock(chartAt)+' · обновление недоступно: '+e.message);renderLive()}else clearChart('НЕТ ДАННЫХ · '+e.message);renderDecision()}}),endpoint('mode=brain&symbol='+encodeURIComponent(symbol)).then(d=>{if(current())renderBrain(d)}).catch(e=>{if(current()){clearBrain('НЕТ ДАННЫХ · '+e.message);renderDecision()}}),includeOverview?overview():Promise.resolve()]);if(current()){finishRefresh();renderDecision()}
}
function finishRefresh(){busy=false;const b=$('refresh');b.disabled=false;b.setAttribute('aria-busy','false');b.textContent=(chartSymbol===selected&&chartTF===interval&&chartAt&&Date.now()-chartAt<=intervals[interval]*60000+60000?'Обновить':'Повторить')+' · '+clock(Date.now())}
for(const id of ['newsLoad','statsLoad'])$(id).disabled=true;
const micro=createMicroStream(),memory=createLocalMicroMemory();
let microKey=null,microDepth=false,microStarted=0,memoryCount=0,memoryBusy=false,memoryError=null,lastSaved=0,lastSavedAt=0;
function syncMicro(){
 const now=Date.now(),allowed=!document.hidden&&globalThis.navigator?.onLine!==false&&liveAllowed(),depth=$('bookEnabled').checked, key=(depth||$('liveEnabled').checked)&&allowed?selected:null;
 if(key!==microKey||depth!==microDepth){micro.stop();microKey=key;microDepth=depth;microStarted=now;lastSaved=0;if(key)micro.start(key,{depth})}
 if(!key){if($('bookEnabled').checked)msg('bookStatus',(isTradfi(selected)&&!liveAllowed()?'TradFi · рынок закрыт / нет свежего расписания':document.hidden?'Пауза · вкладка неактивна':'Нет соединения'));else if(!lastBrain?.quoteFresh)msg('bookStatus','Наблюдение выключено');msg('bookWalls','—');msg('bookJoint','—')}
}
function paintLiveFlow(now=Date.now(),snapshot=micro.snapshot(now)){
 const root=$('liveFlow'),enabled=$('liveEnabled').checked&&liveAllowed()&&!document.hidden&&globalThis.navigator?.onLine!==false;
 const f=enabled&&snapshot.connected&&snapshot.symbol===selected?snapshot.flow:null;
 const valid=!!f&&f.count>0&&Number.isFinite(f.buyShare)&&f.buyShare>=0&&f.buyShare<=1;
 root.hidden=!enabled;$('liveFlowLabels').hidden=!valid;$('liveFlowBar').hidden=!valid;
 if(valid){const buy=Math.round(f.buyShare*1000)/10;msg('liveFlowBuy','BUY '+buy.toFixed(1)+'%');msg('liveFlowSell','SELL '+(100-buy).toFixed(1)+'%');$('liveFlowPart').style.width=buy.toFixed(1)+'%'}
 else{msg('liveFlowBuy','');msg('liveFlowSell','')}
 msg('liveFlowNote',valid?'Сделки BingX · последние 60 сек · '+f.count+(f.truncated?' · лимит выборки':'')+(f.idsMissing?' · часть без ID':''):'Нет свежих сделок BingX');
}
function microTick(){
 syncMicro();const now=Date.now(),s=micro.snapshot(now),b=s.book,f=s.flow;const status=$('bookStatus');status.setAttribute('data-symbol',s.symbol??'');status.setAttribute('data-book-count',String(s.bookCount));status.setAttribute('data-trade-count',String(s.tradeCount));status.setAttribute('data-book-fresh',String(!!b));status.setAttribute('data-trade-fresh',String(!!f));
 paintLiveFlow(now,s);
 if(microKey&&s.symbol===selected&&!s.connected&&now-microStarted>=30000){microStarted=now;micro.start(selected,{depth:microDepth})}
 if(microKey&&s.symbol===selected&&microDepth){
  msg('bookStatus',b?'WS · '+selected+' · BID '+fmt(b.bid)+' · ASK '+fmt(b.ask)+' · '+fmt(b.spreadBps)+' bps · '+clock(b.receivedAt)+(b.exchangeAt===null?' · время получения':' · биржа '+clock(b.exchangeAt)):'Стакан: '+s.stage+' · '+(s.reason??'ожидаем свежий пакет'));
  msg('bookWalls',b?(b.covered&&b.bidShare!==null?'±0,1% · BID '+fmt(b.bidShare*100)+'% / ASK '+fmt((1-b.bidShare)*100)+'%':'20 уровней · покрытие ±0,1% неполное'):'—');
  msg('bookJoint',f?'Полученные сделки ≤60с · BUY '+fmt(f.buyShare*100)+'% / SELL '+fmt((1-f.buyShare)*100)+'% · '+f.count+' · до '+clock(f.newest)+(f.truncated?' · лимит выборки':'')+(f.idsMissing?' · ID части сделок неизвестны':''):'Поток сделок: нет свежих пакетов · '+s.stage);
 }
 const chart=liveDisplay?.symbol===selected&&liveDisplay.interval===interval?liveDisplay:null;
 msg('syncLive',chart?.price?selected+' · '+fmt(chart.price.price)+' · '+clock(chart.price.at)+' · '+chart.source:'LIVE · нет свежей цены');
 const closed=chartRows?.at(-1);msg('syncClosed',closed&&chartSymbol===selected?'BUY/SELL закрытой свечи: '+(Number.isFinite(closed.takerBuyVolume)&&Number.isFinite(closed.takerSellVolume)?fmt(closed.takerBuyVolume)+' / '+fmt(closed.takerSellVolume):'нет подтверждённых данных'):'BUY/SELL: нет закрытой свечи');
 msg('syncDelta',f?'Полученный объём за выборку: '+fmt(f.buy+f.sell)+' · не полный объём свечи':'Новый объём: нет свежего потока');
 if($('memoryEnabled').checked&&!memoryBusy&&now-lastSaved>=5000&&microKey===selected){
  const row=synchronizedMicro({symbol:selected,interval,now,chart,stream:s});if(row){memoryBusy=true;lastSaved=now;memory.save(row,now).then(n=>{memoryCount=n;lastSavedAt=row.at;memoryError=null}).catch(e=>{memoryError=String(e?.message??e)}).finally(()=>{memoryBusy=false})}
 }
 msg('memoryStatus',memoryError?'Ошибка локального MEMORY · '+memoryError:(memoryCount+' снимков · '+($('memoryEnabled').checked?(lastSavedAt?'последняя запись '+clock(lastSavedAt):'ожидаем синхронные свежие данные'):'запись выключена')));
}
function readLocalMemory(){memory.read().then(rows=>{memoryCount=rows.length;lastSavedAt=rows.at(-1)?.at??0;memoryError=null;microTick()}).catch(e=>{memoryError=String(e?.message??e);microTick()})}
$('bookEnabled').onchange=()=>{if(!$('bookEnabled').checked){$('memoryEnabled').checked=false;msg('bookStatus','Наблюдение выключено')}syncMicro();microTick()};
$('memoryEnabled').onchange=()=>{if($('memoryEnabled').checked){$('bookEnabled').checked=true;$('liveEnabled').checked=true;syncLive(true);readLocalMemory()}syncMicro();microTick()};
$('memoryExport').onclick=async()=>{try{const rows=await memory.read(),blob=new Blob([JSON.stringify({scope:'BINGX_BROWSER_MICRO_SNAPSHOTS',exportedAt:Date.now(),rows},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=el('a','');a.href=url;a.download='bingx-memory-'+Date.now()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch(e){memoryError=String(e?.message??e);microTick()}};
msg('memoryStatus','Локальный MEMORY · запись выключена');msg('syncClosed','BUY/SELL: нет подтверждённых данных');msg('syncLive','LIVE · выбранный инструмент');msg('syncDelta','Новый объём: —');
if(globalThis.indexedDB)readLocalMemory();else{memoryError='IndexedDB недоступна';$('memoryEnabled').disabled=true;$('memoryExport').disabled=true;}
setInterval(microTick,1000);
msg('newsStatus','NEWS не подключён к BingX');msg('statsStatus','Статистика — отдельный журнал #301');
$('overview').onclick=overview;$('autoMarket').checked=true;$('auto').checked=true;$('refresh').onclick=()=>refresh(true);window.addEventListener('resize',draw);
setInterval(()=>{nextAutoCheckAt=Date.now()+60000;if(!document.hidden){if($('autoMarket').checked)overview();if($('auto').checked&&!busy)refresh(false)}},60000);
setInterval(()=>{if(chartAt&&Date.now()-chartAt>intervals[interval]*60000+60000){if(supportsLive(selected)){msg('chartStatus','АРХИВ · последняя закрытая '+clock(chartAt)+' · график устарел')}else clearChart('НЕТ ДАННЫХ · график устарел')}if(lastBrain&&Date.now()-lastBrain.observedAt>90000){clearBrain('Прогноз устарел')}paintMarket();paintTradeSample();renderDecision()},5000);
setInterval(()=>paintTimers(),1000);
// Preserve only the opt-in display preference across reloads in this tab.
try{if(globalThis.sessionStorage?.getItem('bingx-desktop-live')==='1')$('liveEnabled').checked=true}catch{}
$('liveEnabled').onchange=()=>{try{globalThis.sessionStorage?.setItem('bingx-desktop-live',$('liveEnabled').checked?'1':'0')}catch{}syncLive(true);microTick()};
document.addEventListener?.('securitypolicyviolation',e=>{if(e.violatedDirective==='connect-src'&&String(e.blockedURI).startsWith('wss://open-api-swap.bingx.com'))console.error('BINGX_WS_CSP',e.violatedDirective,e.blockedURI,e.originalPolicy)});
document.addEventListener?.('visibilitychange',()=>{syncLive(true);syncMicro();microTick()});
window.addEventListener('offline',()=>{resetPriceTint();liveClient.stop();clearRestLive();renderLive();syncMicro();microTick()});window.addEventListener('online',()=>{syncLive(true);syncMicro()});
setInterval(()=>{if(!liveKey||document.hidden)return;if(!liveAllowed()){syncLive();return}renderLive();if(navigator.onLine!==false)pollRestLive();const now=Date.now(),s=liveClient.snapshot();if(navigator.onLine!==false&&(!s.connected||!s.bar||!s.price)&&now-lastLiveConnect>20000){lastLiveConnect=now;liveClient.start(selected,interval)}if($('auto').checked&&!busy&&chartAt&&chartAt<Math.floor((now-1000)/LIVE_INTERVALS[interval])*LIVE_INTERVALS[interval]&&now-lastClosedRetry>30000&&now>=restBackoffUntil){lastClosedRetry=now;refresh(false)}},1000);
refresh();
