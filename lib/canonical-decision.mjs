// Existing market-memory cycle: canonical common decision audit, not a new portfolio.
// No orders, alerts, portfolio changes, paid calls or additional market requests.
import {createHash} from 'node:crypto';
import {MEMORY_SYMBOLS,memoryGroup} from '../memory-universe.mjs';
import {consolidateMaster} from './master-quality.mjs';
import {unifiedRoutes} from './unified-entry-policy.mjs';
const M=60000,POLICY='weex-canonical-decision-v1';
const known=new Set(['RADAR','FORECAST','FOLLOWER','SMART_SCENARIO','WEDGE','TRIANGLE','EARLY_WEDGE','RETEST','EARLY','MASTER']);
const source=p=>known.has(p.source)?p.source:'OTHER';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0,32);
const int=Number.isSafeInteger,uniq=a=>[...new Set(a)].sort();
function validInput(x,slot,now){
 return x?.policy==='mega-confluence-v1'&&int(x.slot)&&x.slot%M===0&&x.slot<=slot&&slot-x.slot<=M&&int(x.observedAt)&&x.observedAt>=x.slot&&x.observedAt<x.slot+M&&x.observedAt<=now&&Array.isArray(x.rows)&&x.rows.length<=100;
}
function validReceipt(p,input){
 return p&&MEMORY_SYMBOLS.includes(p.symbol)&&['LONG','SHORT'].includes(p.direction)&&typeof p.id==='string'&&p.id.length>0&&p.id.length<=350&&int(p.at)&&p.at<=input.observedAt&&input.observedAt-p.at<=2*M&&p.decisionAt===input.observedAt&&int(p.entryAt)&&p.entryAt%M===0&&p.entryAt>=input.observedAt+M&&p.entryAt<=input.observedAt+2*M;
}
function alignment(rows,key){
 const a=rows.map(p=>p.receipts?.[key]).filter(x=>['ALIGNED','CONFLICT','MIXED','UNKNOWN'].includes(x));
 if(a.includes('MIXED')||a.includes('CONFLICT')&&a.includes('ALIGNED'))return 'MIXED';
 return a.includes('CONFLICT')?'CONFLICT':a.includes('ALIGNED')?'ALIGNED':'UNKNOWN';
}
export function canonicalDecisions(inputs,rows,partialMarkets,slot,now){
 if(!int(slot)||slot%M||!int(now)||now<slot||now>=slot+M)return {policy:POLICY,slot,observedAt:now,state:'INVALID_CYCLE_TIME',notTrade:true,ordersSent:0,decisions:[]};
 const candidates=(inputs??[]).filter(x=>validInput(x,slot,now)).sort((a,b)=>b.slot-a.slot);
 const newest=candidates[0],ambiguous=!!newest&&candidates.filter(x=>x.slot===newest.slot).length>1;
 const input=ambiguous?null:newest;
 const full=new Map(),partial=new Set((partialMarkets??[]).map(r=>r.symbol));
 for(const row of rows??[])full.set(row.symbol,full.has(row.symbol)?null:row);
 const decisions=MEMORY_SYMBOLS.map(symbol=>{
  const row=full.get(symbol),raw=input?.rows.filter(p=>p?.symbol===symbol)??[],valid=raw.filter(p=>validReceipt(p,input));
  const sources=uniq(valid.map(source)),directions=uniq(valid.map(p=>p.direction)),times=uniq(valid.map(p=>p.entryAt));
  const receiptStates=Object.fromEntries(['RADAR','FORECAST','FOLLOWER'].map(k=>[k,alignment(valid,k)]));
  const lineage=uniq(valid.map(p=>hash([source(p),p.id,p.at,p.direction,p.entryAt])));
  const spread=row?.book?.spreadBps,fresh=row&&int(row.at)&&row.at>=slot&&row.at<=now&&now-row.at<M;
  const reasons=[];
  if(!fresh)reasons.push(partial.has(symbol)?'PRICE_ONLY':'MARKET_DATA_UNAVAILABLE');
  if(fresh&&row.sessionPreference!=='IN_MODEL_SESSION')reasons.push('OUTSIDE_MODEL_SESSION');
  if(fresh&&(!Number.isFinite(spread)||spread<0||spread>20))reasons.push('SPREAD_OR_BOOK');
  if(!input)reasons.push(ambiguous?'AMBIGUOUS_INPUT':'COMMON_INPUT_MISSING');
  else if(!raw.length)reasons.push('NO_COMMON_RECEIPT');
  if(raw.length!==valid.length)reasons.push('INVALID_RECEIPT');
  if(directions.length>1)reasons.push('DIRECTION_CONFLICT');
  if(times.length>1)reasons.push('ENTRY_TIME_CONFLICT');
  if(Object.values(receiptStates).some(x=>x==='CONFLICT'||x==='MIXED'))reasons.push('RECEIPT_ALIGNMENT_CONFLICT');
  const byId=new Map();
  for(const p of valid){
   const signature=JSON.stringify([p.direction,p.entryAt,source(p),p.at]);
   if(byId.has(p.id)&&byId.get(p.id)!==signature&&!reasons.includes('RECEIPT_ID_CONFLICT'))reasons.push('RECEIPT_ID_CONFLICT');
   byId.set(p.id,signature);
  }
  const first=times.length===1?times[0]:null,direction=directions.length===1?directions[0]:null;
  if(first!==null&&first<=now)reasons.push('ENTRY_EXPIRED');
  let routes=null;
  if(valid.length&&directions.length===1&&times.length===1&&!reasons.includes('RECEIPT_ID_CONFLICT')){
   const ordered=[...valid].sort((a,b)=>source(a).localeCompare(source(b))||a.id.localeCompare(b.id));
   const a=consolidateMaster({...input,rows:ordered}).anchors[0];
   if(a){
    a.receipts=receiptStates;
    a.receiptConflict=a.receiptConflict||Object.values(receiptStates).some(x=>x==='MIXED'||x==='CONFLICT');
    routes=unifiedRoutes(a);
   }
  }
  return {symbol,group:memoryGroup(symbol),id:direction&&first!==null?hash([POLICY,symbol,direction,first]):null,direction,entryAt:first,observedAt:input?.observedAt??null,nextCheckAt:slot+M,sources,receiptStates,lineage,rawCount:raw.length,validCount:valid.length,scenarioReceipt:sources.includes('SMART_SCENARIO'),routes,state:reasons.length?'NOT_READY':'CANDIDATE_WATCH',reasons,tradeReady:false};
 });
 const counts={};for(const d of decisions)for(const reason of d.reasons)counts[reason]=(counts[reason]??0)+1;
 return {policy:POLICY,slot,observedAt:now,inputSlot:input?.slot??null,state:input?'OBSERVED':ambiguous?'AMBIGUOUS_INPUT':'COMMON_INPUT_MISSING',configured:MEMORY_SYMBOLS.length,counts,decisions,notTrade:true,ordersSent:0,changesLiveSignals:false};
}
export function canonicalDecisionView(s,now){
 if(s?.policy!==POLICY||!int(s.observedAt)||s.observedAt>now)return null;
 return {...s,state:now-s.observedAt>=2*M?'STALE':s.state};
}
