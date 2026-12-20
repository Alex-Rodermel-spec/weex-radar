// #403 extends the canonical timing study; no new scheduler, data fetch,
// execution model, portfolio, risk change, or promotion path.
import {MEMORY_SYMBOLS,memoryGroup} from '../memory-universe.mjs';
import {profileEvidence} from './market-profiles-367.mjs';
import {sessionForMarket} from './mega-market-entry.mjs';
const M=60000,DAY=1440*M,W=30*M,SPAN=7*DAY;
export const AUDIT403='canonical-audit-403-v1';
export const ARMS403=['VALID_PATH','RR1','FULL','WITHOUT_RR1','WITHOUT_CHASE8','WITHOUT_ATR','ATR_CHASE','DELAY5_RR1','DELAY10_RR1','DELAY15_RR1','RETEST_RR1'];
export const COLUMNS403=['expected','measured','skipped','missing','netBps','stressBps','wins'];
const phase=(s,t)=>t<s.since+SPAN?'TRAIN':t<s.since+2*SPAN?'HOLDOUT':'FORWARD';
const side=d=>d===1?'LONG':'SHORT';
const finite=Number.isFinite;
const blank=()=>[0,0,0,0,0,0,0];
const add=(a,v)=>{a[0]++;if(!v)a[3]++;else if(v.skipped)a[2]++;else{a[1]++;a[4]+=v.netBps;a[5]+=v.stressBps;a[6]+=Number(v.netBps>0);}};
const mark=(o,k,v)=>add(o[k]??=blank(),v);
const skip={skipped:true};
const valid=v=>v?.status==='MEASURED'&&[v.entry,v.entryAt,v.netBps,v.stressBps,v.netRR].every(finite)&&v.entry>0;
const result=v=>v?.skipped?skip:valid(v)?v:null;
export function begin403(prior,slot){
 return prior?.policy===AUDIT403?prior:{policy:AUDIT403,since:slot,slot:slot-M,pending:{},cells:{},news:{},refusals:{},lineage:{},moves:{},moveMissing:{},sourceCoverage:{},recentMoves:[],window:null,errors:0,boundary:0};
}
export function newsContext403(news,symbol,now){
 if(news?.policy!=='weex-news-memory-v1'||!finite(news.checkedAt)||news.checkedAt>now||now-news.checkedAt>25*M||!['FETCHED','PARTIAL'].includes(news.state))return 'UNKNOWN';
 return (news.events??[]).some(e=>finite(e.firstSeenAt)&&e.firstSeenAt<=now&&now-e.firstSeenAt<=60*M&&e.symbols?.includes(symbol))?'MATCHED_RECENT_DISCOVERY':'NO_MATCH_OBSERVED_FEED';
}
export function freeze403(s,q,p,row,btc,slot,now,news,decision){
 const ph=phase(s,q.first);
 if(ph!==phase(s,q.first+W)){s.boundary++;return;}
 const e=profileEvidence(q,row,btc,slot);
 const sources=['EARLY','EARLY_WEDGE','RADAR','FORECAST','FOLLOWER'].filter(k=>p.sources?.includes(k));
 const same=decision?.id===q.id;
 const conflict=same&&Object.values(decision.receiptStates??{}).some(x=>x==='CONFLICT'||x==='MIXED');
 const lineage=conflict?'CONFLICT':sources.length? sources.join('+'):'NO_TRACKED_SOURCE';
 s.pending[q.id]={phase:ph,atr:finite(e?.atrBps)?e.atrBps:null,atrCost:e?.atrCost??null,news:newsContext403(news,q.symbol,now),lineage,refusal:null};
}
export function trackRefusal403(s,id,reason){
 // Known reason labels only. Unknown/no audit is not proof of acceptance.
 if(s.pending[id]&&typeof reason==='string'&&/^[A-Z_]{1,60}$/.test(reason))s.pending[id].refusal=reason;
}
function economics(q,v,rr=true){
 const x=result(v);if(!x||x.skipped)return x;
 const risk=10000*q.d*(1-q.stop/x.entry)+q.cost,reward=10000*q.d*(q.target/x.entry-1)-q.cost;
 if(!sessionForMarket(memoryGroup(q.symbol),x.entryAt)||risk<=0||risk>250||reward<=0||(rr&&x.netRR<1))return skip;
 return x;
}
export function compare403(q,meta,raw){
 const b=result(raw?.DELAY_0),rr=economics(q,b),lo=economics(q,b,false);
 const atr=meta.atr,known=finite(atr)&&atr>0&&finite(meta.atrCost);
 const check=(v,chase,range)=>{
  if(!v||v.skipped)return v;
  if((range||chase==='ATR')&&!known)return null;
  const chased=10000*q.d*(v.entry/q.level-1);
  const limit=chase==='ATR'?Math.max(3,Math.min(20,.25*atr)):chase;
  if((range&&atr<meta.atrCost*q.cost)||(limit!==null&&chased>limit))return skip;
  return v;
 };
 return {VALID_PATH:b,RR1:rr,FULL:check(rr,8,true),WITHOUT_RR1:check(lo,8,true),WITHOUT_CHASE8:check(rr,null,true),
  WITHOUT_ATR:check(rr,8,false),ATR_CHASE:check(rr,'ATR',true),
  DELAY5_RR1:economics(q,raw?.DELAY_5),DELAY10_RR1:economics(q,raw?.DELAY_10),DELAY15_RR1:economics(q,raw?.DELAY_15),RETEST_RR1:economics(q,raw?.RETEST_5)};
}
export function settle403(s,q,raw){
 const m=s.pending[q.id];if(!m)return;
 delete s.pending[q.id];
 const group=memoryGroup(q.symbol);if(!group)return;
 const key=m.phase+'/'+q.symbol+'/'+side(q.d),cohort=s.cells[key]??={};
 const values=compare403(q,m,raw);
 for(const id of ARMS403)mark(cohort,id,values[id]);
 // Strata compare identical RR1 rule, not different entry mechanics.
 // Exposure counts are opportunity counts, not independent observations.
 const k=m.phase+'/'+group+'/'+side(q.d)+'/';
 mark(s.news,k+m.news,values.RR1);
 mark(s.refusals,k+(m.refusal??'UNKNOWN_OR_NOT_RECORDED'),values.VALID_PATH);
 mark(s.lineage,k+m.lineage,values.RR1);
}
const validBar=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(x=>finite(x)&&x>0)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
export function observe403(s,rows,decision,lifecycle,slot,now){
 // Non-overlapping closed 30m market windows. No backfill of source receipts.
 const from=Math.floor(slot/W)*W,old=s.window;
 if(old&&old.from<from){
  const ph=phase(s,old.from);
  if(old.startedAt===old.from&&old.from+W===from&&phase(s,from-1)===ph){
   for(const symbol of MEMORY_SYMBOLS){
    const row=rows.get(symbol),map=new Map();for(const b of row?.closedBars??[])map.set(b.t,map.has(b.t)?null:b);
    const bars=Array.from({length:30},(_,i)=>map.get(old.from+i*M));
    if(!bars.every((b,i)=>validBar(b,old.from+i*M))){const k=ph+'/'+symbol;s.moveMissing[k]=(s.moveMissing[k]??0)+1;continue;}
    const move=10000*(bars.at(-1).c/bars[0].o-1);
    const k=ph+'/'+symbol+'/'+side(move>=0?1:-1),z=s.moves[k]??=[0,0,0,0,0,0];
    z[0]++;if(Math.abs(move)<50)continue;z[1]++;
    const flags=old.signals[symbol]??0,dir=move>=0?1:2;
    const state=flags&dir?'DIRECTION_SEEN':old.coverage===30?(flags?'OPPOSITE_ONLY':'NO_DIRECTION_SEEN'):'RECEIPT_COVERAGE_UNKNOWN';
    z[{'DIRECTION_SEEN':2,'OPPOSITE_ONLY':3,'NO_DIRECTION_SEEN':4,'RECEIPT_COVERAGE_UNKNOWN':5}[state]]++;
    if(symbol==='BTCUSDT'||Math.abs(move)>=100){s.recentMoves.push({symbol,from:old.from,to:from,moveBps:move,state,receiptMinutes:old.coverage});s.recentMoves=s.recentMoves.slice(-16);}
   }
  }
  s.window=null;
 }
 if(!s.window)s.window={from,startedAt:slot,coverage:0,signals:{}};
 const w=s.window;
 if(decision?.state==='OBSERVED'&&decision.slot===slot&&decision.inputSlot===slot){
  w.coverage++;
  const ph=phase(s,slot);
  for(const d of decision.decisions??[]){
   if(!MEMORY_SYMBOLS.includes(d.symbol))continue;
   const z=s.sourceCoverage[ph+'/'+d.symbol]??=Array(10).fill(0);
   z[0]++;z[1]+=Number(d.reasons?.some(k=>['DIRECTION_CONFLICT','RECEIPT_ALIGNMENT_CONFLICT','ENTRY_TIME_CONFLICT'].includes(k))??false);
   for(const [i,src] of ['RADAR','FORECAST','FOLLOWER','EARLY'].entries()){
    z[2+2*i]+=Number(d.sources?.includes(src)||(src==='EARLY'&&d.sources?.includes('EARLY_WEDGE'))||false);
    z[3+2*i]+=Number(d.directReceiptSources?.includes(src)||false);
   }
  }
  for(const d of decision.decisions??[])if(d.validCount>0&&['LONG','SHORT'].includes(d.direction)&&MEMORY_SYMBOLS.includes(d.symbol))w.signals[d.symbol]=(w.signals[d.symbol]??0)|(d.direction==='LONG'?1:2);
 }
 for(const p of Object.values(lifecycle?.records??{}))if(p.firstSeenAt===now&&MEMORY_SYMBOLS.includes(p.symbol)&&['LONG','SHORT'].includes(p.direction))w.signals[p.symbol]=(w.signals[p.symbol]??0)|(p.direction==='LONG'?1:2);
 // Bound pending metadata to the existing canonical seeds in the caller.
 s.slot=slot;
}
export function audit403View(s){
 if(s?.policy!==AUDIT403)return null;
 return {policy:AUDIT403,since:s.since,slot:s.slot,phase:phase(s,s.slot),configured:MEMORY_SYMBOLS.length,configuredInstrumentDirections:MEMORY_SYMBOLS.length*2,instruments:MEMORY_SYMBOLS,arms:ARMS403,columns:COLUMNS403,cells:s.cells,news:s.news,refusals:s.refusals,lineage:s.lineage,moveColumns:['validWindows','strongWindows','directionSeen','oppositeOnly','noDirectionSeen','coverageUnknown'],moves:s.moves,moveMissing:s.moveMissing,sourceCoverageColumns:['commonReceiptMinutes','conflictMinutes','radarProvenance','radarDirect','forecastProvenance','forecastDirect','followerProvenance','followerDirect','earlyProvenance','earlyDirectUnavailable'],sourceCoverage:s.sourceCoverage,recentMoves:s.recentMoves,pending:Object.keys(s.pending).length,errors:s.errors,boundary:s.boundary,ordersSent:0,automaticPromotion:false,fundingVerified:false,
 notes:'Same frozen canonical timing candles, fixed calendar H30; 26bps plus observed spread, +10bps stress, funding unknown. ATR from existing profile evidence at observation. RR1, 8bps chase, ATR >=1.3x costs, risk <=250bps; ATR chase clamp(0.25 ATR,3,20bps) is a fixed hypothesis. News association only, rotating discovery feed not all news. Source lineage is not independent voting. Strong window = absolute open-to-close >=50bps; direction seen within window not capture, absence only with full common receipt coverage. No actual fill or portfolio qualification.'};
}
export function audit403Train(s,slot){
 if(s?.policy!==AUDIT403||s.slot!==slot||phase(s,slot)!=='TRAIN')return null;
 const sum={};
 for(const [key,row] of Object.entries(s.cells))if(key.startsWith('TRAIN/')){
  const d=key.split('/')[2];for(const id of ARMS403){const a=row[id];if(!a)continue;const z=sum[d+'/'+id]??=blank();a.forEach((v,i)=>z[i]+=v);}
 }
 // Bounded TRAIN-only news and filter aggregates. No IDs, timestamps or holdout.
 const news={};for(const [key,a] of Object.entries(s.news))if(key.startsWith('TRAIN/')){const k=key.split('/').slice(2).join('/'),z=news[k]??=blank();a.forEach((v,i)=>z[i]+=v);}
 const round=a=>a.map(v=>Math.round(v*100)/100);
 const rows=Object.entries(sum).filter(([,a])=>a[0]>=10).map(([k,a])=>[k,...round(a)]);
 const n=Object.entries(news).filter(([,a])=>a[0]>=10).map(([k,a])=>[k,...round(a)]);
 return rows.length||n.length?{scope:'CANONICAL_403_TRAIN_CALENDAR_H30',columns:['key',...COLUMNS403],news:n,rows:rows.slice(0,22)}:null;
}

export {economics as economics403};
