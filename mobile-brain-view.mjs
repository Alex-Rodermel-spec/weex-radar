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

 // Open positions only: pending plans are not filled trades.
export function openPositionsView(v){
 const available=!!v?.portfolio&&Array.isArray(v.accounts)&&v.accounts.length===5&&v.accounts.every(a=>Array.isArray(a.positions));
 if(!available)return {available:false,open:[],pending:null,net:null};
 const positions=v.accounts.flatMap(a=>a.positions.map(p=>({...p,leverage:a.leverage})));
 const open=positions.filter(p=>p.state==='OPEN').sort((a,b)=>(b.entryAt??0)-(a.entryAt??0)||a.leverage-b.leverage).map(p=>({...p,
  elapsed:finite(v.completedAt)&&finite(p.entryAt)&&v.completedAt>=p.entryAt?Math.floor((v.completedAt-p.entryAt)/1000):null
 }));
 return {available:true,open,pending:positions.filter(p=>p.state==='PENDING').length,net:open.every(p=>finite(p.netEur))?open.reduce((n,p)=>n+p.netEur,0):null};
}
export function elapsedText(seconds){
 if(!finite(seconds)||seconds<0)return '—';
 const n=Math.floor(seconds),m=Math.floor(n/60),h=Math.floor(m/60);
 return [h?String(h):null,String(m%60).padStart(2,'0'),String(n%60).padStart(2,'0')].filter(x=>x!==null).join(':');
}

 // Primary paper epoch is USD. Never substitute the legacy EUR ledger.
export const usd=n=>finite(n)?new Intl.NumberFormat('de-DE',{style:'currency',currency:'USD'}).format(n):'—';
export function primaryPaperView(data){
 const p=data?.megaPaper;
 if(!p||p.policy!=='weex-mega-paper-341-v1'||p.notTrade!==true||p.ordersSent!==0||p.initial!==250)return null;
 const balance=finite(p.balanceBeforeFunding)?p.balanceBeforeFunding:null;
 return {state:p.state,initial:p.initial,balance,net:balance===null?null:balance-p.initial,equity:p.equityBeforeFunding,drawdown:p.maxDrawdownBeforeFunding,cycles:p.cycles,missing:p.missingCycles,trades:p.trades,history:Array.isArray(p.history)?p.history:[],position:p.position??null,pending:p.pending??null,startAt:p.startAt,endAt:p.endAt,fundingBalance:p.balanceWithPublicFundingEstimate,fundingCoverage:p.publicFundingCoverage,ordersSent:p.ordersSent,halt:p.halt};
}

// Read-only journal: never roll model P/L into primaryPaperView.
export function unifiedExecutionView(data,now){
 const q=data?.canonicalExecution;
 if(q?.policy!=='canonical-execution-journal-v1'||q.notTrade!==true||q.ordersSent!==0||q.changesPortfolio!==false||!finite(q.observedAt)||q.observedAt>now||!Array.isArray(q.records))return null;
 const fresh=q.state==='OBSERVED'&&now-q.observedAt<120000;
 return {fresh,counts:q.counts??{},portfolioState:q.portfolioState,records:q.records.filter(r=>r.modelOnly===true&&r.portfolioState==='NOT_ALLOCATED'&&typeof r.id==='string')};
}

export function unifiedPilotMobileView(data){
 const p=data?.unifiedPilot;
 if(p?.policy!=='weex-unified-paper-347-v1'||p.notTrade!==true||p.ordersSent!==0||p.initial!==250)return null;
 const balance=finite(p.balanceBeforeFunding)?p.balanceBeforeFunding:null;
 return {...p,balance,net:balance===null?null:balance-p.initial,positions:Array.isArray(p.positions)?p.positions:[],pending:Array.isArray(p.pending)?p.pending:[],history:Array.isArray(p.history)?p.history:[]};
}

// UI only. Never count independent SMART/rehearsal observations as capital positions.
export function pilotTradeSections(p,completedAt){
 const arr=x=>Array.isArray(x)?x:[];
 const open=arr(p?.positions).map(x=>({...x,elapsed:finite(completedAt)&&finite(x.entryAt)&&completedAt>=x.entryAt?Math.floor((completedAt-x.entryAt)/1000):null}));
 return {open,pending:arr(p?.pending).slice().sort((a,b)=>(a.scheduledAt??Infinity)-(b.scheduledAt??Infinity)),history:arr(p?.history).slice().sort((a,b)=>b.exitAt-a.exitAt),openNet:!p||!finite(p.balance)||!open.every(x=>finite(x.markNetBeforeFunding))?null:open.reduce((n,x)=>n+x.markNetBeforeFunding,0)};
}
