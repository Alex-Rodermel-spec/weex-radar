// MEGA PRO BRAIN NEXT: prospective matched paper-trading evaluation.
// Pure research function. No exchange requests, phone notices or orders.
// Each row has a frozen, observed-at decision and a later recorded result.
// Missing data never becomes a skip or a zero-return trade.
const M=60000;
export const NEXT_POLICY=Object.freeze({
 version:'mega-pro-next-v1',mode:'SHADOW',horizons:Object.freeze([5,10,15,30,60,120,240]),
 entryDelays:Object.freeze([0,5,10,15]),minimumPairs:100,autoPromotion:false
});
const finite=Number.isFinite,integer=Number.isSafeInteger;
function valid(r){
 if(!r||!['baseline','candidate'].includes(r.arm)||typeof r.symbol!=='string'||!/^[A-Z0-9]{2,30}$/.test(r.symbol)||
 !integer(r.anchor)||r.anchor<=0||r.anchor%M||!NEXT_POLICY.horizons.includes(r.horizon)||
 !integer(r.observedAt)||r.observedAt<r.anchor||!integer(r.completedAt)||r.completedAt<r.observedAt||
 !['ENTERED','SKIPPED','PENDING','MISSING'].includes(r.state)||
 typeof r.policyId!=='string'||!r.policyId)return false;
 if(r.state==='ENTERED')return ['LONG','SHORT'].includes(r.side)&&integer(r.entryAt)&&r.entryAt>=r.observedAt&&
 r.completedAt>=r.entryAt+r.horizon*M&&finite(r.netBps)&&finite(r.costBps)&&r.costBps>=0&&
 finite(r.maeBps)&&r.maeBps>=0&&finite(r.mfeBps)&&r.mfeBps>=0;
 return r.state!=='SKIPPED'||r.completedAt>=r.observedAt+r.horizon*M;
}
const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
function metrics(rows){
 const trades=rows.filter(r=>r.state==='ENTERED'),returns=trades.map(r=>r.netBps);
 return {entered:trades.length,skipped:rows.length-trades.length,positive:returns.filter(x=>x>0).length,
 meanNetPerTradeBps:mean(returns),meanNetPerAnchorBps:mean(rows.map(r=>r.state==='ENTERED'?r.netBps:0)),
 meanMaeBps:mean(trades.map(r=>r.maeBps)),meanMfeBps:mean(trades.map(r=>r.mfeBps))};
}
export function compareNext(rows,{baselineId,candidateId,now=Date.now()}={}){
 if(!Array.isArray(rows)||!baselineId||!candidateId||baselineId===candidateId||!integer(now))
 throw new TypeError('Frozen distinct policy IDs, valid now and rows required');
 const groups=new Map(),dupes=new Set(),counts={invalid:0,duplicate:0,unpaired:0,pending:0,missing:0,overlapExcluded:0};
 for(const r of rows){
  if(!valid(r)||r.completedAt>now||r.policyId!==(r.arm==='baseline'?baselineId:candidateId)){counts.invalid++;continue}
  const key=[r.symbol,r.anchor,r.horizon].join('|'),g=groups.get(key)??{};
  if(g[r.arm]){dupes.add(key);counts.duplicate++}else g[r.arm]=r;
  groups.set(key,g);
 }
 const pairs=[];
 for(const [key,g] of groups){
  if(dupes.has(key))continue;
  const a=g.baseline,b=g.candidate;
  if(!a||!b){counts.unpaired++;continue}
  if(a.state==='MISSING'||b.state==='MISSING'){counts.missing++;continue}
  if(a.state==='PENDING'||b.state==='PENDING'){counts.pending++;continue}
  // Both arms must have observed decisions no later than their frozen completion;
  // skipped windows carry zero exposure, not a fictional winning trade.
  pairs.push({a,b,end:Math.max(a.completedAt,b.completedAt)});
 }
 pairs.sort((x,y)=>x.a.anchor-y.a.anchor||x.a.symbol.localeCompare(y.a.symbol));
 const horizons={};
 for(const h of NEXT_POLICY.horizons){
  const lastEnd=new Map(),accepted=[];
  for(const p of pairs.filter(p=>p.a.horizon===h)){
   if(p.a.anchor<(lastEnd.get(p.a.symbol)??0)){counts.overlapExcluded++;continue}
   accepted.push(p);lastEnd.set(p.a.symbol,p.end);
  }
  const baseline=metrics(accepted.map(p=>p.a)),candidate=metrics(accepted.map(p=>p.b));
  const ret=r=>r.state==='ENTERED'?r.netBps:0;
  horizons[h]={pairs:accepted.length,baseline,candidate,pairedDeltaNetBps:mean(accepted.map(p=>ret(p.b)-ret(p.a))),
   sufficientCountOnly:accepted.length>=NEXT_POLICY.minimumPairs};
 }
 return {policy:NEXT_POLICY.version,mode:NEXT_POLICY.mode,baselineId,candidateId,counts,horizons,
  readyForPromotion:false,ordersSent:0,phoneNotices:0,
  caveat:'Per-symbol nonoverlap only; cross-asset dependence, actual fills, funding and independent forward validation require separate checks. Input records must come from verified durable receipts; this function is not a collector.'};
}
