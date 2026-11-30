// Research-only historical leader/follower selection. Frozen candidates and
// their actual future closes, no exchange calls, orders or phone permission.
// Exact same-symbol/direction history with >=50% leader-set Jaccard overlap.
// UTC-day split and embargo prevent future outcomes leaking into selection.
const DAY=86400000,MIN=60000,H=[5,10,15],TARGET=50;
const days=rs=>new Set(rs.map(r=>Math.floor(r.frozenAt/DAY))).size;
const pct=(a,b)=>b?Math.round(10000*a/b)/100:null;
const jaccard=(a,b)=>{const s=new Set(a),t=new Set(b);
 return [...s].filter(x=>t.has(x)).length/new Set([...s,...t]).size;};
const observed=r=>H.every(h=>r.horizons?.[h]?.status==='OBSERVED'&&
 Number.isFinite(r.horizons[h].signedBps));
const outcome=r=>H.find(h=>r.horizons[h].signedBps>=TARGET)??0;
const groupKey=r=>r.fiveClosedAt+'|'+r.direction;
function groups(rows){const m=new Map();for(const r of rows){
 const k=groupKey(r);if(!m.has(k))m.set(k,[]);m.get(k).push(r);
 }return [...m.values()];}
const quiet=(a,b)=>b.leaderCount-a.leaderCount||
 Math.abs(a.local5mBodyBps)-Math.abs(b.local5mBodyBps)||a.symbol.localeCompare(b.symbol);
function evidence(candidate,train){
 const similar=train.filter(r=>r.symbol===candidate.symbol&&
  r.direction===candidate.direction&&jaccard(r.leaderSymbols,candidate.leaderSymbols)>=.5);
 if(similar.length<12||days(similar)<4)return null;
 const counts=H.map(h=>similar.filter(r=>outcome(r)===h).length);
 const i=counts.reduce((best,n,i)=>n>counts[best]?i:best,0);
 const successes=counts.reduce((a,b)=>a+b,0);
 // Prior smoothing: weak sparse groups cannot win on a single event.
 const score=(successes+1)/(similar.length+10);
 return {horizon:H[i],score,n:similar.length,strong:successes,
  meanSigned15:similar.reduce((sum,r)=>sum+r.horizons[15].signedBps,0)/similar.length};
}
function metrics(picks){
 const n=picks.length,strong=picks.filter(p=>outcome(p.row)!==0).length;
 const exact=picks.filter(p=>p.horizon&&outcome(p.row)===p.horizon).length;
 return {n,strong,exactCheckpoint:exact,strongPct:n>=20?pct(strong,n):null,
  exactCheckpointPct:n>=20?pct(exact,n):null,
  meanSigned15mBps:n>=20?Math.round(100*picks.reduce((s,p)=>s+p.row.horizons[15].signedBps,0)/n)/100:null};
}
export function evaluateFollowerEvidence(rows,now=Date.now()){
 const base={mode:'V110_FOLLOWER_LEADER_SET_EVIDENCE_SHADOW',targetBps:TARGET,
  checkpoints:H,phoneDeliveryApproved:false,ordersSent:0,live108Changed:false,
  minHistoricalMatches:12,minHistoricalDays:4,minLeaderSetOverlap:.5,
  recommendation:'RESEARCH_ONLY',note:'Historical checkpoint >=0.5%, not actual onset or causal lead-lag. Baseline is old quiet-first rule on the SAME protected journal cohorts, not phone receipts. No untouched forward validation; no phone approval.'};
 if(!Array.isArray(rows)||rows.length>2000||!Number.isSafeInteger(now))return {...base,status:'INVALID_INPUT'};
 // Caller supplies validated journal rows. A full bucket must have outcomes:
 // missing/unmatured peers cannot create a cherry-picked winner.
 const eligible=rows.filter(r=>r&&Number.isSafeInteger(r.frozenAt)&&
  r.frozenAt+20*MIN<=now&&Array.isArray(r.leaderSymbols)&&r.leaderSymbols.length>=6);
 const complete=groups(eligible).filter(g=>g.every(observed));
 const all=complete.flat();
 const ds=[...new Set(all.map(r=>Math.floor(r.frozenAt/DAY)))].sort((a,b)=>a-b);
 const countsBySymbol=Object.fromEntries([...new Set(all.map(r=>r.symbol))].sort().map(symbol=>{
  const s=all.filter(r=>r.symbol===symbol);
  return [symbol,{observed:s.length,strong:s.filter(r=>outcome(r)!==0).length,
   strongPct:s.length>=20?pct(s.filter(r=>outcome(r)!==0).length,s.length):null}];
 }));
 const progress={eligible:all.length,completeCohorts:complete.length,distinctDays:ds.length,bySymbol:countsBySymbol};
 if(ds.length<6)return {...base,...progress,status:'INSUFFICIENT_DAYS'};
 const cut=ds[Math.max(4,Math.min(ds.length-2,Math.floor(ds.length*.7)))]*DAY;
 const train=all.filter(r=>r.frozenAt<cut-30*MIN);
 const holdout=complete.filter(g=>g.every(r=>r.frozenAt>=cut+30*MIN));
 const old=[],selected=[],matchedOld=[];
 for(const g of holdout){
  // Current anti-chase filter; earlier-leader evidence must be present
  // for new selection. Do not reconstruct missing historic features.
  const qualified=g.filter(r=>Number.isFinite(r.preMove15mBps)&&Math.abs(r.preMove15mBps)<=25);
  if(!qualified.length)continue;
  const baseline=[...qualified].sort(quiet)[0];
  old.push({row:baseline,horizon:0});
  const choices=qualified.filter(r=>r.leadTimeEvidence==='EARLIER_LEADERS_WITH_QUIET_FOLLOWER')
   .map(row=>({row,ev:evidence(row,train)}))
   .filter(x=>x.ev&&x.ev.strong>=3&&x.ev.meanSigned15>0)
   .sort((a,b)=>b.ev.score-a.ev.score||b.ev.meanSigned15-a.ev.meanSigned15||a.row.symbol.localeCompare(b.row.symbol));
  if(!choices.length)continue;
  const {row,ev}=choices[0];selected.push({row,horizon:ev.horizon});
  matchedOld.push({row:baseline,horizon:ev.horizon});
 }
 return {...base,...progress,status:'HISTORICAL_SCREEN_ONLY',trainN:train.length,
  trainDays:days(train),holdoutCohorts:holdout.length,oldPolicy:metrics(old),
  evidenceSelected:metrics(selected),matchedOldPolicy:metrics(matchedOld),
  coveragePct:pct(selected.length,old.length),requiresUntouchedForwardValidation:true};
}
