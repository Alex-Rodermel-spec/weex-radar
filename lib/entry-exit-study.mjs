// #314: independent prospective entry/exit study; never changes the pilot.
import {MEMORY_SYMBOLS} from '../memory-universe.mjs';
import {consolidateMaster} from './master-quality.mjs';
import {entryReasons} from './auto-trader-72h.mjs';
const M=60000,H=15,POLICY='weex-entry-exit-study-v1',MAX=160;
const pos=x=>Number.isFinite(x)&&x>0,valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
const barMap=r=>{const m=new Map();for(const b of r?.closedBars??[])m.set(b.t,m.has(b.t)?null:b);return m;};
const path=(map,t,n)=>{const a=Array.from({length:n},(_,i)=>map?.get(t+i*M));return a.every((b,i)=>valid(b,t+i*M))?a:null;};
const direction=d=>d===1?'LONG':'SHORT',priceBps=(d,p,e)=>10000*d*(p/e-1);
const key=(symbol,d,at)=>symbol+'/'+d+'/'+at;
const costFor=r=>Math.max(26,22+r.book.spreadBps);
const safeRow=(r,now)=>r?.sessionPreference==='IN_MODEL_SESSION'&&Number.isFinite(r.at)&&r.at<=now&&now-r.at<=M&&Number.isFinite(r.book?.spreadBps)&&r.book.spreadBps>=0&&r.book.spreadBps<=20;
const bucket=()=>({n:0,net:0,stress:0,wins:0});
function add(z,v){z.n++;z.net+=v;z.stress+=v-10;z.wins+=Number(v>0);}
function stat(z){return {n:z.n,meanNetBps:z.n?z.net/z.n:null,meanStressBps:z.n?z.stress/z.n:null,positive:z.wins};}
function fixed(map,first,d,cost){const a=path(map,first,H);return a?{entry:a[0].o,net:priceBps(d,a.at(-1).c,a[0].o)-cost}:null;}
// Independent early candidate: closed minute, 2x prior 10-minute mean volume,
// >=70% aggressive-side share and price response in same direction >=5 bps.
export function spikeDirection(map,slot){
 const a=path(map,slot-11*M,11);if(!a||!a.every(b=>Number.isFinite(b.v)&&b.v>=0&&Number.isFinite(b.b)&&b.b>=0&&b.b<=b.v))return 0;
 const b=a.at(-1),avg=a.slice(0,10).reduce((s,x)=>s+x.v,0)/10;
 if(!pos(avg)||b.v<2*avg||!pos(b.v))return 0;
 const d=b.b/b.v>=.7?1:b.b/b.v<=.3?-1:0;return d&&priceBps(d,b.c,b.o)>=5?d:0;
}
// Exactly the frozen pilot bracket, with optional stop raised only after a fully
// completed bar. Never use a bar high/low to retroactively raise that bar's stop.
export function replayProtection(plan,bars,arm,{activation=.0025,hold=H,reversal=false}={}){
 const {d,entry,notional,cost,stopPrice,takePrice,liqPrice,margin,first}=plan;
 if(![1,-1].includes(d)||![entry,notional,stopPrice,takePrice,liqPrice,margin].every(pos)||!Number.isFinite(cost)||cost<0||!Number.isSafeInteger(first))return null;
 if(!Number.isFinite(activation)||activation<0||!Number.isInteger(hold)||hold<1||hold>30)return null;
 let stop=stopPrice,peak=0,adverseCloses=0,pendingExit=false;const net=p=>Math.max(-margin,notional*(d*(p/entry-1)-cost)),out=(p,b,reason)=>({netEur:reason==='LIQUIDATION_PROXY'?-margin:net(p),exitAt:b.t+M,reason});
 for(let i=0;i<bars.length;i++){
  const b=bars[i];if(!valid(b,first+i*M))return null;
  const adverse=d===1?b.l:b.h,favorable=d===1?b.h:b.l;
  if(pendingExit){if(d*(b.o-liqPrice)<=0)return out(liqPrice,b,'LIQUIDATION_PROXY');return out(b.o,b,d*(b.o-stop)<=0?'STOP_GAP':'REVERSAL_NEXT_OPEN');}
  if(d*(adverse-liqPrice)<=0)return out(liqPrice,b,'LIQUIDATION_PROXY');
  if(d*(adverse-stop)<=0)return out(d*(b.o-stop)<0?b.o:stop,b,stop===stopPrice?'STOP':'PROTECTED_STOP');
  if(d*(favorable-takePrice)>=0)return out(takePrice,b,'TAKE');
  if(i===hold-1)return out(b.c,b,'TIME');
  const closeNet=d*(b.c/entry-1)-cost;
  peak=Math.max(peak,closeNet);
  // Fixed activation: close with >=25 bps net; keep 0 or half that peak.
  if(reversal){adverseCloses=d*(b.c-(i?bars[i-1].c:entry))<0?adverseCloses+1:0;pendingExit=adverseCloses>=2;}
  if(peak>=activation&&arm!=='BASE'){const floor=arm==='TRAIL_HALF'?peak/2:0,target=entry*(1+d*(cost+floor));if(d*(target-stop)>0)stop=target;}
 }
 return null;
}
function makeState(slot){return {policy:POLICY,since:slot,slot:slot-M,lastInput:-1,early:[],lastEarly:{},earlyStats:{},earlyRecent:[],earlyOverflow:0,plans:{},planSeen:{},protection:{},protectionRecent:[],protectionMissing:0,planOverflow:0,missedSeen:{},missed:{n:0,missing:0,mfe:0,actual:0,giveback:0,positiveToLoss:0},missedRecent:[],scenarios:{},pairs:{},pairSeen:{},pairStats:{matched:0,completed:0,missing:0,unmatched:0,scenarioBps:0,autoBps:0,leadMinutes:0},pairRecent:[]};}
const cap=(a,x)=>{a.push(x);if(a.length>20)a.shift();};
function actualHist(trial){return (trial?.accounts??[]).flatMap(a=>(a.history??[]).map(h=>({...h,leverage:a.leverage}))).filter(h=>MEMORY_SYMBOLS.includes(h.symbol)&&['LONG','SHORT'].includes(h.direction)&&pos(h.entryPrice)&&pos(h.exitPrice)&&pos(h.notionalEur)&&Number.isFinite(h.netEur)&&Number.isFinite(h.modeledCostEur)&&Number.isSafeInteger(h.entryAt)&&Number.isSafeInteger(h.exitAt));}
export function stepEntryExitStudy(prior,trial,inputs,rows,slot,now){
 if(prior?.policy===POLICY&&prior.slot>=slot)return prior;
 const s=prior?.policy===POLICY?structuredClone(prior):makeState(slot),by=new Map(rows.map(r=>[r.symbol,r])),maps=new Map(rows.map(r=>[r.symbol,barMap(r)])),hist=actualHist(trial);
 const byHist=new Map(hist.map(h=>[key(h.symbol,h.direction,h.entryAt)+'/'+h.leverage,h]));
 // Capture only causal inputs. Separate spike and candidate arms; one episode per
 // symbol/direction/source per 30 minutes. Strict may arrive in the next 15 min.
 function seed(r,d,first,source,strict,reasons){
  const k=key(r.symbol,d,source);
  if(!safeRow(r,now)||first<=now||first<slot+M||first>slot+2*M||slot-(s.lastEarly[k]??-Infinity)<30*M)return;
  if(s.early.length>=MAX){s.earlyOverflow++;return;}
  s.lastEarly[k]=slot;s.early.push({symbol:r.symbol,group:r.group??'UNKNOWN',d,source,first,cost:costFor(r),strictFirst:strict?first:null,strictCost:strict?costFor(r):null,reasons});
 }
 for(const i of (inputs??[]).filter(Boolean).sort((a,b)=>a.slot-b.slot)){
  if(!Number.isSafeInteger(i.slot)||i.slot<=s.lastInput||i.slot<s.since||i.slot>slot||slot-i.slot>2*M||i.observedAt>now)continue;s.lastInput=i.slot;
  for(const p of consolidateMaster(i).anchors){
   const r=by.get(p.symbol);if(!safeRow(r,now)||!p.session||p.receiptConflict||p.newsConflict||p.first<=now||p.first<slot+M)continue;
   const reasons=entryReasons(p,r,slot,now,Number.MAX_SAFE_INTEGER),strict=!reasons.length;
   if(strict)for(const e of s.early)if(e.symbol===p.symbol&&e.d===p.d&&e.strictFirst===null&&p.first>=e.first&&p.first<=e.first+15*M){e.strictFirst=p.first;e.strictCost=costFor(r);}
   seed(r,p.d,p.first,'SAFE_CANDIDATE',strict,reasons);
  }
 }
 for(const r of rows){if(!safeRow(r,now))continue;const d=spikeDirection(maps.get(r.symbol),slot);if(d)seed(r,d,slot+2*M,'VOLUME_SPIKE',false,[]);}
 const pending=[];
 for(const e of s.early){
  if(slot<e.first+30*M){pending.push(e);continue;}
  const a=fixed(maps.get(e.symbol),e.first,e.d,e.cost),b=e.strictFirst===null?null:fixed(maps.get(e.symbol),e.strictFirst,e.d,e.strictCost);
  if((!a||e.strictFirst!==null&&!b)&&slot<e.first+33*M){pending.push(e);continue;}
  const k=[e.source,e.group,direction(e.d)].join('/'),z=s.earlyStats[k]??={expected:0,missing:0,unmatched:0,early:bucket(),strict:bucket(),pairedEarly:bucket(),pairedLift:0,lead:0};
  z.expected++;if(!a||e.strictFirst!==null&&!b){z.missing++;continue;}
  add(z.early,a.net);if(b){add(z.strict,b.net);add(z.pairedEarly,a.net);z.pairedLift+=a.net-b.net;z.lead+=(e.strictFirst-e.first)/M;}else z.unmatched++;
  cap(s.earlyRecent,{symbol:e.symbol,direction:direction(e.d),source:e.source,first:e.first,strictFirst:e.strictFirst,earlyNetBps:a.net,strictNetBps:b?.net??null,reasons:e.reasons});
 }s.early=pending;
 // Store the genuine frozen risk plan from open virtual positions. Historical
 // closes without a captured plan are NOT used to manufacture a bracket.
 for(const a of trial?.accounts??[]){
  const p=a.position;if(!p||!pos(p.entry)||!Number.isSafeInteger(p.first)||!MEMORY_SYMBOLS.includes(p.symbol))continue;
  const k=key(p.symbol,direction(p.d),p.first)+'/'+a.leverage;if(s.planSeen[k]||s.plans[k])continue;
  if(Object.keys(s.plans).length>=MAX){s.planOverflow++;continue;}
  s.plans[k]={symbol:p.symbol,d:p.d,first:p.first,entry:p.entry,margin:p.margin,notional:p.notional,cost:p.cost,stopPrice:p.stopPrice,takePrice:p.takePrice,liqPrice:p.liqPrice,leverage:a.leverage};
 }
 for(const [k,p] of Object.entries(s.plans)){
  if(slot<p.first+H*M)continue;
  const actual=byHist.get(k),bars=path(maps.get(p.symbol),p.first,H);
  if((!actual||!bars)&&slot<p.first+(H+3)*M)continue;
  const base=bars?replayProtection(p,bars,'BASE'):null;
  // Only compare against a verified replay of the actual same-account bracket.
  if(!actual||!base||Math.abs(base.netEur-actual.netEur)>0.000002||base.exitAt!==actual.exitAt||base.reason!==actual.reason)s.protectionMissing++;
  else{
   for(const arm of ['BREAK_EVEN','TRAIL_HALF']){
    const v=replayProtection(p,bars,arm);if(!v)continue;
    const z=s.protection[p.leverage+'/'+arm]??={n:0,actual:0,alternative:0,improved:0,worse:0,protected:0};
    z.n++;z.actual+=actual.netEur;z.alternative+=v.netEur;z.improved+=Number(v.netEur>actual.netEur+1e-6);z.worse+=Number(v.netEur<actual.netEur-1e-6);z.protected+=Number(v.reason==='PROTECTED_STOP');
    cap(s.protectionRecent,{symbol:p.symbol,first:p.first,leverage:p.leverage,arm,actual:actual.netEur,alternative:v.netEur,reason:v.reason});
   }
  }s.planSeen[k]=slot;delete s.plans[k];
 }
 // Missed profit: one observation per candidate, standardized on X20 if present
 // (otherwise lowest leverage observed), no assumption that the extremum fills.
 const groups=new Map();
 for(const h of hist){const k=key(h.symbol,h.direction,h.entryAt),a=groups.get(k)??[];a.push(h);groups.set(k,a);}
 for(const [k,hs] of groups){
  if(s.missedSeen[k])continue;
  // wait until all accounts sharing the same entry are closed (or none remain active).
  if((trial?.accounts??[]).some(a=>[a.position,a.pending].some(p=>p&&key(p.symbol,direction(p.d),p.first)===k)))continue;
  const h=hs.find(x=>x.leverage===20)??hs.sort((a,b)=>a.leverage-b.leverage)[0],n=(h.exitAt-h.entryAt)/M;
  if(!Number.isInteger(n)||n<1||n>H){s.missedSeen[k]=slot;s.missed.missing++;continue;}
  const bars=path(maps.get(h.symbol),h.entryAt,n);
  if(!bars&&slot<h.exitAt+3*M)continue;
  s.missedSeen[k]=slot;if(!bars){s.missed.missing++;continue;}
  const d=h.direction==='LONG'?1:-1,cost=10000*h.modeledCostEur/h.notionalEur,actual=10000*h.netEur/h.notionalEur;
  const mfe=Math.max(...bars.map(b=>priceBps(d,d===1?b.h:b.l,h.entryPrice)))-cost;
  // A pre-exit completed close is observable; exit-bar extreme can occur after the actual fill.
  const pre=bars.slice(0,-1).map(b=>priceBps(d,b.c,h.entryPrice)-cost),bestClose=pre.length?Math.max(...pre):null;
  const z=s.missed;z.n++;z.mfe+=mfe;z.actual+=actual;z.giveback+=bestClose===null?0:Math.max(0,bestClose-actual);z.positiveToLoss+=Number(bestClose!==null&&bestClose>0&&actual<0);
  cap(s.missedRecent,{symbol:h.symbol,direction:h.direction,first:h.entryAt,leverage:h.leverage,actualBps:actual,upperBoundMfeNetBps:mfe,bestPreExitCloseNetBps:bestClose,givebackBps:bestClose===null?null:Math.max(0,bestClose-actual)});
 }
 // Capture the lifecycle scenario as actually observed; pair the most recent
 // preceding same-side scenario within 15 minutes, once, no later cherry-picking.
 for(const r of rows){
  const previous=r.lifecycle?.lastOutcome;
  if(previous&&['LONG','SHORT'].includes(previous.direction)&&Number.isSafeInteger(previous.entryAt)){const known=s.scenarios[key(r.symbol,previous.direction,previous.entryAt)];if(known&&known.entry===previous.paperEntry&&Number.isFinite(previous.netBps)&&Number.isSafeInteger(previous.exitAt)&&previous.exitAt>=previous.entryAt&&previous.exitAt<=slot){known.netBps=previous.netBps;known.exitAt=previous.exitAt;}}
  const q=r.lifecycle?.scenario;
  if(!q||!['LONG','SHORT'].includes(q.direction)||!pos(q.paperEntry)||!Number.isSafeInteger(q.entryAt)||q.entryAt>slot||!Number.isSafeInteger(q.createdAt)||q.createdAt>q.entryAt)continue;
  const k=key(r.symbol,q.direction,q.entryAt),v=s.scenarios[k]??={symbol:r.symbol,direction:q.direction,first:q.entryAt,entry:q.paperEntry,observedAt:slot,used:false};
  if(['EXIT','COMPLETE'].includes(q.state)&&Number.isFinite(q.netBps)&&Number.isSafeInteger(q.exitAt)&&q.exitAt<=slot&&q.exitAt>=q.entryAt){v.netBps=q.netBps;v.exitAt=q.exitAt;}
 }
 for(const a of [...(trial?.accounts??[])].sort((a,b)=>Number(b.leverage===20)-Number(a.leverage===20)||a.leverage-b.leverage)){
  const p=a.position;if(!p||!Number.isSafeInteger(p.first)||!pos(p.entry))continue;
  const k=key(p.symbol,direction(p.d),p.first);if(s.pairSeen[k]||s.pairs[k])continue;
  // An earlier scenario must already have been observed by the time the actual
  // paper entry became known. Never use a future scenario to select the pair.
  const v=Object.entries(s.scenarios).filter(([,q])=>!q.used&&q.symbol===p.symbol&&q.direction===direction(p.d)&&q.first<=p.first&&p.first-q.first<=15*M&&q.observedAt<=p.first+M).sort((a,b)=>b[1].first-a[1].first)[0];
  if(!v){s.pairSeen[k]=slot;s.pairStats.unmatched++;continue;}
  v[1].used=true;s.pairStats.matched++;s.pairs[k]={scenarioKey:v[0],symbol:p.symbol,direction:direction(p.d),first:p.first,entry:p.entry,autoLeverage:a.leverage};
 }
 for(const [k,p] of Object.entries(s.pairs)){
  const q=s.scenarios[p.scenarioKey],hs=groups.get(k),h=hs?.find(x=>x.leverage===(p.autoLeverage??20)),z=s.pairStats;
  z.fixed15??={completed:0,missing:0,scenarioBps:0,autoBps:0,liftBps:0,recent:[]};z.missingReasons??={};
  if(!p.fixedDone&&slot>=p.first+H*M){
   const map=maps.get(p.symbol),qa=q?path(map,q.first,H):null,pa=path(map,p.first,H);
   if(qa&&pa&&pos(q.entry)&&pos(p.entry)){
    const d=p.direction==='LONG'?1:-1,sc=priceBps(d,qa.at(-1).c,q.entry)-26,au=priceBps(d,pa.at(-1).c,p.entry)-26,f=z.fixed15;
    f.completed++;f.scenarioBps+=sc;f.autoBps+=au;f.liftBps+=sc-au;cap(f.recent,{symbol:p.symbol,direction:p.direction,scenarioFirst:q.first,autoFirst:p.first,scenarioNetBps:sc,autoNetBps:au});p.fixedDone=true;
   }else if(slot>=p.first+(H+3)*M){z.fixed15.missing++;p.fixedDone=true;}
  }
  if(!p.nativeDone&&q?.netBps!==undefined&&h){const auto=10000*h.netEur/h.notionalEur;z.completed++;z.scenarioBps+=q.netBps;z.autoBps+=auto;z.leadMinutes+=(p.first-q.first)/M;cap(s.pairRecent,{symbol:p.symbol,direction:p.direction,scenarioFirst:q.first,autoFirst:p.first,scenarioEntry:q.entry,autoEntry:p.entry,scenarioNetBps:q.netBps,autoNetBps:auto,autoLeverage:h.leverage});p.nativeDone=true;}
  if(!p.nativeDone&&slot>=p.first+60*M){z.missing++;const reason=!q?'SCENARIO_RECORD_MISSING':q.netBps===undefined&&!h?'BOTH_EXITS_MISSING':q.netBps===undefined?'SCENARIO_EXIT_MISSING':'AUTO_EXIT_MISSING';z.missingReasons[reason]=(z.missingReasons[reason]??0)+1;p.nativeDone=true;}
  if(!p.nativeDone||!p.fixedDone)continue;
  s.pairSeen[k]=slot;delete s.pairs[k];
 }
 const retained=new Set(Object.values(s.pairs).map(p=>p.scenarioKey));
 for(const [k,q] of Object.entries(s.scenarios))if(slot-q.first>90*M&&!retained.has(k))delete s.scenarios[k];
 // Paper pilot is 72h. Dedup keys are retained for its full duration, bounded by
 // pilot trade limits. Early symbol keys are bounded by universe/source/side.
 s.slot=slot;return s;
}
export function entryExitView(s){
 if(!s)return null;const p=s.pairStats,m=s.missed;
 return {policy:s.policy,since:s.since,slot:s.slot,notTrade:true,automaticPromotion:false,early:{pending:s.early.length,overflow:s.earlyOverflow,cohorts:Object.entries(s.earlyStats).map(([key,z])=>({key,expected:z.expected,missing:z.missing,unmatched:z.unmatched,early:stat(z.early),strict:stat(z.strict),pairedEarly:stat(z.pairedEarly),meanPairedLiftBps:z.strict.n?z.pairedLift/z.strict.n:null,meanLeadMinutes:z.strict.n?z.lead/z.strict.n:null})),recent:s.earlyRecent},protection:{pending:Object.keys(s.plans).length,missing:s.protectionMissing,overflow:s.planOverflow,cohorts:Object.entries(s.protection).map(([key,z])=>({key,...z,liftEur:z.alternative-z.actual})),recent:s.protectionRecent},scenario:{...p,fixed15:p.fixed15?{...p.fixed15,meanScenarioBps:p.fixed15.completed?p.fixed15.scenarioBps/p.fixed15.completed:null,meanAutoBps:p.fixed15.completed?p.fixed15.autoBps/p.fixed15.completed:null,meanLiftBps:p.fixed15.completed?p.fixed15.liftBps/p.fixed15.completed:null}:null,missingReasons:p.missingReasons??{},pending:Object.keys(s.pairs).length,meanScenarioBps:p.completed?p.scenarioBps/p.completed:null,meanAutoBps:p.completed?p.autoBps/p.completed:null,meanLeadMinutes:p.completed?p.leadMinutes/p.completed:null,recent:s.pairRecent},missed:{...m,recent:s.missedRecent},notes:'Separate research: early own 15m horizon, paired only when later strict arrives; spike rule fixed. Protection: close-confirmed 25bps net activation, next-bar stop, same frozen bracket; no funding or actual fills. Scenario comparison observational, different rules, comparator frozen at entry (X20 preferred, otherwise lowest available). MFE upper bound is not executable profit; giveback uses completed pre-exit close. No live promotion.'};
}
