// Existing market-memory cycle: canonical common decision audit, not a new portfolio.
// No orders, alerts, portfolio changes, paid calls or additional market requests.
import {createHash} from 'node:crypto';
import {MEMORY_SYMBOLS,memoryGroup} from '../memory-universe.mjs';
import {consolidateMaster} from './master-quality.mjs';
import {unifiedRoutes} from './unified-entry-policy.mjs';
const M=60000,POLICY='weex-canonical-decision-v1';
const known=new Set(['RADAR','FORECAST','FOLLOWER','SMART_SCENARIO','WEDGE','TRIANGLE','EARLY_WEDGE','RETEST','EARLY','MASTER','MTF','CORE']);
const source=p=>known.has(p.source)?p.source:'OTHER';
const receiptSources=p=>Array.isArray(p.receiptSources)?p.receiptSources.filter(x=>['RADAR','FORECAST','FOLLOWER'].includes(x)):[];
const provenance=p=>[source(p),...receiptSources(p)];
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
// Audit evidence independently of directional agreement. An empty candidate
// snapshot cannot prove that the underlying source ran or returned no signal.
const AUDIT_SOURCES=['RADAR','FORECAST','FOLLOWER'];
function auditSource(raw,valid,key){
 const direct=valid.filter(p=>p.source===key).length;
 const declared=valid.filter(p=>receiptSources(p).includes(key)).length;
 const aligned=valid.filter(p=>['ALIGNED','CONFLICT','MIXED'].includes(p.receipts?.[key])).length;
 const invalid=raw.filter(p=>!valid.includes(p)&&(p?.source===key||receiptSources(p??{}).includes(key)||['ALIGNED','CONFLICT','MIXED'].includes(p?.receipts?.[key]))).length;
 return {direct,declared,alignmentEvidence:aligned,invalid,state:direct?'DIRECT_RECEIPT':declared?'DECLARED_PROVENANCE':aligned?'ALIGNMENT_ONLY':invalid?'INVALID_RECEIPT':'NO_EVIDENCE',scanState:'UNKNOWN'};
}
export function canonicalDecisions(inputs,rows,partialMarkets,slot,now){
 if(!int(slot)||slot%M||!int(now)||now<slot||now>=slot+M)return {policy:POLICY,slot,observedAt:now,state:'INVALID_CYCLE_TIME',notTrade:true,ordersSent:0,decisions:[]};
 const validInputs=(inputs??[]).filter(x=>validInput(x,slot,now));
 // A later no-candidate observation must not suppress a still-valid candidate
 // from the preceding minute. Keep the existing selection order for candidates.
 const nonempty=validInputs.filter(x=>x.observation!=='NO_CANDIDATES');
 const candidates=(nonempty.length?nonempty:validInputs).sort((a,b)=>b.slot-a.slot);
 const newest=candidates[0],ambiguous=!!newest&&candidates.filter(x=>x.slot===newest.slot).length>1;
 const input=ambiguous?null:newest;
 const full=new Map(),partial=new Set((partialMarkets??[]).map(r=>r.symbol));
 for(const row of rows??[])full.set(row.symbol,full.has(row.symbol)?null:row);
 const decisions=MEMORY_SYMBOLS.map(symbol=>{
  const row=full.get(symbol),raw=input?.rows.filter(p=>p?.symbol===symbol)??[],valid=raw.filter(p=>validReceipt(p,input));
  const sources=uniq(valid.flatMap(provenance)),directions=uniq(valid.map(p=>p.direction)),times=uniq(valid.map(p=>p.entryAt));
  const observedReceiptSources=uniq(valid.flatMap(provenance).filter(x=>['RADAR','FORECAST','FOLLOWER'].includes(x)));
  const directReceiptSources=uniq(valid.map(source).filter(k=>AUDIT_SOURCES.includes(k)));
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
  return {symbol,group:memoryGroup(symbol),id:direction&&first!==null?hash([POLICY,symbol,direction,first]):null,direction,entryAt:first,observedAt:input?.observedAt??null,nextCheckAt:slot+M,sources,observedReceiptSources,directReceiptSources,receiptStates,lineage,rawCount:raw.length,validCount:valid.length,scenarioReceipt:sources.includes('SMART_SCENARIO'),routes,state:reasons.length?'NOT_READY':'CANDIDATE_WATCH',reasons,tradeReady:false};
 });
 const counts={};for(const d of decisions)for(const reason of d.reasons)counts[reason]=(counts[reason]??0)+1;
 const sourceAudit={inputState:input?'OBSERVED':ambiguous?'AMBIGUOUS_INPUT':'COMMON_INPUT_MISSING',inputRows:input?.rows.length??null,receiptHistory:Object.fromEntries(AUDIT_SOURCES.map(k=>[k,typeof input?.receiptHistory?.[k]==='boolean'?input.receiptHistory[k]:null])),marketsWithCandidates:decisions.filter(d=>d.rawCount>0).length,sources:Object.fromEntries(AUDIT_SOURCES.map(key=>[key,{directMarkets:0,declaredMarkets:0,alignmentMarkets:0,invalidMarkets:0,noEvidenceMarkets:0,scanState:'UNKNOWN'}]))};
 for(const d of decisions){
  const raw=input?.rows.filter(p=>p?.symbol===d.symbol)??[],valid=raw.filter(p=>validReceipt(p,input));
  for(const key of AUDIT_SOURCES){const a=auditSource(raw,valid,key),s=sourceAudit.sources[key];if(a.direct)s.directMarkets++;if(a.declared)s.declaredMarkets++;if(a.alignmentEvidence)s.alignmentMarkets++;if(a.invalid)s.invalidMarkets++;if(a.state==='NO_EVIDENCE')s.noEvidenceMarkets++;}
 }
 return {policy:POLICY,slot,observedAt:now,inputSlot:input?.slot??null,state:input?'OBSERVED':ambiguous?'AMBIGUOUS_INPUT':'COMMON_INPUT_MISSING',configured:MEMORY_SYMBOLS.length,counts,sourceAudit,decisions,notTrade:true,ordersSent:0,changesLiveSignals:false};
}
export function canonicalDecisionView(s,now){
 if(s?.policy!==POLICY||!int(s.observedAt)||s.observedAt>now)return null;
 return {...s,state:now-s.observedAt>=2*M?'STALE':s.state};
}

