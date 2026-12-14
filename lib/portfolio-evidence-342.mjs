// #342 read-only risk/quality review; no control of live signals or frozen #341.
const M=60000,DAY=1440*M,STEP=5*M,COUNT=36,MIN=30;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(x=>Number.isFinite(x)&&x>0)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
export function alignedReturns(row,slot){
 const end=Math.floor(slot/STEP)*STEP,by=new Map();
 for(const b of row?.closedBars??[])by.set(b.t,by.has(b.t)?null:b);
 const m=new Map();
 for(let t=end-COUNT*STEP;t<end;t+=STEP){
  const a=Array.from({length:5},(_,i)=>by.get(t+i*M));
  if(!a.every((b,i)=>valid(b,t+i*M)))continue;
  m.set(t,Math.log(a[4].c/a[0].o));
 }
 return m;
}
export function pearsonPairs(a,b){
 const p=[...a].filter(([t])=>b.has(t)).map(([t,x])=>[x,b.get(t)]);
 if(p.length<MIN)return {n:p.length,r:null};
 const mx=p.reduce((s,x)=>s+x[0],0)/p.length,my=p.reduce((s,x)=>s+x[1],0)/p.length;
 let xx=0,yy=0,xy=0;for(const [x,y] of p){xx+=(x-mx)**2;yy+=(y-my)**2;xy+=(x-mx)*(y-my);}
 return {n:p.length,r:xx>1e-16&&yy>1e-16?Math.max(-1,Math.min(1,xy/Math.sqrt(xx*yy))):null};
}
export function correlationView(rows,slot){
 const a=rows.filter(r=>typeof r.symbol==='string'&&r.at<=slot+M&&r.at>=slot-M).map(r=>({symbol:r.symbol,returns:alignedReturns(r,slot)}));
 const pairs=[];for(let i=0;i<a.length;i++)for(let j=i+1;j<a.length;j++){
  const p=pearsonPairs(a[i].returns,a[j].returns);pairs.push({a:a[i].symbol,b:a[j].symbol,n:p.n,r:p.r});
 }
 const measured=pairs.filter(p=>Number.isFinite(p.r));
 return {policy:'correlation-observer-342-v1',slot,intervalMinutes:5,lookbackMinutes:180,minPaired:MIN,symbols:a.map(x=>({symbol:x.symbol,n:x.returns.size})),measuredPairs:measured.length,unknownPairs:pairs.length-measured.length,pairs,notTrade:true,automaticPromotion:false};
}
// Signed exposure similarity: long-long positive correlation or opposite-direction
// negative correlation can concentrate risk. Unknown pairs are not independent.
export function portfolioOverlap(candidate,positions,view){
 if(!candidate||![1,-1].includes(candidate.d)||typeof candidate.symbol!=='string')return {state:'INVALID'};
 let highest=null;
 for(const p of positions??[]){
  if(![1,-1].includes(p.d)||typeof p.symbol!=='string')return {state:'UNKNOWN'};
  if(p.symbol===candidate.symbol)return {state:'SAME_SYMBOL'};
  const x=view?.pairs?.find(q=>q.a===candidate.symbol&&q.b===p.symbol||q.b===candidate.symbol&&q.a===p.symbol);
  if(!Number.isFinite(x?.r))return {state:'UNKNOWN',symbol:p.symbol};
  const r=x.r*candidate.d*p.d;if(highest===null||r>highest.r)highest={symbol:p.symbol,r,n:x.n};
 }
 return {state:highest?.r>=.75?'CONCENTRATED':'MEASURED',highest,notTrade:true};
}
export function evidenceView(s){
 const h=s?.history??[],validRows=h.filter(x=>Number.isFinite(x.netBeforeFunding)&&Number.isSafeInteger(x.entryAt)&&Number.isSafeInteger(x.exitAt)&&x.exitAt>x.entryAt);
 const days=new Set(validRows.map(x=>Math.floor(x.exitAt/DAY))).size;
 const unknownFunding=validRows.filter(x=>x.fundingState!=='PUBLIC_HISTORY'||!Number.isFinite(x.estimatedFunding)).length;
 const net=unknownFunding?null:validRows.reduce((a,x)=>a+x.netBeforeFunding+x.estimatedFunding,0);
 const stress=unknownFunding||validRows.some(x=>!Number.isFinite(x.quantity)||!Number.isFinite(x.entryPrice)||!Number.isFinite(x.exitPrice))?null:net-validRows.reduce((a,x)=>a+x.quantity*(x.entryPrice+x.exitPrice)*.0005,0);
 const reasons=[];
 if(!s||s.state==='CHECKPOINT_LOST'||s.state==='INCOMPLETE'||s.unresolved)reasons.push('INCOMPLETE_CHECKPOINT');
 if(validRows.length<100)reasons.push('MIN_100_CLOSED_POSITIONS');
 if(days<20)reasons.push('MIN_20_UTC_DAYS');
 if(unknownFunding)reasons.push('FUNDING_UNCERTAIN');
 if(s?.cycles>0&&s.missingCycles/(s.cycles+s.missingCycles)>.05)reasons.push('COVERAGE');
 if(validRows.length!==h.length)reasons.push('INVALID_JOURNAL');
 if(net!==null&&net<=0)reasons.push('NONPOSITIVE_NET');
 if(stress!==null&&stress<=0)reasons.push('NONPOSITIVE_STRESS');
 return {policy:'profit-evidence-342-v1',state:reasons.length?'NOT_ESTABLISHED':'REVIEW_ONLY',n:validRows.length,days,net,stress,unknownFunding,reasons,criteria:'Minimum sample, dates, complete funding estimates, positive modeled net and stress are necessary, not sufficient. No independent fill or statistical guarantee.',notTrade:true,automaticPromotion:false};
}
export function summarizeCorrelation(s){
 if(!s)return null;
 const strongest=s.pairs.filter(p=>Number.isFinite(p.r)).sort((a,b)=>Math.abs(b.r)-Math.abs(a.r)).slice(0,20);
 return {...s,pairs:s.pairs,strongest,notTrade:true,note:'Matched closed 5m log open-close returns, 180m trailing; short sample, research only; unknown correlation is not zero. No change to #341.'};
}
