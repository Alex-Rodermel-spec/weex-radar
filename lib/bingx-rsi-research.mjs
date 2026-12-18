// Frozen research only: separate geometric breakout, EMA and RSI predicates.
const pos=x=>Number.isFinite(x)&&x>0;
function ema(a,p){let n=a.slice(0,p).reduce((s,x)=>s+x,0)/p;for(let i=p;i<a.length;i++)n=a[i]*2/(p+1)+n*(1-2/(p+1));return n}
function rsi(a,p=14){let g=0,l=0;for(let i=1;i<=p;i++){const d=a[i]-a[i-1];g+=Math.max(d,0);l+=Math.max(-d,0)}g/=p;l/=p;for(let i=p+1;i<a.length;i++){const d=a[i]-a[i-1];g=(g*(p-1)+Math.max(d,0))/p;l=(l*(p-1)+Math.max(-d,0))/p}return l===0?(g===0?50:100):100-100/(1+g/l)}
export function breakoutDiagnostic(five,fifteen,n=12){
 if(five?.length<60||fifteen?.length<60||!five||!fifteen||!five.every(b=>[b.close,b.high,b.low].every(pos))||!fifteen.every(b=>pos(b.close)))return {stage:'DATA_UNAVAILABLE'};
 const last=five.at(-1),p=five.slice(-n-1,-1),upper=Math.max(...p.map(b=>b.high)),lower=Math.min(...p.map(b=>b.low)),d=last.close>upper?1:last.close<lower?-1:0,c=five.map(b=>b.close),h=fifteen.map(b=>b.close),e20=ema(c,20),e50=ema(c,50),t20=ema(h,20),t50=ema(h,50),r=rsi(c);
 const trend=d===1?e20>e50&&t20>t50&&h.at(-1)>t20:d===-1?e20<e50&&t20<t50&&h.at(-1)<t20:false;
 const emaOk=d===1?last.close>e20:d===-1?last.close<e20:false,rsiOk=d===1?r>=55&&r<=77:d===-1?r>=23&&r<=45:false;
 return {d,upper,lower,rsi:r,trend,emaOk,rsiOk,stage:!d?'NO_GEOMETRIC_BREAKOUT':!trend?'BREAKOUT_TREND_MISMATCH':!emaOk?'BREAKOUT_EMA_REJECTED':!rsiOk?'BREAKOUT_RSI_REJECTED':'BREAKOUT_RSI_PASSED'};
}
export function summarizeRsiComparison(rows){
 const valid=rows.filter(x=>x.state==='COMPLETE'),summ=a=>{let sum=0,peak=0,dd=0;for(const e of [...a].sort((a,b)=>a.exit-b.exit)){sum+=e.netBps;peak=Math.max(peak,sum);dd=Math.max(dd,peak-sum)}return {completed:a.length,positive:a.filter(x=>x.netBps>0).length,nonpositive:a.filter(x=>x.netBps<=0).length,late:a.filter(x=>x.late).length,sumNetBps:sum,drawdownBps:a.length?dd:null,maxAdverseBps:a.length?Math.max(...a.map(x=>x.adverseBps)):null,meanNetBps:a.length?sum/a.length:null}};
 const a=valid.filter(x=>x.rsiOk),b=valid;
 return {cohort:rows.length,completed:valid.length,missingOrPending:rows.length-valid.length,withRsi:summ(a),withoutRsi:summ(b),rejectedPositive:valid.filter(x=>!x.rsiOk&&x.netBps>0).length,rejectedNonpositive:valid.filter(x=>!x.rsiOk&&x.netBps<=0).length,method:'Only geometric 12-bar breakout + aligned trend + close EMA predicate; with original RSI window versus omit RSI; all other production gates NOT evaluated in this isolated comparison; fixed next-full-minute open and 15m hold; 20bps modeled costs; not signals'};
}
