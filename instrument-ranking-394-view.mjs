const $=id=>document.getElementById(id);
const finite=Number.isFinite,fmt=(n,d=1)=>finite(n)?n.toFixed(d).replace('.',','):'—';
const pct=n=>finite(n)?fmt(n)+'%':'—',bps=n=>finite(n)?(n>0?'+':'')+fmt(n/100,2)+'%':'—';
const money=n=>finite(n)?(n>0?'+':'')+'$'+fmt(n,2):'—';
const groups={CRYPTO:'Крипто',METALS:'Металлы',FX:'Валюта',EQUITY:'Акции'};
const time=t=>Number.isSafeInteger(t)?new Date(t).toLocaleString('ru-RU',{timeZone:'Europe/Berlin',dateStyle:'short',timeStyle:'short'}):'—';
let data=null;
function el(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
const tone=n=>n>0?'pos':n<0?'neg':'';
function metrics(c,m,source){
 if(!m){c.append(el('small','Нет источника'));return;}
 if(source==='forecast'){
  c.append(el('b',pct(m.favorablePct)),el('small',m.observed+' наблюд. · '+m.favorable+' верных'),el('small','Движение '+bps(m.meanSignedBps),tone(m.meanSignedBps)),el('small','Пропуски '+m.missing+' · ожидание '+m.pending+' · '+m.days+' дн.'));
 }else{
  c.append(el('b',bps(m.meanNetBps),tone(m.meanNetBps)),el('small',m.n+' сделок · WR '+pct(m.winPct)),el('small','Счёт '+money(m.netUSD)+' · стресс '+bps(m.meanStressBps),tone(m.meanStressBps)),el('small','Направление '+pct(m.favorablePct)+' · PF '+fmt(m.normalizedProfitFactor,2)));
 }
 if(m.sample!=='DESCRIPTIVE_SAMPLE')c.append(el('small',m.sample==='NO_OBSERVATIONS'?'Нет измерений':'Малая выборка','warn'));
}
function render(){
 const source=$('source').value,h=Number($('horizon').value),dir=$('direction').value,group=$('group').value;
 $('horizon').disabled=source==='paper';
 const r=data?.[source];$('rows').replaceChildren();$('stats').replaceChildren();
 $('method').textContent=source==='forecast'?'Сортировка: консервативный показатель доли верных прогнозов (Wilson), не доказательство точности. Направление оценивается по закрытой цене после публикации, без комиссий.':'Сортировка: средний результат с дополнительным стрессом исполнения на одинаковый номинал. Процент направления рассчитан по фактической модельной цене выхода, не по фиксированному горизонту.';
 if(!r){$('status').textContent=data?'Данные этого источника недоступны. Поддельных результатов нет.':'Нет данных. Нажмите «Обновить».';const row=el('tr'),cell=el('td','Источник недоступен');cell.colSpan=4;row.append(cell);$('rows').append(row);return;}
 const score=(m)=>finite(m?.sortScore)?m.sortScore:null;
 const display=data.universe.filter(m=>group==='ALL'||m.group===group).map(({symbol,group})=>{
  const v=r.markets[symbol]??{},l=source==='forecast'?v.LONG?.[h]:v.LONG,s=source==='forecast'?v.SHORT?.[h]:v.SHORT;
  const a=score(l),b=score(s),both=a!==null&&b!==null?Math.min(a,b):null;
  const ranking=dir==='BOTH'?both:dir==='LONG'?a:b;
  const count=m=>source==='forecast'?(m?.observed??0):(m?.n??0);
  return {symbol,group,l,s,ranking,count:dir==='BOTH'?Math.min(count(l),count(s)):count(dir==='LONG'?l:s)};
 }).sort((a,b)=>(b.ranking!==null)-(a.ranking!==null)||(a.ranking!==null&&b.ranking!==null?b.ranking-a.ranking:0)||b.count-a.count||a.symbol.localeCompare(b.symbol));
 $('status').textContent=(data.state==='PARTIAL'?'Часть источников недоступна · ':'')+'Сохранённые данные: '+time(data.generatedAt)+' (Германия).';
 const qualified=display.filter(x=>x.ranking!==null).length;
 $('stats').append(el('span','Показано '+display.length+' / '+data.configured),el('span','Достаточная выборка: '+qualified),el('span','Записей: '+r.records),el('span','Период: '+time(r.from)+' — '+time(r.to)));
 let rank=0;
 for(const v of display){
  const tr=el('tr'),n=el('td',v.ranking===null?'—':String(++rank)),symbol=el('th',v.symbol.replace(/USDT$/,''));symbol.scope='row';symbol.append(el('small',groups[v.group]??v.group));
  const l=el('td'),s=el('td');metrics(l,v.l,source);metrics(s,v.s,source);tr.append(n,symbol,l,s);$('rows').append(tr);
 }
}
async function load(){
 $('refresh').disabled=true;$('status').textContent='Загрузка сохранённых наблюдений…';
 try{
  const response=await fetch('/api/signals?mode=instrument-ranking',{cache:'no-store',signal:AbortSignal.timeout(20000)});
  const v=await response.json();
  if(!response.ok||v.policy!=='weex-instrument-ranking-394-v1'||v.notTrade!==true||v.ordersSent!==0||v.configured!==30||v.universe?.length!==30)throw Error('UNAVAILABLE');
  data=v;render();
 }catch{data=null;render();}finally{$('refresh').disabled=false;}
}
for(const id of ['source','horizon','direction','group'])$(id).onchange=render;
$('refresh').onclick=load;load();
