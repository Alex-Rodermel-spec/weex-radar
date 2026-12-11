// Read-only mobile presentation. Never combine alternative and control accounts.
const finite=Number.isFinite;
export const euro=n=>finite(n)?new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'}).format(n):'—';
export const signedEuro=n=>finite(n)?(n>0?'+':'')+euro(n):'—';
export const number=n=>finite(n)?String(n):'—';
export function mobileView(data,now){
 const fresh=data?.state==='FRESH'&&finite(data.completedAt)&&data.completedAt<=now+1000&&now-data.completedAt<=180000;
 if(!data||!['FRESH','STALE'].includes(data.state))return {fresh:false,available:false};
 const all=data.allSignals,portfolio=Array.isArray(all?.accounts)&&all.accounts.length===5&&all.notTrade===true&&all.initialEur===250?all:null;
 // Do not silently substitute control balance when the requested branch is missing.
 const accounts=portfolio?.accounts??[],positions=accounts.flatMap(a=>(a.positions??[]).map(p=>({...p,leverage:a.leverage})));
 const control=data.autoTrader,history=[];
 // Carry-history is in the original pilot; include only entries closed before
 // the fork, not subsequent control results.
 if(portfolio&&finite(portfolio.since))for(const a of control?.accounts??[])for(const h of a.history??[])if(finite(h.exitAt)&&h.exitAt<=portfolio.since)history.push({...h,leverage:a.leverage,first:h.entryAt,entry:h.entryPrice,source:'До перехода'});
 for(const a of accounts)for(const h of a.recent??[])history.push({...h,leverage:a.leverage,source:'ALL SIGNALS'});
 history.sort((a,b)=>b.exitAt-a.exitAt||a.leverage-b.leverage);
 return {available:true,fresh,completedAt:data.completedAt,commit:data.commit,portfolio,accounts,positions,history,recorded:data.recorded,configured:data.configured,cycles:control?.cycles,missingCycles:control?.missingCycles,research:portfolio?.research,early:data.entryExitStudy?.early?.pending,missed:data.entryExitStudy?.missed?.n,protection:data.entryExitStudy?.protection?.cohorts,news:data.news,controlBalance:Array.isArray(control?.accounts)&&control.accounts.every(a=>finite(a.balance))?control.accounts.reduce((n,a)=>n+a.balance,0):null};
}
