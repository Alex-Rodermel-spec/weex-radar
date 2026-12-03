// Fixed exploratory follower priority, not an entry gate or a trained model.
// Prior closed 15m range measures historical amplitude, not future capacity.
// No hard-coded asset preferences, no future outcomes in notification ordering.
export const FOLLOWER_AMPLITUDE_POLICY=Object.freeze({
 version:'follower-prior-lead-amplitude-v1',rangeTargetBps:50,
 forwardStart:Date.UTC(2026,11,4),liveEligibilityChanged:false,
 targetCheckpointBps:50,accuracyProven:false
});
export const validRange=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=10000;
const early=r=>r.leadTimeEvidence==='EARLIER_LEADERS_WITH_QUIET_FOLLOWER'?1:0;
const range=r=>validRange(r.recent15mRangeBps)?r.recent15mRangeBps:-1;
export const followerAmplitudeClass=r=>range(r)<0?'UNKNOWN':range(r)>=50?'AT_LEAST_50_BPS':'UNDER_50_BPS';
export const compareFollowerQuiet=(a,b)=>b.leaderCount-a.leaderCount||
 Math.abs(a.local5mBodyBps)-Math.abs(b.local5mBodyBps)||a.symbol.localeCompare(b.symbol);
export function compareFollowerPriority(a,b){
 return early(b)-early(a)||range(b)-range(a)||compareFollowerQuiet(a,b);
}
const H=[5,10,15],MIN=60000;
const observed=r=>H.every(h=>r.horizons?.[h]?.status==='OBSERVED'&&Number.isFinite(r.horizons[h].signedBps));
const strong=r=>H.some(h=>r.horizons[h].signedBps>=50);
function metric(rows){
 const valid=rows.filter(observed),n=valid.length,k=valid.filter(strong).length;
 return {total:rows.length,observed:n,strong:k,strongPct:n>=30?Math.round(1000*k/n)/10:null,
  mean15mBps:n>=30?Math.round(100*valid.reduce((s,r)=>s+r.horizons[15].signedBps,0)/n)/100:null};
}
export function summarizeFollowerAmplitude(rows,now){
 const forward=rows.filter(r=>r.frozenAt>=FOLLOWER_AMPLITUDE_POLICY.forwardStart&&
  r.frozenAt+20*MIN<=now&&validRange(r.recent15mRangeBps)&&
  Number.isFinite(r.preMove15mBps)&&Math.abs(r.preMove15mBps)<=25);
 const cohorts=new Map();
 for(const r of forward){const k=r.fiveClosedAt+'|'+r.direction;
  if(!cohorts.has(k))cohorts.set(k,[]);cohorts.get(k).push(r);}
 const matched=[...cohorts.values()].filter(g=>g.length>=2&&g.every(observed));
 const old=matched.map(g=>[...g].sort(compareFollowerQuiet)[0]);
 const next=matched.map(g=>[...g].sort(compareFollowerPriority)[0]);
 const bySymbol=Object.fromEntries([...new Set(forward.map(r=>r.symbol))].sort().map(s=>[s,metric(forward.filter(r=>r.symbol===s))]));
 return {policy:FOLLOWER_AMPLITUDE_POLICY,notTrade:true,ordersSent:0,
  status:'COLLECTING_FORWARD',forwardQualified:forward.length,matchedCohorts:matched.length,
  sameSelection:old.filter((r,i)=>r.id===next[i].id).length,
  oldQuietFirst:metric(old),priorLeadAmplitudeFirst:metric(next),
  byAmplitude:{under50:metric(forward.filter(r=>range(r)<50)),atLeast50:metric(forward.filter(r=>range(r)>=50))},
  bySymbol,warning:'Only protected journal observations, not phone receipts. Matched priority comparison does not imply a trade fill or causal edge. No legacy feature backfill, no threshold promotion.'};
}
