// Read-only bridge audit. Never creates orders, alerts, portfolio positions or balances.
import {consolidateMaster} from './master-quality.mjs';
import {entryReasons,riskPlan} from './auto-trader-72h.mjs';
const M=60000,POLICY='scenario-portfolio-bridge-v1',LIMIT=96;
const finite=Number.isFinite,validTime=t=>Number.isSafeInteger(t)&&t>0;
const key=(symbol,p)=>[symbol,p.direction,p.entryAt??p.first].join('/');
const clean=(p,symbol)=>({symbol,direction:p.direction,entryAt:p.entryAt??p.first,entry:finite(p.paperEntry)?p.paperEntry:null,exit:finite(p.exit)?p.exit:null,exitAt:validTime(p.exitAt)?p.exitAt:null,netBps:finite(p.netBps)?p.netBps:null,mark:finite(p.mark)?p.mark:null,markNetBps:finite(p.markNetBps)?p.markNetBps:null,reason:p.reason??null});
function check(p,row,inputs,slot,now,portfolio){
 if(!portfolio||portfolio.state!=='RUNNING'||!validTime(portfolio.endAt))return {status:'PORTFOLIO_UNAVAILABLE',reasons:[],riskLeverages:[]};
 const fresh=(inputs??[]).filter(i=>Number.isSafeInteger(i?.slot)&&i.slot<=slot&&slot-i.slot<=2*M&&finite(i.observedAt)&&i.observedAt<=now&&now-i.observedAt<=2*M).sort((a,b)=>b.slot-a.slot);
 for(const input of fresh){
  const q=consolidateMaster(input);
  if(q.conflicts.includes(row.symbol))return {status:'DIRECTION_CONFLICT',reasons:['RECEIPT_CONFLICT'],riskLeverages:[]};
  const a=q.anchors.find(x=>x.symbol===row.symbol);
  if(!a)continue;
  if(a.d!==p.d)return {status:'DIRECTION_CONFLICT',reasons:['OPPOSITE_COMMON_DIRECTION'],riskLeverages:[],sources:a.sources};
  if(a.first!==p.first)return {status:'DIFFERENT_ENTRY_TIME',reasons:['ENTRY_TIME_MISMATCH'],riskLeverages:[],sources:a.sources,commonEntryAt:a.first};
  const reasons=entryReasons(a,row,slot,now,portfolio.endAt);
  const riskLeverages=portfolio.accounts.map(x=>x.leverage).filter(l=>!!riskPlan(l,row.book?.spreadBps));
  return {status:reasons.length?'COMMON_GATE_REJECTED':riskLeverages.length?'COMMON_GATE_PASSED':'RISK_PLAN_UNAVAILABLE',reasons,riskLeverages,sources:a.sources,commonEntryAt:a.first};
 }
 return {status:'NO_MATCHING_COMMON_RECEIPT',reasons:[],riskLeverages:[]};
}
function linkedAccounts(portfolio,p){
 if(!Array.isArray(portfolio?.accounts))return null;
 const matches=x=>x.symbol===p.symbol&&(x.first??x.entryAt)===p.entryAt&&(x.direction===p.direction||x.d===(p.direction==='LONG'?1:-1));
 return portfolio.accounts.filter(a=>Object.values(a.active??{}).some(matches)||Object.values(a.unresolved??{}).some(matches)||(a.recent??[]).some(matches)).map(a=>a.leverage);
}
export function stepScenarioBridge(prior,rows,inputs,slot,now,portfolio){
 if(prior?.policy===POLICY&&prior.slot>=slot)return prior;
 const s=prior?.policy===POLICY?structuredClone(prior):{policy:POLICY,since:now,slot:slot-M,cycles:0,missingCycles:0,trimmed:0,records:{}};
 s.cycles++;s.missingCycles+=Math.max(0,(slot-s.slot)/M-1);s.slot=slot;
 for(const row of rows){
  const l=row.lifecycle;
  if(l?.available!==true||l.observedAt!==row.at||!finite(row.at)||row.at>now||now-row.at>M)continue;
  const put=(p,status,legacy=false)=>{
   if(!p||!['LONG','SHORT'].includes(p.direction)||!validTime(p.entryAt??p.first))return;
   const k=key(row.symbol,p),old=s.records[k];
   // A previous completed outcome can be displayed but never credited to the portfolio.
   const atTrigger=!legacy&&status==='WAIT_ENTRY'&&p.triggerObservedAt>=s.since&&p.triggerObservedAt<=now&&now-p.triggerObservedAt<M&&p.first>now&&[1,-1].includes(p.d);
   const audit=old?.audit??(atTrigger?check(p,row,inputs,slot,now,portfolio):{status:'NOT_CHECKED_AT_TRIGGER',reasons:[],riskLeverages:[]});
   const next={...clean(p,row.symbol),id:k,state:status,observedAt:row.at,firstSeenAt:old?.firstSeenAt??now,audit,costWarning:typeof p.costWarning==='boolean'?p.costWarning:old?.costWarning??null,linkedLeverages:linkedAccounts(portfolio,clean(p,row.symbol)),historicalSnapshot:old?.historicalSnapshot??!atTrigger};
   if(old?.state==='CLOSED'&&status!=='CLOSED')return;
   if(old?.linkedLeverages?.length&&next.linkedLeverages)next.linkedLeverages=[...new Set([...old.linkedLeverages,...next.linkedLeverages])].sort((a,b)=>a-b);
   s.records[k]=next;
  };
  if(l.lastOutcome)put(l.lastOutcome,'CLOSED',true);
  const p=l.scenario;
  if(p?.state==='WAIT_ENTRY')put(p,'WAIT_ENTRY');
  if(p?.state==='ACTIVE')put(p,'OPEN');
  if(['EXIT','COMPLETE'].includes(p?.state)&&finite(p.netBps)&&validTime(p.exitAt))put(p,'CLOSED');
  if(p?.state==='CANCELLED'&&s.records[key(row.symbol,p)])put(p,'CANCELLED');
 }
 const all=Object.values(s.records).sort((a,b)=>b.entryAt-a.entryAt||a.id.localeCompare(b.id));
 for(const r of all.slice(LIMIT)){delete s.records[r.id];s.trimmed++;}
 return s;
}
export function scenarioBridgeView(s,now){
 if(s?.policy!==POLICY)return null;
 const records=Object.values(s.records).sort((a,b)=>b.entryAt-a.entryAt||a.id.localeCompare(b.id)).map(r=>({...r,fresh:now>=r.observedAt&&now-r.observedAt<=3*M}));
 const closed=records.filter(r=>r.state==='CLOSED'&&finite(r.netBps)),forward=records.filter(r=>!r.historicalSnapshot),counts={};
 for(const r of forward)counts[r.audit.status]=(counts[r.audit.status]??0)+1;
 return {policy:POLICY,since:s.since,slot:s.slot,cycles:s.cycles,missingCycles:s.missingCycles,trimmed:s.trimmed,notTrade:true,changesPortfolio:false,ordersSent:0,notificationsSent:0,forwardCount:forward.length,forwardGateCounts:counts,closedCount:closed.length,openCount:records.filter(r=>r.state==='OPEN'&&r.fresh).length,records,notes:'Scenario model results only, in bps, no separate balance or retroactive credits. Existing common gate evaluated only at fresh trigger with matching symbol, direction and entry time. Risk plan check is not capital allocation; linked accounts indicate matching opportunity, not proof of same exit. Historical snapshots are excluded from prospective gate statistics.'};
}
