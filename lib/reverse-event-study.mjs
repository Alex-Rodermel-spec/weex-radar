// Fixed reverse-event study. Not a forecast, trading gate, or entry alert.
const M=60000,COST=26,LEADS=[1,3,5,10,15],HOLD=15,THRESHOLD=50;
const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const round=x=>x===null?null:Math.round(x*100)/100;
const sum=(a,k)=>a.reduce((s,b)=>s+b[k],0);
const sign=x=>x>0?1:x<0?-1:0;
const contiguous=a=>a.every((b,i)=>b&&(!i||b.t===a[i-1].t+M)&&[b.o,b.h,b.l,b.c,b.v,b.b].every(Number.isFinite)&&b.o>0&&b.c>0&&b.l>0&&b.h>=Math.max(b.o,b.c)&&b.l<=Math.min(b.o,b.c)&&b.v>=0&&b.b>=0&&b.b<=b.v);
const RULES=['FLOW','FLOW_ACCEL','QUIET_FLOW','OPPOSED_FLOW','VOLUME_FLOW','PRICE_MOMENTUM','COMPRESSION_FLOW'];
export function precursorFeatures(past,n){
 if(!LEADS.includes(n)||!Array.isArray(past)||past.length<45||!contiguous(past.slice(-45)))return null;
 const a=past.slice(-n),prior=past.slice(-2*n,-n),ref=past.slice(-n-30,-n),v=sum(a,'v'),pv=sum(prior,'v'),rv=sum(ref,'v');
 if(v<=0||pv<=0||rv<=0)return null;
 const flow=100*(sum(a,'b')/v-.5),accel=100*(sum(a,'b')/v-sum(prior,'b')/pv);
 const move=10000*(a.at(-1).c/a[0].o-1);
 const relativeVolume=v/n/(rv/30);
 const range=rs=>(Math.max(...rs.map(b=>b.h))-Math.min(...rs.map(b=>b.l)))/rs[0].o*10000;
 const width=range(a),old=mean(Array.from({length:Math.floor(30/n)},(_,i)=>range(ref.slice(i*n,(i+1)*n))));
 const compression=old>0?width/old:null;
 const d=Math.abs(flow)>=10?sign(flow):0;
 const votes={FLOW:d,FLOW_ACCEL:d&&d*accel>=10?d:0,
  QUIET_FLOW:d&&Math.abs(move)<=10?d:0,
  OPPOSED_FLOW:d&&d*move<=-5?-d:0,
  VOLUME_FLOW:d&&relativeVolume>=1.5?d:0,
  PRICE_MOMENTUM:Math.abs(move)>=5&&Math.abs(move)<=25?sign(move):0,
  COMPRESSION_FLOW:d&&compression!==null&&compression<=.6?d:0};
 return {flow,accel,move,relativeVolume,compression,votes};
}
export function reverseEventStudy(bars){
 const unavailable={available:false,ordersSent:0,liveChanges:0,readyForPromotion:false};
 if(!Array.isArray(bars)||bars.length<200||bars.length>1000)return unavailable;
 const cutoff=bars[Math.floor(bars.length*.6)].t,rows=[];
 for(let i=44;i+16<bars.length;i++){
  const at=bars[i].t+M;
  // Absolute UTC grid fixed before seeing outcomes; no overlap of 15m holds.
  if(at%(20*M)!==0)continue;
  const past=bars.slice(i-44,i+1),future=bars.slice(i+1,i+17);
  if(!contiguous([...past,...future]))continue;
  const features=Object.fromEntries(LEADS.map(n=>[n,precursorFeatures(past,n)]));
  if(Object.values(features).some(x=>!x))continue;
  // Full minute latency; event defined by subsequent fixed 15m close,
  // not maximum excursion or a hindsight-picked local minimum.
  const entry=future[1].o,exit=future[15].c;
  const gross=10000*(exit/entry-1),label=gross>=THRESHOLD?'UP':gross<=-THRESHOLD?'DOWN':'OTHER';
  rows.push({at,gross,label,features});
 }
 const panel=rs=>{
  const labels={UP:0,DOWN:0,OTHER:0};for(const r of rs)labels[r.label]++;
  const profiles=Object.fromEntries(LEADS.map(n=>[n,Object.fromEntries(Object.keys(labels).map(label=>{
   const selected=rs.filter(r=>r.label===label).map(r=>r.features[n]);
   return [label,{n:selected.length,...Object.fromEntries(['flow','accel','move','relativeVolume','compression'].map(k=>[k,round(mean(selected.map(x=>x[k]).filter(Number.isFinite)))]))}];
  }))]));
  const rules=Object.fromEntries(LEADS.flatMap(n=>RULES.map(rule=>{
   const chosen=rs.filter(r=>r.features[n].votes[rule]),net=chosen.map(r=>r.features[n].votes[rule]*r.gross-COST);
   const tp=chosen.filter(r=>r.features[n].votes[rule]*r.gross>=THRESHOLD).length;
   const fp=chosen.length-tp;
   return [n+'_'+rule,{n:chosen.length,tp,fp,positive:net.filter(x=>x>0).length,
    netSumBps:round(net.reduce((a,b)=>a+b,0)),meanNetBps:round(mean(net))}];
  })));
  return {anchors:rs.length,labels,profiles,rules};
 };
 return {...unavailable,available:rows.length>0,version:'reverse-event-fixed-grid-v1',cutoff,
  eventThresholdBps:THRESHOLD,costProxyBps:COST,delayMinutes:1,holdMinutes:HOLD,spacingMinutes:20,
  all:panel(rows),training:panel(rows.filter(r=>r.at+16*M<=cutoff)),holdout:panel(rows.filter(r=>r.at>=cutoff)),
  limitations:'One page of public minute candles; event is +/-50bps fixed future close, not exact onset or cause. Other anchors are controls, not cherry-picked. Features only use preceding closed bars. Fixed hypotheses, no optimization on holdout. Hypothetical next-open fills, 26bps cost proxy, no funding, real book/OI history, delivery or execution. Correlated markets and short sample; not proof of profit.'};
}
