// Desktop visualization only; confirmed local extremes, not trade signals.
export const EMA_PERIODS=Object.freeze([9,20,50,200]);
export function addDesktopEma(rows,periods=EMA_PERIODS){
 for(const p of periods){
  let v=0;
  for(let i=0;i<rows.length;i++){
   if(i<p)v+=rows[i].close/p;else v+=(rows[i].close-v)*2/(p+1);
   rows[i]['ema'+p]=i>=p-1?v:null;
  }
 }
 return rows;
}
export function chartStructure(rows,duration){
 const points=[];
 for(let i=2;i<rows.length-2;i++){
  const b=rows[i],neighbors=rows.slice(i-2,i+3).filter((_,j)=>j!==2);
  const low=neighbors.every(x=>b.low<x.low),high=neighbors.every(x=>b.high>x.high);
  if(low===high)continue;
  const p={kind:low?'LOW':'HIGH',time:b.time,price:low?b.low:b.high,confirmedAt:rows[i+2].time+duration};
  const prev=points.at(-1);
  if(prev?.kind===p.kind){if(low?p.price<prev.price:p.price>prev.price)points[points.length-1]=p;}
  else points.push(p);
 }
 const highs=points.filter(p=>p.kind==='HIGH').slice(-2),lows=points.filter(p=>p.kind==='LOW').slice(-2),end=rows.at(-1)?.time;
 let triangle=null,range=null;
 if(highs.length===2&&lows.length===2&&highs[1].price<highs[0].price&&lows[1].price>lows[0].price){
  const line=(p,t)=>p[0].price+(p[1].price-p[0].price)*(t-p[0].time)/(p[1].time-p[0].time);
  const start=Math.max(highs[0].time,lows[0].time),w0=line(highs,start)-line(lows,start),w=line(highs,end)-line(lows,end);
  if(end-start>=8*duration&&end-start<=50*duration&&w0>0&&w>0&&w<=.65*w0&&rows.filter(b=>b.time>=start).every(b=>b.close<=line(highs,b.time)&&b.close>=line(lows,b.time)))
   triangle={start,end,upperStart:line(highs,start),upperEnd:line(highs,end),lowerStart:line(lows,start),lowerEnd:line(lows,end)};
 }
 if(rows.length>=40){
  const recent=rows.slice(-10),prior=rows.slice(-40,-10);
  const bounds=a=>({low:Math.min(...a.map(b=>b.low)),high:Math.max(...a.map(b=>b.high))});
  const r=bounds(recent),p=bounds(prior),w=r.high-r.low;
  // Compare per-candle range averages as well as range width; not proof of accumulation.
  const avg=a=>a.reduce((s,b)=>s+b.high-b.low,0)/a.length;
  if(w>0&&w<=.5*(p.high-p.low)&&avg(recent)<=.75*avg(prior))
   range={start:recent[0].time,end:recent.at(-1).time,...r};
 }
 return {points,triangle,range,market:causalMarketStructure(rows,duration),notTrade:true,pivotRightBars:2};
}

// Fixed descriptive rules. Every event uses only candles closed by its decision time.
// Unlike the cosmetic ZigZag, the confirmation ledger is never rewritten.
export function causalMarketStructure(rows,duration){
 const pivots=[],breaks=[],levels={HIGH:null,LOW:null};
 let bias='NEUTRAL',broken={HIGH:null,LOW:null};
 for(let i=0;i<rows.length;i++){
  const b=rows[i],at=b.time+duration;
  // Only previously known levels may be broken by this candle.
  if(i>0){
   const prev=rows[i-1].close;
   for(const kind of ['HIGH','LOW']){
    const p=levels[kind];if(!p||broken[kind]===p.time)continue;
    const up=kind==='HIGH';
    if(up?prev<=p.price&&b.close>p.price:prev>=p.price&&b.close<p.price){
     const direction=up?'LONG':'SHORT',type=bias==='NEUTRAL'?'BREAK':bias===direction?'BOS':'CHoCH';
     breaks.push({type,direction,time:b.time,confirmedAt:at,price:b.close,level:p.price,levelConfirmedAt:p.confirmedAt});
     broken[kind]=p.time;bias=direction;
    }
   }
  }
  if(i<4)continue;
  const j=i-2,p=rows[j],others=rows.slice(j-2,j+3).filter((_,k)=>k!==2);
  const low=others.every(x=>p.low<x.low),high=others.every(x=>p.high>x.high);
  if(low===high)continue;
  const kind=low?'LOW':'HIGH',price=low?p.low:p.high,old=levels[kind];
  const label=!old?kind:price===old.price?(low?'EL':'EH'):low?(price>old.price?'HL':'LL'):(price>old.price?'HH':'LH');
  const v={kind,label,time:p.time,price,confirmedAt:at};pivots.push(v);levels[kind]=v;
 }
 const current=kind=>levels[kind]&&broken[kind]!==levels[kind].time?levels[kind]:null;
 return {pivots,breaks,bias,support:current('LOW'),resistance:current('HIGH'),notTrade:true};
}
