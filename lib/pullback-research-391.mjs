// #391 independent local replay. No production imports, orders, portfolio writes,
// market requests, parameter tuning or changes to the existing #370 epoch.
export const POLICY391='weex-pullback-research-391-v1';
export const MINUTE=60000,SPAN391=10080*MINUTE;
const M=MINUTE,finite=Number.isFinite,integer=Number.isSafeInteger,pos=x=>finite(x)&&x>0;
const flags={notTrade:true,ordersSent:0,automaticPromotion:false,changesPortfolio:false,actualFillsVerified:false,fundingVerified:false};
export const RULES391=Object.freeze({roomAtr:1.2,roomRisk:.5,maxExtensionAtr:1.75,retestToleranceAtr:.15,wickFraction:.4,expiresMinutes:10,bufferAtr:.15,partialFraction:.5,stressBps:10,minNetRR:1,maxRiskBps:250,decayFraction:.5,decayAtr:.6});
export const SPECS391=Object.freeze(Object.fromEntries(Object.entries({
 BREAKOUT_30:{h:30,control:true},
 PULLBACK_30:{h:30},PULLBACK_120:{h:120},PULLBACK_ATR_120:{h:120,atrCost:true},
 STRUCTURE_120:{h:120,structure:true},
 PARTIAL_120:{h:120,structure:true,partial:true},
 FULL_60:{h:60,structure:true,partial:true,early:true},
 FULL_120:{h:120,structure:true,partial:true,early:true},
 FULL_240:{h:240,structure:true,partial:true,early:true}
}).map(([k,v])=>[k,Object.freeze(v)])));
const done=a=>['DONE','SKIP','MISSING'].includes(a.state);
const valid=(b,t)=>b?.t===t&&integer(t)&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
const favorable=(d,b)=>d===1?b.h:b.l, adverse=(d,b)=>d===1?b.l:b.h;
const cross=(d,b,x)=>d*(favorable(d,b)-x)>=0;
const breach=(d,b,x)=>d*(adverse(d,b)-x)<=0;
const skip=(a,reason,state='SKIP')=>Object.assign(a,{state,reason});
const inc=(obj,k)=>obj[k]=(obj[k]??0)+1;
const side=(d)=>d===1?'LONG':'SHORT';
function contiguous(bars,end,n){
 const map=new Map();
 for(const b of bars??[]){if(!integer(b?.t)||b.t>=end||b.t<end-n*M)continue;map.set(b.t,map.has(b.t)?null:b);}
 const a=Array.from({length:n},(_,i)=>map.get(end-(n-i)*M));
 return a.every((b,i)=>valid(b,end-(n-i)*M))?a:null;
}
function aggregate(a){
 const out=[];
 for(let i=0;i<a.length;i+=5){const x=a.slice(i,i+5);out.push({t:x[0].t,o:x[0].o,h:Math.max(...x.map(b=>b.h)),l:Math.min(...x.map(b=>b.l)),c:x.at(-1).c});}
 return out;
}
// Strict local extrema are known only after two following CLOSED bars. Ties
// are deliberately ignored rather than manufactured into HH/HL observations.
function pivots(a,key,d){
 const out=[];
 for(let i=2;i<a.length-2;i++){
  const p=a[i][key],other=[a[i-2],a[i-1],a[i+1],a[i+2]];
  if(other.every(x=>d*(p-x[key])>0))out.push({price:p,t:a[i].t});
 }
 return out;
}
function priorPivot(a,key,d){return pivots(a,key,d).at(-1)?.price??null;}
export function context391(seed,row,slot){
 if(![1,-1].includes(seed?.d)||!integer(slot)||slot%M||!Array.isArray(row?.closedBars))return null;
 const end=Math.floor(slot/(5*M))*5*M,a=contiguous(row.closedBars,end,180),micro=contiguous(row.closedBars,slot,15);
 if(!a||!micro)return null;
 const bars=aggregate(a),d=seed.d;
 const tr=bars.slice(1).map((b,i)=>Math.max(b.h-b.l,Math.abs(b.h-bars[i].c),Math.abs(b.l-bars[i].c)));
 let atr=tr.slice(0,14).reduce((sum,v)=>sum+v,0)/14;
 for(const v of tr.slice(14))atr=(13*atr+v)/14;
 let ema=bars.slice(0,21).reduce((sum,b)=>sum+b.c,0)/21;
 for(const b of bars.slice(21))ema+=(b.c-ema)*2/22;
 if(!pos(atr)||!pos(ema))return null;
 const opposite=pivots(bars,d===1?'h':'l',d),origins=pivots(bars,d===1?'l':'h',-d);
 const o=origins.at(-1),prev=origins.at(-2);
 let fib=null,origin=null;
 if(o&&prev&&d*(o.price-prev.price)>0){
  // The extreme is frozen from completed bars only, and must break a prior
  // confirmed opposing pivot. An unconfirmed high is never a future anchor.
  const prior=opposite.filter(p=>p.t<o.t).at(-1);
  const impulse=bars.filter(b=>b.t>o.t);
  if(prior&&impulse.length){
   const extreme=d===1?Math.max(...impulse.map(b=>b.h)):Math.min(...impulse.map(b=>b.l));
   if(d*(extreme-prior.price)>0&&d*(extreme-o.price)>0){
    origin=o.price;const z=[extreme-.382*(extreme-origin),extreme-.618*(extreme-origin)];
    fib={lo:Math.min(...z),hi:Math.max(...z),origin,extreme};
   }
  }
 }
 return {atr,ema,origin,fib,levels:opposite.map(p=>p.price),micro,
  last:micro.at(-1).c,asOf:slot};
}
function validSeed(p,slot,now){
 return p&&typeof p.id==='string'&&p.id.length>0&&p.id.length<=100&&[1,-1].includes(p.d)&&
  integer(p.first)&&p.first%M===0&&p.first>slot&&p.first<=slot+3*M&&p.checkFrom===slot&&p.observedAt===now&&
  [p.level,p.stop,p.take1,p.target].every(pos)&&p.d*(p.level-p.stop)>0&&p.d*(p.take1-p.level)>0&&
  p.d*(p.target-p.take1)>0&&finite(p.cost)&&p.cost>=0;
}
export function arm391(p,spec,ctx){
 if(!spec.control&&!ctx)return {state:'MISSING',reason:'STRUCTURE_DATA_MISSING'};
 return {state:spec.control?'WAIT_BREAKOUT':'WAIT_PULLBACK',remaining:1,gross:0,costPaid:0,
  partial:false,protected:false,mfe:0,pendingExit:null,confirmedAt:null,legs:[],
  fibApproached:!!ctx?.fib&&(p.d===1?ctx.last>ctx.fib.hi:ctx.last<ctx.fib.lo),
  micro:ctx?.micro?.map(x=>({...x}))??[]};
}
function nearest(ctx,d,price){const l=ctx.levels.filter(x=>d*(x-price)>=0);return l.length?(d===1?Math.min(...l):Math.max(...l)):null;}
function wick(d,b){
 const width=b.h-b.l;
 return width>0&&d*(b.c-b.o)>0&&(d===1?Math.min(b.o,b.c)-b.l:b.h-Math.max(b.o,b.c))>=RULES391.wickFraction*width;
}
function confirmPullback(p,a,b,ctx){
 const d=p.d,q=ctx.fib,atr=ctx.atr;
 const f=q&&a.fibApproached&&b.l<=q.hi&&b.h>=q.lo&&d*(b.c-q.origin)>0;
 const r=d*(adverse(d,b)-p.level)<=RULES391.retestToleranceAtr*atr&&d*(favorable(d,b)-p.level)>=-RULES391.retestToleranceAtr*atr&&d*(b.c-p.level)>=0;
 const prior=priorPivot(a.micro,d===1?'h':'l',d),prev=a.micro.at(-1)?.c;
 const choch=pos(prior)&&pos(prev)&&d*(prev-prior)<=0&&d*(b.c-prior)>0;
 // A Fib touch can precede a later closed confirmation but never comes
 // from a pre-arm bar; a retest also requires reclaim of the frozen level.
 if(f||r){a.touchedAt=b.t+M;a.touchKind=f?'FIB':'RETEST';}
 if(q&&!a.fibApproached&&(d===1?b.c>q.hi:b.c<q.lo))a.fibApproached=true;
 const retained=a.touchedAt!==undefined&&b.t+M-a.touchedAt<=3*M&&
  (a.touchKind==='FIB'?q&&d*(b.c-q.origin)>0:d*(b.c-p.level)>=0);
 if(retained&&(wick(d,b)||choch)){a.confirmedAt=b.t+M;a.confirmation=wick(d,b)?'WICK':'CHOCH';a.state='WAIT_FILL';}
}
function admit(p,a,b,spec,ctx,session){
 const d=p.d,entry=b.o;
 if(!session(p.group,b.t))return skip(a,'PROFILE_SESSION');
 if(d*(entry-p.stop)<=0||d*(p.take1-entry)<=0)return skip(a,'ENTRY_OUTSIDE_BRACKET');
 if(spec.control&&d*(entry-p.level)<0)return skip(a,'ENTRY_OUTSIDE_PLAN');
 let target=p.target,barrier=null;
 if(!spec.control){
  const risk=d*(entry-p.stop),r=RULES391;barrier=nearest(ctx,d,entry);
  if(spec.atrCost&&10000*ctx.atr/entry<1.3*p.cost)return skip(a,'LOW_ATR_VS_COST');
  // Room and overextension are evaluated at the actual modeled fill quote,
  // with only information frozen at the original seed time.
  if(barrier!==null&&d*(barrier-entry)<Math.max(r.roomAtr*ctx.atr,r.roomRisk*risk))return skip(a,'NO_STRUCTURAL_ROOM');
  if(d*(entry-ctx.ema)>r.maxExtensionAtr*ctx.atr||
     (ctx.origin!==null&&d*(entry-ctx.origin)>r.maxExtensionAtr*ctx.atr))return skip(a,'OVEREXTENDED');
  if(spec.structure&&barrier!==null)target=d===1?Math.min(target,barrier-r.bufferAtr*ctx.atr):Math.max(target,barrier+r.bufferAtr*ctx.atr);
 }
 const risk=10000*d*(1-p.stop/entry)+p.cost,reward=10000*d*(target/entry-1)-p.cost;
 if(!(risk>0)||risk>RULES391.maxRiskBps)return skip(a,'LEVERAGE_STOP_BUFFER');
 if(!(reward>0))return skip(a,'TARGET_BELOW_COST');
 if(reward/risk<RULES391.minNetRR)return skip(a,'LOW_FILL_NET_RR');
 // Entry below LONG level / above SHORT level is allowed only after the
 // explicit closed pullback confirmation, while staying inside the bracket.
 const oneR=entry+d*Math.abs(entry-p.stop),partialPrice=d===1?Math.min(oneR,target):Math.max(oneR,target);
 Object.assign(a,{state:'OPEN',entry,entryAt:b.t,stop:p.stop,target,oneR,partialPrice,barrier,riskBps:risk,cost:p.cost});
}
function settle(p,a,price,fraction,at,reason){
 const f=Math.min(a.remaining,fraction),gross=f*10000*p.d*(price/a.entry-1),cost=f*p.cost;
 a.gross+=gross;a.costPaid+=cost;a.remaining=Math.max(0,a.remaining-f);
 a.legs.push({at,reason,price,fraction:f});
 if(a.remaining<1e-12){a.remaining=0;a.state='DONE';a.reason=reason;a.exitAt=at;a.net=a.gross-a.costPaid;a.stress=a.net-RULES391.stressBps;}
}
function exit(p,a,b,why,price=b.o,at=b.t){settle(p,a,price,a.remaining,at,why);}
function manage(p,a,b,spec,ctx){
 const d=p.d,t=b.t,stop=a.stop,target=a.target;
 // Conservative ambiguity: stop always wins if both touched in one bar.
 if(d*(b.o-stop)<=0)return exit(p,a,b,a.protected?'PROTECTED_GAP':'STOP_GAP');
 if(d*(target-b.o)<=0)return exit(p,a,b,'TARGET',target,t);
 if(a.pendingExit)return exit(p,a,b,a.pendingExit);
 if(breach(d,b,stop))return exit(p,a,b,a.protected?'PROTECTED_STOP':'STOP',stop,t+M);
 if(spec.partial&&!a.partial&&d*(target-a.partialPrice)>0&&cross(d,b,a.partialPrice)){
  settle(p,a,a.partialPrice,RULES391.partialFraction,t+M,'TP1');a.partial=true;
 }
 if(cross(d,b,target))return exit(p,a,b,'TARGET',target,t+M);
 const end=spec.control?p.first+spec.h*M:a.entryAt+spec.h*M;
 if(t+M>=end)return exit(p,a,b,'TIME',b.c,t+M);
 a.mfe=Math.max(a.mfe,d*(favorable(d,b)-a.entry));
 if(spec.partial&&a.partial&&!a.protected&&a.mfe>=Math.abs(a.oneR-a.entry)){
  // Costs are modeled, funding is UNKNOWN. This is a conservative cost+
  // 10bps stress lock on the REMAINING leg, never a guaranteed break-even.
  const next=a.entry*(1+d*(p.cost+RULES391.stressBps)/10000);
  if(d*(next-a.stop)>0&&d*(target-next)>0){
   if(d*(b.c-next)>0){a.stop=next;a.protected=true;}
   else a.pendingExit='PROTECT_NEXT_OPEN';
  }
 }
 if(spec.early&&!a.pendingExit){
  const pivot=priorPivot(a.micro,d===1?'l':'h',-d),prev=a.micro.at(-1)?.c;
  if(pos(pivot)&&pos(prev)&&d*(prev-pivot)>=0&&d*(b.c-pivot)<0)a.pendingExit='CHOCH_NEXT_OPEN';
  else if(t+M>=a.entryAt+spec.h*M*RULES391.decayFraction&&a.mfe<ctx.atr*RULES391.decayAtr)a.pendingExit='DECAY_NEXT_OPEN';
 }
}
export function advance391(p,a,spec,b,ctx,session=()=>true){
 if(done(a))return a;
 if(!valid(b,b?.t))return skip(a,'INVALID_CLOSED_BAR','MISSING');
 const d=p.d,t=b.t;
 if(a.state==='WAIT_BREAKOUT'){
  if(t<p.first){if(breach(d,b,p.stop)||cross(d,b,p.take1)||d*(b.c-p.level)<0)skip(a,'INVALIDATED_BEFORE_ENTRY');return a;}
  if(t!==p.first)return skip(a,'MISSED_ENTRY_SLOT','MISSING');
  admit(p,a,b,spec,ctx,session);
 }else if(a.state==='WAIT_PULLBACK'){
  // Keep the original stop/first target as hard invalidations. A close on
  // the other side of the trigger is not itself invalidation of a pullback.
  if(breach(d,b,p.stop)||cross(d,b,p.take1))return skip(a,'INVALIDATED_BEFORE_ENTRY');
  if(t>=p.first+RULES391.expiresMinutes*M)return skip(a,'NO_PULLBACK');
  if(t>=p.first)confirmPullback(p,a,b,ctx);
 }else if(a.state==='WAIT_FILL'){
  if(t!==a.confirmedAt)return skip(a,'MISSED_CONFIRMATION_FILL','MISSING');
  if(t>=p.first+RULES391.expiresMinutes*M)return skip(a,'NO_PULLBACK');
  admit(p,a,b,spec,ctx,session);
 }
 if(a.state==='OPEN')manage(p,a,b,spec,ctx);
 if(!done(a)){a.micro.push({...b});a.micro=a.micro.slice(-15);}
 return a;
}
const metrics=()=>({expected:0,measured:0,skipped:0,missing:0,wins:0,netBps:0,stressBps:0,gains:0,losses:0,paired:0,pairedNet:0,pairedStress:0,days:[],reasons:{},partialExits:0});
const GROUPS=['CRYPTO','METALS','FX','EQUITY'].flatMap(g=>['LONG','SHORT'].map(d=>g+'/'+d));
export function createStudy391(start,phase,selection=null){
 if(!integer(start)||start%M||!['TRAIN','HOLDOUT','FORWARD'].includes(phase))throw Error('INVALID_WINDOW');
 if(phase!=='TRAIN'&&(!selection||GROUPS.some(g=>!Object.hasOwn(selection,g)||(selection[g]!==null&&(!SPECS391[selection[g]]||selection[g]==='BREAKOUT_30')))))throw Error('FROZEN_SELECTION_REQUIRED');
 return {policy:POLICY391,start,phase,selection,slot:start-M,cycles:0,missingCycles:0,inputMissing:0,marketMissing:0,capacityRefused:0,boundaryRefused:0,spacingRefused:0,pending:[],last:{},groups:Object.fromEntries(GROUPS.map(g=>[g,Object.fromEntries(Object.keys(SPECS391).filter(k=>phase==='TRAIN'||k==='BREAKOUT_30'||k===selection[g]).map(k=>[k,metrics()]))]))};
}
function record(s,p){
 const g=s.groups[p.key],base=p.arms.BREAKOUT_30;
 for(const [k,a] of Object.entries(p.arms)){
  const z=g[k];z.expected++;inc(z.reasons,a.reason??a.state);
  if(a.state==='MISSING')z.missing++;else if(a.state==='SKIP')z.skipped++;else if(a.state==='DONE'){
   z.measured++;z.wins+=Number(a.net>0);z.netBps+=a.net;z.stressBps+=a.stress;
   z.gains+=Math.max(0,a.net);z.losses+=Math.max(0,-a.net);
   z.partialExits+=Number(a.partial);
   const day=Math.floor(a.entryAt/(1440*M));if(!z.days.includes(day))z.days.push(day);
  }
  if(['DONE','SKIP'].includes(a.state)&&['DONE','SKIP'].includes(base.state)){
   z.paired++;z.pairedNet+=(a.net??0)-(base.net??0);z.pairedStress+=(a.stress??0)-(base.stress??0);
  }
 }
 if(Array.isArray(s.recent)){
  // Bounded research evidence, no private IDs or account/portfolio values.
  s.recent.push({symbol:p.symbol,key:p.key,first:p.first,arms:Object.fromEntries(Object.entries(p.arms).map(([k,a])=>[k,{state:a.state,reason:a.reason??null,entryAt:a.entryAt??null,entry:a.entry??null,exitAt:a.exitAt??null,netBps:a.net??null,stressBps:a.stress??null,confirmation:a.confirmation??null,partial:a.partial??false}]))});
  s.recent=s.recent.slice(-12);
 }
}
// The compact archive already used by #370 is sufficient. No new fetches.
export function stepStudy391(s,batch,{groupOf,session,expectedSymbols=[],maxPending=96,allowGap=false}){
 const slot=batch?.slot,now=batch?.canonicalDecision?.observedAt;
 if(batch?.policy!=='market-memory-v1'||!integer(slot)||slot%M||slot<=s.slot||slot>=s.start+SPAN391||!integer(maxPending)||maxPending<1||maxPending>96)throw Error('SOURCE_GAP_OR_WINDOW');
 if(slot!==s.slot+M){
  if(!allowGap)throw Error('SOURCE_GAP_OR_WINDOW');
  // Live observational gaps cannot be reconstructed here. Preserve prior
  // completed outcomes, mark unresolved arms missing, never fabricate fills.
  s.missingCycles+=(slot-s.slot)/M-1;
  for(const p of s.pending){
   for(const a of Object.values(p.arms))if(!done(a))skip(a,'OBSERVATION_GAP','MISSING');
   record(s,p);
  }
  s.pending=[];
 }
 s.slot=slot;s.cycles++;
 const rows=new Map();
 for(const r of batch.rows??[])rows.set(r.symbol,rows.has(r.symbol)?null:r);
 const maps=new Map();
 function bar(sym,t){if(!maps.has(sym)){const map=new Map();for(const b of rows.get(sym)?.closedBars??[])map.set(b.t,map.has(b.t)?null:b);maps.set(sym,map)}return maps.get(sym).get(t);}
 for(const sym of expectedSymbols){if(!valid(bar(sym,slot-M),slot-M))s.marketMissing++;}
 const keep=[];
 for(const p of s.pending){
  const b=bar(p.symbol,slot-M);
  for(const [k,a] of Object.entries(p.arms)){
   if(done(a))continue;
   if(!valid(b,slot-M))skip(a,'MISSING_CLOSED_PATH','MISSING');
   else advance391(p,a,SPECS391[k],b,p.ctx,session);
  }
  if(Object.values(p.arms).every(done))record(s,p);else keep.push(p);
 }
 s.pending=keep;
 if(!integer(now)||now<slot||now>=slot+M||batch.canonicalDecision?.slot!==slot||batch.canonicalTiming?.slot!==slot||!Array.isArray(batch.canonicalTiming.pending)){s.inputMissing++;return s;}
 // No candidate may straddle TRAIN/HOLDOUT/FORWARD. Worst-case 10-minute
 // wait then 240-minute horizon plus a safety boundary.
 for(const p0 of [...batch.canonicalTiming.pending].sort((a,b)=>String(a?.id).localeCompare(String(b?.id)))){
  if(!validSeed(p0,slot,now))continue;
  const group=groupOf(p0.symbol),key=group+'/'+side(p0.d);if(p0.key!==key||!s.groups[key]||s.pending.some(p=>p.id===p0.id))continue;
  if(p0.first+251*M>=s.start+SPAN391){s.boundaryRefused++;continue;}
  if(p0.first-(s.last[p0.symbol]??-Infinity)<30*M){s.spacingRefused++;continue;}
  if(s.pending.length>=maxPending){s.capacityRefused++;continue;}
  const {id,symbol,d,first,level,stop,take1,target,cost}=p0,p={id,symbol,d,first,level,stop,take1,target,cost,group,key,ctx:context391(p0,rows.get(symbol),slot)};
  p.arms=Object.fromEntries(Object.keys(s.groups[key]).map(k=>[k,arm391(p,SPECS391[k],p.ctx)]));s.last[symbol]=first;s.pending.push(p);
 }
 return s;
}
export function qualified391(z,min){
 return !!z&&[z.measured,z.expected,z.paired,z.missing,z.gains,z.losses,z.netBps,z.stressBps,z.pairedNet,z.pairedStress].every(finite)&&z.measured>=min&&Array.isArray(z.days)&&new Set(z.days).size>=3&&z.expected>=z.measured&&z.paired<=z.expected&&z.paired>=.95*z.expected&&z.missing>=0&&z.missing<=.05*z.expected&&z.losses>0&&z.gains/z.losses>=1.25&&Math.min(z.netBps,z.stressBps,z.pairedNet,z.pairedStress)>0;
}
export function report391(s){
 const complete=s.cycles===10080&&s.missingCycles===0&&s.inputMissing===0&&s.marketMissing===0&&s.capacityRefused===0&&s.pending.length===0;
 const min={TRAIN:100,HOLDOUT:60,FORWARD:20}[s.phase];
 const nominated=Object.fromEntries(GROUPS.map(g=>[g,s.phase==='TRAIN'&&complete?
  Object.entries(s.groups[g]).filter(([k,z])=>k!=='BREAKOUT_30'&&qualified391(z,min)).sort((a,b)=>b[1].pairedStress/b[1].expected-a[1].pairedStress/a[1].expected||a[0].localeCompare(b[0]))[0]?.[0]??null:s.selection?.[g]??null]));
 const passed=Object.fromEntries(GROUPS.map(g=>[g,s.phase!=='TRAIN'&&complete&&!!nominated[g]&&qualified391(s.groups[g][nominated[g]],min)]));
 return {policy:POLICY391,...flags,phase:s.phase,start:s.start,end:s.start+SPAN391,checked:s.cycles,complete,sourceComplete:complete,selection:nominated,passed,groups:s.groups,missingCycles:s.missingCycles,inputMissing:s.inputMissing,marketMissing:s.marketMissing,capacityRefused:s.capacityRefused,boundaryRefused:s.boundaryRefused,spacingRefused:s.spacingRefused,pending:s.pending.length,modelOnly:true,marketProfitProven:false,notes:'Equal-notional per-opportunity basis points before UNKNOWN funding; +10bps execution stress; no independent fill, correlation, margin, portfolio, liquidation or return guarantee.'};
}