// Persistent shared signal lifecycle; only recorded SMART model fills are linked.
// Common-only receipts without an execution record are never invented as fills.
const LIFE='weex-canonical-lifecycle-v1',MAX_RECORDS=160;
const terminal=new Set(['MODEL_CLOSED','CANCELLED','ENTRY_UNCONFIRMED','MODEL_OUTCOME_UNAVAILABLE']);
const positive=x=>Number.isFinite(x)&&x>0;
const decisionId=(symbol,direction,first)=>hash([POLICY,symbol,direction,first]);
export function stepCanonicalLifecycle(prior,canonical,rows,slot,now){
 if(!int(slot)||slot%M||!int(now)||now<slot||now>=slot+M)return prior??null;
 if(prior?.policy===LIFE&&prior.slot>=slot)return prior;
 const s=prior?.policy===LIFE?structuredClone(prior):{policy:LIFE,since:now,slot:slot-M,records:{},cycles:0,missingCycles:0,trimmed:0};
 s.cycles++;s.missingCycles+=Math.max(0,(slot-s.slot)/M-1);s.slot=slot;s.observedAt=now;
 const ds=new Map((canonical?.decisions??[]).map(d=>[d.symbol,d]));
 const rowMap=new Map();for(const r of rows??[])rowMap.set(r.symbol,rowMap.has(r.symbol)?null:r);
 const fresh=r=>r?.lifecycle?.available===true&&r.lifecycle.observedAt===r.at&&int(r.at)&&r.at>=slot&&r.at<=now;
 const put=(symbol,direction,first)=>{const id=decisionId(symbol,direction,first);return s.records[id]??={id,symbol,direction,entryAt:first,firstSeenAt:now,state:'WAIT_ENTRY_CHECK',sources:[],lineage:[],reasons:[],modelOnly:true,commonState:'NO_COMMON_RECEIPT'};};
 // Register current prospective common decisions and actual SMART triggers only.
 for(const d of ds.values()){
  if(d.state!=='CANDIDATE_WATCH'||!d.id||!int(d.entryAt)||d.entryAt<=now)continue;
  const p=put(d.symbol,d.direction,d.entryAt);if(terminal.has(p.state))continue;
  p.sources=uniq([...p.sources,...d.sources]);p.lineage=uniq([...p.lineage,...d.lineage]).slice(0,100);p.commonState='CANDIDATE_WATCH';p.reasons=[];p.receiptStates=d.receiptStates;p.routes=d.routes;
 }
 for(const [symbol,r] of rowMap){
  if(!MEMORY_SYMBOLS.includes(symbol)||!fresh(r))continue;
  const q=r.lifecycle.scenario;
  if(q?.state!=='WAIT_ENTRY'||!['LONG','SHORT'].includes(q.direction)||!int(q.first)||q.first%M||q.first<=now||!int(q.triggerObservedAt)||q.triggerObservedAt<s.since||q.triggerObservedAt>now||now-q.triggerObservedAt>=M)continue;
  const p=put(symbol,q.direction,q.first);if(terminal.has(p.state))continue;
  p.sources=uniq([...p.sources,'SMART_SCENARIO']);p.scenarioLinked=true;p.stop=positive(q.stop)?q.stop:null;p.tp1=positive(q.take1)?q.take1:null;p.tp2=positive(q.take2)?q.take2:null;
 }
 for(const p of Object.values(s.records)){
  if(terminal.has(p.state))continue;
  const d=ds.get(p.symbol),r=rowMap.get(p.symbol),q=fresh(r)?r.lifecycle.scenario:null,o=fresh(r)?r.lifecycle.lastOutcome:null;
  const match=x=>x&&x.direction===p.direction&&(x.entryAt??x.first)===p.entryAt;
  // Do not turn a standalone SMART observation into a confirmed common entry.
  if(d&&d.id===p.id){p.commonState=d.state;p.reasons=d.reasons;p.sources=uniq([...p.sources,...d.sources]);p.receiptStates=d.receiptStates;p.routes=d.routes;}
  else if(d?.reasons?.some(x=>['DIRECTION_CONFLICT','ENTRY_TIME_CONFLICT','RECEIPT_ALIGNMENT_CONFLICT','RECEIPT_ID_CONFLICT'].includes(x))||d?.direction&&d.direction!==p.direction){
   p.commonState='NOT_READY';p.reasons=uniq([...d.reasons,'COMMON_SIGNAL_CONFLICT']);
  }
  if(p.scenarioLinked){
   const closed=match(q)&&['EXIT','COMPLETE'].includes(q.state)?q:match(o)?o:null;
   if(closed&&positive(closed.paperEntry)&&positive(closed.exit)&&int(closed.exitAt)&&closed.exitAt>=p.entryAt&&closed.exitAt<=now&&Number.isFinite(closed.netBps)){
    Object.assign(p,{state:'MODEL_CLOSED',entryPrice:closed.paperEntry,exitPrice:closed.exit,exitAt:closed.exitAt,netBps:closed.netBps,exitReason:closed.reason,updatedAt:now,nextCheckAt:null});continue;
   }
   if(match(q)&&q.state==='ACTIVE'&&positive(q.paperEntry)&&p.entryAt<=now){
    Object.assign(p,{state:'MODEL_ACTIVE',entryPrice:q.paperEntry,mark:positive(q.mark)?q.mark:null,markNetBps:Number.isFinite(q.markNetBps)?q.markNetBps:null,updatedAt:now,nextCheckAt:slot+M});continue;
   }
   if(match(q)&&q.state==='CANCELLED'){p.state='CANCELLED';p.exitReason=q.reason;p.updatedAt=now;continue;}
   if(p.state==='MODEL_ACTIVE'&&now>=p.entryAt+33*M){p.state='MODEL_OUTCOME_UNAVAILABLE';p.updatedAt=now;continue;}
   if(p.state==='WAIT_ENTRY_CHECK'&&now>=p.entryAt+3*M){p.state='ENTRY_UNCONFIRMED';p.updatedAt=now;continue;}
  }else if(p.commonState==='NOT_READY'&&now<p.entryAt){p.state='CANCELLED';p.exitReason='COMMON_SIGNAL_CONFLICT';p.updatedAt=now;continue;}
  else if(now>=p.entryAt+3*M){p.state='ENTRY_UNCONFIRMED';p.exitReason='NO_LINKED_EXECUTION_RECORD';p.updatedAt=now;continue;}
  p.updatedAt=now;p.nextCheckAt=slot+M;
 }
 const list=Object.values(s.records).sort((a,b)=>Number(terminal.has(a.state))-Number(terminal.has(b.state))||b.entryAt-a.entryAt||a.id.localeCompare(b.id));
 for(const p of list.slice(MAX_RECORDS)){delete s.records[p.id];s.trimmed++;}
 return s;
}
export function canonicalLifecycleView(s,now){
 if(s?.policy!==LIFE||!int(s.observedAt)||s.observedAt>now)return null;
 const records=Object.values(s.records).sort((a,b)=>b.entryAt-a.entryAt||a.id.localeCompare(b.id)),counts={};
 for(const p of records)counts[p.state]=(counts[p.state]??0)+1;
 return {policy:LIFE,state:now-s.observedAt>=2*M?'STALE':'OBSERVED',since:s.since,slot:s.slot,observedAt:s.observedAt,cycles:s.cycles,missingCycles:s.missingCycles,trimmed:s.trimmed,counts,records,notTrade:true,ordersSent:0,changesPortfolio:false,changesLiveSignals:false};
}

