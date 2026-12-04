// №110 MASTER BRAIN phase 1: a read-only point-in-time join of existing
// encrypted receipts. No live vote, no phone alerts, no external requests.
// A missing receipt is UNKNOWN, not neutral or an opposing vote.
const MIN=60000,DAY=86400000,H=[5,15];
const SOURCE_KEYS=['FORECAST','EARLY_WATCH','FOLLOWER','EARLY_CONTROL'];
const START=Date.parse('2026-12-01T08:00:00Z');
const LOOKBACK=15*MIN,COST=22;
const validSide=s=>s==='LONG'||s==='SHORT';
const validTime=t=>Number.isSafeInteger(t)&&t>0;
const validSymbol=s=>typeof s==='string'&&/^[A-Z0-9]{2,30}$/.test(s);
const validMove=x=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=1e6;
const round=n=>Math.round(n*100)/100;
const policy=Object.freeze({
 version:'v110-master-confluence-shadow-v1',
 registrationBoundaryUtc:new Date(START).toISOString(),
 lookbackMinutes:15,minimumAgreeingSources:2,maximumConflictingSources:0,
 sourceKeys:SOURCE_KEYS,proxyRoundTripCostBps:COST,
 researchOnly:true,liveChanges:0,ordersSent:0,additionalMarketRequests:0,
 autoPromotion:false,newsIntegrated:false,gtaIpoIntegrated:false
});
function index(rows,timeKey,sideOf,include=()=>true){
 const out=new Map();
 for(const r of rows){
  if(!r||!include(r)||!validSymbol(r.symbol)||!validTime(r[timeKey]))continue;
  const side=sideOf(r);if(!validSide(side))continue;
  if(!out.has(r.symbol))out.set(r.symbol,[]);
  out.get(r.symbol).push({at:r[timeKey],side});
 }
 for(const a of out.values())a.sort((x,y)=>x.at-y.at);
 return out;
}
function latest(index,symbol,t,side){
 const a=index.get(symbol)||[];
 let lo=0,hi=a.length;
 while(lo<hi){
  const mid=(lo+hi)>>1;
  if(a[mid].at<t)lo=mid+1;else hi=mid;
 }
 const r=a[lo-1];
 if(!r||t-r.at>LOOKBACK)return 'UNKNOWN';
 // Equal-time contradictory receipts have no trustworthy latest ordering.
 for(let i=lo-2;i>=0&&a[i].at===r.at;i--)
  if(a[i].side!==r.side)return 'AMBIGUOUS';
 return r.side===side?'AGREE':'CONFLICT';
}
function stats(rows){
 return {total:rows.length,distinctUtcDays:new Set(rows.map(r=>Math.floor(r.sentAt/DAY))).size,
  distinctSymbols:new Set(rows.map(r=>r.symbol)).size,
  horizons:Object.fromEntries(H.map(h=>{
   const observed=rows.filter(r=>r.windows?.[h]?.status==='OBSERVED'&&validMove(r.windows[h].moveBps));
   const pending=rows.filter(r=>r.windows?.[h]?.status==='PENDING').length;
   const good=observed.filter(r=>r.windows[h].moveBps>0).length;
   const strong=observed.filter(r=>r.windows[h].moveBps>=50).length;
   const adverseStrong=observed.filter(r=>r.windows[h].moveBps<=-50).length;
   const cost=observed.filter(r=>r.windows[h].moveBps>COST).length;
   const mean=observed.length?observed.reduce((n,r)=>n+r.windows[h].moveBps,0)/observed.length:null;
   return [h,{observed:observed.length,pending,unknown:rows.length-observed.length-pending,
    favorable:good,strong50bps:strong,adverse50bps:adverseStrong,aboveCostProxy:cost,
    favorablePct:observed.length>=20?round(100*good/observed.length):null,
    strong50Pct:observed.length>=20?round(100*strong/observed.length):null,
    meanSignedBps:observed.length>=20?round(mean):null,
    meanAfter22bpsProxy:observed.length>=20?round(mean-COST):null}];
  }))};
}
// The alternatives are fixed before prospective use. Missing confirmation is
// not opposition. Compare on identical actually published RADAR receipts.
const FLEX_START=Date.parse('2026-12-04T05:00:00Z');
function flexibleCohort(rows){
 const groups={
  radarOnly:rows,
  radarPlusOne:rows.filter(r=>Object.values(r.votes).includes('AGREE')&&!Object.values(r.votes).some(v=>v==='CONFLICT'||v==='AMBIGUOUS')),
  radarNoKnownConflict:rows.filter(r=>!Object.values(r.votes).some(v=>v==='CONFLICT'||v==='AMBIGUOUS')),
  radarPlusForecastOrFollower:rows.filter(r=>[r.votes.FORECAST,r.votes.FOLLOWER].includes('AGREE')&&!Object.values(r.votes).some(v=>v==='CONFLICT'||v==='AMBIGUOUS')),
  legacyTwoExtra:rows.filter(r=>r.selected)
 };
 return Object.fromEntries(Object.entries(groups).map(([k,rs])=>[k,{
  ...stats(rs),coveragePct:rows.length?round(100*rs.length/rows.length):null,
  byDirection:Object.fromEntries(['LONG','SHORT'].map(s=>[s,stats(rs.filter(r=>r.direction===s))]))
 }]));
}
// Anchor on an actual forecast or sampled follower candidate, not an already
// confirmed entry. Only actual later RADAR receipts count as confirmation.
// Outcomes after confirmation use the confirmed entry reference, never the
// earlier forecast price. Source cohorts overlap and must not be added.
function leadToRadar(input,confirmed,now){
 const chosen=[],last=new Map();
 for(const x of input.sort((a,b)=>a.sentAt-b.sentAt)){
  if(!validSymbol(x.symbol)||!validSide(x.direction)||!validTime(x.sentAt)||x.sentAt>now)continue;
  const key=x.symbol;
  if(x.sentAt-(last.get(key)??-Infinity)<30*MIN)continue;
  last.set(key,x.sentAt);chosen.push(x);
 }
 const bySymbol=new Map();
 for(const c of confirmed){
  if(!bySymbol.has(c.symbol))bySymbol.set(c.symbol,[]);
  bySymbol.get(c.symbol).push(c);
 }
 for(const a of bySymbol.values())a.sort((x,y)=>x.sentAt-y.sentAt);
 function panel(rs,h){
  const mature=rs.filter(r=>r.sentAt+h*MIN<=now);
  const links=mature.map(r=>({r,c:(bySymbol.get(r.symbol)||[]).find(c=>c.sentAt>r.sentAt&&c.sentAt<=r.sentAt+h*MIN)}));
  const aligned=links.filter(x=>x.c?.direction===x.r.direction);
  const opposite=links.filter(x=>x.c&&x.c.direction!==x.r.direction);
  const dedup=[...new Map(aligned.map(x=>[x.c.id,x.c])).values()];
  return {matured:mature.length,pending:rs.length-mature.length,matchedSameDirection:aligned.length,
   matchedOppositeFirst:opposite.length,noArchivedRadar:mature.length-aligned.length-opposite.length,
   uniqueConfirmedEntries:dedup.length,
   meanLeadMinutes:aligned.length?round(aligned.reduce((n,x)=>n+(x.c.sentAt-x.r.sentAt)/MIN,0)/aligned.length):null,
   afterActualRadar:stats(dedup)};
 }
 return {anchorCount:chosen.length,historical:Object.fromEntries([5,10,15].map(h=>[h,panel(chosen.filter(r=>r.sentAt<FLEX_START),h)])),
  forward:Object.fromEntries([5,10,15].map(h=>[h,panel(chosen.filter(r=>r.sentAt>=FLEX_START),h)]))};
}
function cohort(rows){
 const selected=rows.filter(r=>r.selected);
 const excluded=rows.filter(r=>!r.selected);
 return {baseline:stats(rows),selected:stats(selected),notSelected:stats(excluded),
  sourceCoverage:Object.fromEntries(SOURCE_KEYS.map(k=>[k,Object.fromEntries(
   ['AGREE','CONFLICT','UNKNOWN','AMBIGUOUS'].map(s=>[s,rows.filter(r=>r.votes[k]===s).length]))])),
  byDirection:Object.fromEntries(['LONG','SHORT'].map(side=>[side,{
   baseline:stats(rows.filter(r=>r.direction===side)),selected:stats(selected.filter(r=>r.direction===side))
  }])),
  selectedCoveragePct:rows.length?round(100*selected.length/rows.length):null};
}
export function summarizeMasterConfluence({confirmedRows=[],forecastRows=[],earlyRows=[],followerRows=[],earlyControlRows=[]}={},now=Date.now()){
 const base={mode:'V110_MASTER_BRAIN_CONFLUENCE_SHADOW',policy,
  status:'RESEARCH_ONLY',recommendation:'KEEP_108',
  news:{NEWS_RADAR:'NOT_JOINED',GTA_RADAR:'NOT_JOINED',IPO_RADAR:'NOT_JOINED'},
  caveat:'Latest strictly prior receipt per source, same symbol, <=15m. FORECAST/EARLY_WATCH are published alerts; FOLLOWER/EARLY_CONTROL are sampled research receipts, not live alerts. Sources share market inputs and are not independent. Unknown means no matched archived receipt, not a negative prediction. Calendar-forward cohort is not a frozen live-decision ledger. Outcomes are signed post-alert closes, not executable trades; 22bps proxy excludes actual spread/funding. Never promotes a live rule.'};
 const inputs=[confirmedRows,forecastRows,earlyRows,followerRows,earlyControlRows];
 if(inputs.some((a,i)=>!Array.isArray(a)||a.length>[1200,5000,2000,2000,3500][i])||!validTime(now))
  return {...base,status:'INVALID_INPUT'};
 const sources={
  FORECAST:index(forecastRows,'sentAt',r=>r.direction),
  EARLY_WATCH:index(earlyRows,'sentAt',r=>r.direction,r=>r.watchType==='PRE_BREAK'),
  FOLLOWER:index(followerRows,'frozenAt',r=>r.direction,r=>r.source==='OIDC_JOURNAL_PROSPECTIVE_16_CRYPTO'),
  EARLY_CONTROL:index(earlyControlRows,'frozenAt',r=>r.direction==='LONG_BIAS'?'LONG':r.direction==='SHORT_BIAS'?'SHORT':null,
   r=>r.source==='V110_OIDC_20M_SAMPLED_16_CRYPTO')
 };
 const seen=new Set(),rows=[];
 for(const c of confirmedRows){
  if(!c||!validSymbol(c.symbol)||!validSide(c.direction)||!validTime(c.sentAt)||c.sentAt>now||
   typeof c.id!=='string'||seen.has(c.id))continue;
  seen.add(c.id);
  const votes=Object.fromEntries(SOURCE_KEYS.map(k=>[k,latest(sources[k],c.symbol,c.sentAt,c.direction)]));
  const values=Object.values(votes);
  const selected=values.filter(x=>x==='AGREE').length>=2&&!values.some(x=>x==='CONFLICT'||x==='AMBIGUOUS');
  rows.push({id:c.id,symbol:c.symbol,direction:c.direction,sentAt:c.sentAt,windows:c.windows,votes,selected});
 }
 return {...base,historical:cohort(rows.filter(r=>r.sentAt<START)),
  calendarForward:cohort(rows.filter(r=>r.sentAt>=START)),
  all:cohort(rows),
  flexibleDecisionStudy:{
   version:'master-flexible-v2',researchOnly:true,ordersSent:0,liveChanges:0,
   prospectiveBoundaryUtc:new Date(FLEX_START).toISOString(),
   historical:flexibleCohort(rows.filter(r=>r.sentAt<FLEX_START)),
   prospective:flexibleCohort(rows.filter(r=>r.sentAt>=FLEX_START)),
   forecastToRadar:leadToRadar(forecastRows.map(r=>({symbol:r?.symbol,direction:r?.direction,sentAt:r?.sentAt})),rows,now),
   followerToRadar:leadToRadar(followerRows.filter(r=>r?.source==='OIDC_JOURNAL_PROSPECTIVE_16_CRYPTO').map(r=>({symbol:r.symbol,direction:r.direction,sentAt:r.frozenAt})),rows,now),
   preBreakToRadar:leadToRadar(earlyRows.filter(r=>r?.watchType==='PRE_BREAK').map(r=>({symbol:r.symbol,direction:r.direction,sentAt:r.sentAt})),rows,now),
   caveat:'Retrospective subsets of actually sent RADAR only; cannot establish new missed entries or executable prices. First later RADAR receipt must agree, no lookahead in votes; 30m source-symbol spacing. Sampled follower not necessarily phone delivery. Calendar-forward does not establish synchronized live snapshots. Compare strong and adverse moves, cost proxy, coverage; no automatic promotion.'
  }};
}
