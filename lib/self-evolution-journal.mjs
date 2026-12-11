// Warm-start research from the actual encrypted journal. Historical outcomes nominate
// hypotheses, NEVER count as prospective evidence or grant live trading permission.
import {normalizePullbackStudy} from './v110-pullback-entry.mjs';
import {timingReturn} from './v110-entry-timing-grid.mjs';
import {evaluateV110StrongForward} from './v110-ml-shadow.mjs';
const M=60000,DAY=1440*M,COST=26,STRESS=10,START=Date.parse('2026-12-11T00:00:00Z'),CYCLE=14*DAY;
export const JOURNAL_POLICY='weex-journal-evolution-v1';
const SOURCES={PRE_BREAK:'earlyRows',RADAR:'confirmedAuditRows',FORECAST:'forecastRows',FOLLOWER:'leadLagRows'};
const KEYS=Object.keys(SOURCES).flatMap(source=>['LONG','SHORT'].map(side=>source+'_'+side));
const delays=source=>source==='PRE_BREAK'?[0,5,9,10,15]:[0,5,10,15];
const time=r=>r?.sentAt??r?.frozenAt;
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const rounded=n=>Math.round(n*100)/100;
function cohort(journal,source,side,from,to,now){
 const rows=(journal[SOURCES[source]]??[]).filter(r=>r?.direction===side&&typeof r.symbol==='string'&&Number.isSafeInteger(time(r))&&time(r)>=from&&time(r)<to&&time(r)+36*M<=now&&(source!=='PRE_BREAK'||r.watchType==='PRE_BREAK')).sort((a,b)=>time(a)-time(b));
 const last=new Map(),sample=[];
 for(const r of rows){
  const at=time(r);if(at-(last.get(r.symbol)??-Infinity)<30*M)continue;
  last.set(r.symbol,at);
  const study=source==='PRE_BREAK'?normalizePullbackStudy(r.pullbackStudy):null;
  const values=delays(source).map(d=>source==='PRE_BREAK'?study?.fixed.find(x=>x.minute===d)?.held15:timingReturn(r,d,15));
  sample.push({at,values:values.every(finite)?values:null});
 }
 return sample;
}
function compare(sample,source,delay){
 const i=delays(source).indexOf(delay),valid=sample.filter(r=>r.values),n=valid.length;
 const net=valid.reduce((sum,r)=>sum+r.values[i]-COST,0),base=valid.reduce((sum,r)=>sum+r.values[0]-COST,0);
 const days=new Map();
 for(const r of valid){const key=Math.floor(r.at/DAY),d=days.get(key)??[0,0];d[0]+=r.values[i]-COST-STRESS;d[1]+=r.values[i]-r.values[0];days.set(key,d);}
 return {expected:sample.length,n,coverage:sample.length?rounded(n/sample.length*100):0,days:days.size,netBps:n?rounded(net/n):null,stressBps:n?rounded(net/n-STRESS):null,baselineNetBps:n?rounded(base/n):null,liftBps:n?rounded((net-base)/n):null,positiveStressAndLiftDays:[...days.values()].filter(d=>d[0]>0&&d[1]>0).length};
}
export function freezeJournalPrior(journal,now){
 if(!journal?.exists||!Number.isSafeInteger(now))return null;
 const epoch=START+Math.floor((now-START)/CYCLE)*CYCLE;if(now<START||now>=epoch+7*DAY)return null;
 const candidates={};
 for(const [source] of Object.entries(SOURCES))for(const side of ['LONG','SHORT']){
  const s=cohort(journal,source,side,now-32*DAY,now-36*M,now);
  const ranked=delays(source).slice(1).map(delay=>({delay,...compare(s,source,delay)})).filter(x=>x.n>=40&&x.days>=3&&x.coverage>=25&&x.liftBps>=3).sort((a,b)=>b.liftBps-a.liftBps||a.delay-b.delay);
  candidates[source+'_'+side]={nomination:ranked[0]??null,baseline:compare(s,source,0)};
 }
 return {policy:JOURNAL_POLICY,epoch,frozenAt:now,endAt:now+7*DAY,candidates,notTrade:true};
}
export function validPrior(seed,epoch){
 return seed?.policy===JOURNAL_POLICY&&seed.epoch===epoch&&Number.isSafeInteger(seed.frozenAt)&&seed.frozenAt>=epoch&&seed.frozenAt<epoch+7*DAY&&seed.endAt===seed.frozenAt+7*DAY&&KEYS.every(k=>{const c=seed.candidates?.[k];return c&&c.baseline&& (c.nomination===null||delays(k.slice(0,k.lastIndexOf('_'))).slice(1).includes(c.nomination?.delay));});
}
export function evaluateJournalPrior(journal,seed,now){
 const complete=now>=seed.endAt+36*M,cohorts={};
 for(const source of Object.keys(SOURCES))for(const side of ['LONG','SHORT']){
  const key=source+'_'+side,c=seed.candidates[key];
  const sample=cohort(journal,source,side,seed.frozenAt+M,seed.endAt,now);
  const m=c.nomination?compare(sample,source,c.nomination.delay):null;
  const eligible=complete&&m&&m.n>=60&&m.coverage>=80&&m.days>=3&&m.stressBps>0&&m.liftBps>=5&&m.positiveStressAndLiftDays>=3;
  cohorts[key]={historical:c,forward:m,status:!c.nomination?'NO_HISTORICAL_NOMINATION':!complete?'FORWARD_COLLECTING':eligible?'RESEARCH_ADVANTAGE':m.n<60||m.coverage<80?'INSUFFICIENT_FORWARD':'REJECTED',liveEligible:false};
 }
 // Existing strong-move trial is reported separately. It is not a timing
 // sample, and its historical returns are not merged into prospective scores.
 let strong=null;try{const q=evaluateV110StrongForward(journal.forecastRows??[],journal.strongForwardTrial??null,now);strong={status:q.status,baseline:q.baseline??null,candidate:q.candidate??null,byDirection:q.byDirection??null,readyForPromotion:false};}catch{}
 return {policy:JOURNAL_POLICY,state:'ACTIVE',epoch:seed.epoch,frozenAt:seed.frozenAt,endAt:seed.endAt,checkedAt:now,complete,cohorts,strong,source:'EXISTING_ENCRYPTED_JOURNAL',historicalNotForward:true,notTrade:true,changesLiveSignals:false,ordersSent:0};
}
// One immutable seed per calendar generation. A storage outage never permits
// reselection using already-observed forward outcomes. No exchange requests.
export async function refreshJournalPrior({now,read,write,load}){
 const epoch=START+Math.floor((now-START)/CYCLE)*CYCLE;
 const path='self-evolution-journal/v1/'+epoch+'.json';
 const failure=state=>({policy:JOURNAL_POLICY,state,checkedAt:now,notTrade:true,changesLiveSignals:false,ordersSent:0});
 try{
  let seed=null;const blob=await read(path,{access:'private'});
  if(blob?.stream){const raw=await new Response(blob.stream).text();if(raw.length>64000)return failure('INVALID_SEED');seed=JSON.parse(raw);if(!validPrior(seed,epoch))return failure('INVALID_SEED');}
  else if(blob!==null&&blob!==undefined&&blob.statusCode!==404)return failure('SEED_UNAVAILABLE');
  if(!seed&&now>=epoch+7*DAY)return failure('WAIT_NEXT_GENERATION');
  const journal=await load(now);
  if(!journal?.exists)return failure('JOURNAL_UNAVAILABLE');
  if(!seed){seed=freezeJournalPrior(journal,now);if(!seed)return failure('NO_SEED');
   try{await write(path,JSON.stringify(seed),{access:'private',allowOverwrite:false,addRandomSuffix:false,contentType:'application/json'});}
   catch{return failure('SEED_WRITE_UNCONFIRMED');}
  }
  return evaluateJournalPrior(journal,seed,now);
 }catch{return failure('UNAVAILABLE');}
}
