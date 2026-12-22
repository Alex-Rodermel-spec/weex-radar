// Read-only chart projection of the owner #347 paper ledger. No SMART substitution.
let snapshot=null;
const pos=x=>Number.isFinite(x)&&x>0,stamp=x=>Number.isSafeInteger(x)?new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Berlin',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(x):'—';
const fmt=x=>Number.isFinite(x)?new Intl.NumberFormat('ru-RU',{maximumSignificantDigits:9}).format(x):'—';
export function setPaperSnapshot(data){snapshot=data??null;}
export function paperTraceFor(symbol,now=Date.now(),data=snapshot){
 const isNew=!!data?.paper420,p=isNew?data.paper420:data?.unifiedPilot;
 if(p?.policy!==(isNew?'weex-paper-epoch-420-v1':'weex-unified-paper-347-v1')||p.notTrade!==true||p.ordersSent!==0||!Number.isSafeInteger(data.completedAt)||data.completedAt>now)return null;
 const ok=x=>x.symbol===symbol&&typeof x.id==='string'&&pos(x.entryPrice)&&Number.isSafeInteger(x.entryAt)&&x.entryAt<=data.completedAt;
 const open=(p.positions??[]).filter(ok).map(x=>({...x,direction:x.d===1?'LONG':'SHORT',closed:false,net:x.markNetBeforeFunding}));
 const closed=(p.history??[]).filter(x=>ok(x)&&['LONG','SHORT'].includes(x.direction)&&pos(x.exitPrice)&&Number.isSafeInteger(x.exitAt)&&x.exitAt>=x.entryAt&&x.exitAt<=data.completedAt).map(x=>({...x,closed:true,net:x.netBeforeFunding}));
 const current=open.at(-1)??null,last=closed.at(-1)??null;
 return {current,last,shown:current??last,fresh:data.state==='FRESH'&&now-data.completedAt<=180000,at:data.completedAt,ledgerState:p.state,currency:isNew?'EUR':'USD',epoch420:isNew};
}
export function paperMarkers(trace,rows,duration){
 const s=trace?.shown;if(!s||!Array.isArray(rows)||!Number.isFinite(duration)||duration<=0)return [];
 const buy=s.direction==='LONG',out=[];
 for(const [kind,action,at,price] of [['ENTRY',buy?'BUY':'SELL',s.entryAt,s.entryPrice],['EXIT',buy?'SELL':'BUY',s.exitAt,s.exitPrice]]){
  if(!pos(price)||!Number.isSafeInteger(at))continue;
  // TIME and stop-at-close observations refer to the candle ending at exitAt.
  // TARGET may be an opening-gap or intrabar result: plot recorded timestamp only.
  const instant=kind==='EXIT'&&['TIME','STOP','PROTECTED_STOP'].includes(s.reason)?at-1:at;
  let index=rows.findIndex(b=>Number.isSafeInteger(b.time)&&instant>=b.time&&instant<b.time+duration);
  if(index<0&&kind==='EXIT'&&rows.at(-1)?.time+duration===instant)index=rows.length-1;
  if(index>=0)out.push({kind,action,at,price,index,paper:true,...(trace.epoch420?{epoch420:true}:{})});
 }
 return out;
}
export function renderPaperTrace(root,t,markers=[]){
 const e=(tag,text,cls)=>{const a=document.createElement(tag);a.textContent=text;if(cls)a.className=cls;return a;};
 root.replaceChildren(e('h3','ЕДИНЫЙ ВИРТУАЛЬНЫЙ ТРЕЙДЕР'));
 if(!t){root.append(e('p','Нет подтверждённого снимка активного счёта.','muted'));return;}
 if(!t.fresh)root.append(e('p','Сохранённый снимок · данные устарели','neutral'));
 const s=t.shown;if(!s){root.append(e('p','Для выбранного рынка нет позиции или закрытой сделки.','muted'));return;}
 root.append(e('b',s.direction+' · '+(s.closed?'закрытая сделка':'открытая позиция'),s.direction==='LONG'?'green':'red'));
 const row=(name,a,p)=>{const d=e('div','','trace-row');d.append(e('b',name),e('span',stamp(a)),e('b',fmt(p)));return d;};
 root.append(row(s.direction==='LONG'?'BUY IN':'SELL IN',s.entryAt,s.entryPrice));
 if(s.partialAt)root.append(row('TP1 · 50%',s.partialAt,s.take1));
 if(s.closed)root.append(row('EXIT · '+(s.direction==='LONG'?'SELL':'BUY'),s.exitAt,s.exitPrice),e('small','Причина: '+(s.reason??'—')));
 else root.append(e('small','Цена на снимке: '+fmt(s.mark)));
 root.append(e('p','SL '+fmt(s.activeStop??s.stop)+' · TP '+fmt(s.target)));
 root.append(e('b','Результат до funding: '+(Number.isFinite(s.net)?(s.net>0?'+':'')+s.net.toFixed(2)+(t.epoch420?' €':' $'):'—'),s.net>0?'green':s.net<0?'red':'muted'));
 if(markers.length<(s.closed?2:1))root.append(e('small','Часть отметок вне видимой области. Точные время и цена сохранены выше.'));
 root.append(e('small','Берлин · только модельные сделки. SMART SCENARIO ниже — отдельное исследование.'));
}
