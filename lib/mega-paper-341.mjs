// #341 experimental forward PAPER portfolio, never used for orders or alerts.
// Frozen candidates from #340: LONG wick/reclaim; SHORT same-candle climax/reclaim.
// Neither passed train and cost stress. This is a new test, not a promotion.
import {ATRZigZagClimax} from './atr-zigzag-climax.mjs';
const M=60000,DAY=1440*M,CAP=250,RISK=.005,MAX_DD=.10,MAX_DAILY=.04,HOLD=120;
export const POLICY='weex-mega-paper-341-v1';
const seed='mega-paper-341/v1/started.json';
const pos=x=>Number.isFinite(x)&&x>0;
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(pos)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h);
const round=x=>Math.round(x*1e6)/1e6;
const skip=(s,k)=>s.reasons[k]=(s.reasons[k]??0)+1;
export function createMegaPaper(slot){
 return {policy:POLICY,state:'RUNNING',startAt:slot,endAt:slot+3*DAY,slot:slot-M,balance:CAP,equity:CAP,peak:CAP,maxDrawdown:0,cycles:0,missingCycles:0,history:[],detectors:{},setups:{},lastCandidates:{},pending:null,position:null,reasons:{},days:{},unresolved:0};
}
function day(s,t){const k=new Date(t).toISOString().slice(0,10);return s.days[k]??=( {start:s.balance,net:0,trades:0});}
function close(s,p,t,price,reason){
 const gross=p.qty*p.d*(price-p.entry),fees=p.qty*(p.entry+price)*p.fee,slippage=p.qty*(p.entry+price)*p.slip,net=gross-fees-slippage;
 s.balance+=net;day(s,t).net+=net;day(s,t).trades++;
 s.history.push({symbol:p.symbol,direction:p.d===1?'LONG':'SHORT',route:p.route,confirmedAt:p.confirmedAt,touchAt:p.touchAt,reclaimAt:p.reclaimAt,entryAt:p.first,exitAt:t,entryPrice:p.entry,exitPrice:price,stop:p.stop,quantity:p.qty,gross,fees,slippage,netBeforeFunding:net,fundingState:'UNVERIFIED',reason});
 s.position=null;s.equity=s.balance;
}
function mark(s){
 s.peak=Math.max(s.peak,s.equity);s.maxDrawdown=Math.max(s.maxDrawdown,s.peak-s.equity);
 if(s.maxDrawdown>=CAP*MAX_DD||s.balance<=CAP*(1-MAX_DD))s.halt='TOTAL_DRAWDOWN';
}
function processPosition(s,by,slot){
 const p0=s.pending??s.position;if(!p0)return;
 const row=by.get(p0.symbol),bars=new Map((row?.closedBars??[]).map(b=>[b.t,b]));
 if(s.pending&&slot>=p0.first+M){
  const b=bars.get(p0.first);
  if(!valid(b,p0.first)){if(slot>=p0.first+3*M){s.pending=null;skip(s,'ENTRY_DATA_MISSING');}return;}
  if(slot>p0.first+3*M||p0.first>=s.endAt||p0.d*(b.o-p0.origin)<=0||Math.abs(b.o-p0.reference)>p0.atr*.5){s.pending=null;skip(s,'STALE_OR_CHASE');return;}
  const entry=b.o,stop=p0.origin-p0.d*.15*p0.atr;
  const perUnit=p0.d*(entry-stop)+(entry+stop)*(p0.fee+p0.slip);
  const remaining=Math.min(s.balance*RISK,CAP*MAX_DD-s.maxDrawdown,CAP*MAX_DAILY+day(s,slot).net);
  if(!(perUnit>0&&remaining>0&&stop>0)){s.pending=null;skip(s,'RISK');return;}
  const qty=Math.min(remaining/perUnit,s.balance/(entry*(1+p0.fee+p0.slip)));
  s.position={...p0,entry,stop,qty,next:p0.first,mark:entry};s.pending=null;
 }
 const p=s.position;if(!p)return;
 for(let t=p.next;t<Math.min(slot,p.first+HOLD*M,s.endAt);t+=M){
  const b=bars.get(t);if(!valid(b,t)){if(slot>=t+3*M){s.unresolved++;s.halt='MISSING_EXIT_PATH';s.state='INCOMPLETE';}return;}
  if(p.d*((p.d===1?b.l:b.h)-p.stop)<=0){close(s,p,t+M,p.d*(b.o-p.stop)<0?b.o:p.stop,'STOP');mark(s);return;}
  if(t+M>=p.first+HOLD*M||t+M>=s.endAt){close(s,p,t+M,b.c,'TIME');mark(s);return;}
  p.next=t+M;p.mark=b.c;s.equity=s.balance+p.qty*(p.d*(b.c-p.entry)-(p.entry+b.c)*(p.fee+p.slip));mark(s);
  if(s.halt){close(s,p,t+M,b.c,'RISK_LIMIT');mark(s);return;}
 }
}
function observe(s,row,slot){
 if(row.group!=='CRYPTO'||!Array.isArray(row.fifteen)||!row.fifteen.length)return;
 const symbol=row.symbol,bars=row.fifteen.filter(b=>b.t+15*M<=slot),last=bars.at(-1);
 if(!last||last.t+15*M!==Math.floor(slot/(15*M))*15*M){skip(s,'M15_STALE');return;}
 let det=new ATRZigZagClimax(),old=s.detectors[symbol];
 if(old)Object.assign(det,old);
 let impulse=null;
 for(const b of bars){if(det.last!==null&&b.t<=det.last)continue;const q=det.update(b);if(q&&q.confirmedAt===last.t+15*M)impulse=q;}
 s.detectors[symbol]=JSON.parse(JSON.stringify(det));
 if(!impulse||impulse.confirmedAt<s.startAt||impulse.confirmedAt<slot-2*M)return;
 const q=impulse;
 const selected=q.d===1?q.wick===true:q.same===true;
 s.lastCandidates[symbol]={at:q.confirmedAt,direction:q.d===1?'LONG':'SHORT',wick:q.wick,volume:q.volume,same:q.same,selected};
 if(!selected)return;
 s.setups[symbol]={symbol,d:q.d,route:q.d===1?'WICK_RECLAIM':'SAME_RECLAIM',confirmedAt:q.confirmedAt,origin:q.origin,zone:q.extreme-q.d*.618*q.span,atr:q.atr,tol:Math.max(.1*q.atr,.0002*last.c),next:q.confirmedAt+M,touchAt:null};
}
function findReclaim(s,row,slot){
 const q=s.setups[row.symbol];if(!q)return null;
 const bars=new Map((row.closedBars??[]).map(b=>[b.t,b]));
 if(slot>=q.confirmedAt+60*M){delete s.setups[row.symbol];skip(s,'TTL');return null;}
 for(let t=q.next;t<slot;t+=M){
  const b=bars.get(t);if(!valid(b,t)){if(slot>=t+3*M){delete s.setups[row.symbol];skip(s,'SETUP_GAP');}return null;}
  if(t===q.confirmedAt+M&&q.d*(b.o-q.zone)<=0||q.d*((q.d===1?b.l:b.h)-q.origin)<=0){delete s.setups[row.symbol];skip(s,'INVALIDATED');return null;}
  q.next=t+M;const at=t+M;
  if(q.touchAt===null&&b.l<=q.zone+q.tol&&b.h>=q.zone-q.tol){q.touchAt=at;continue;}
  if(q.touchAt!==null&&at>q.touchAt&&at%(5*M)===0){
   const f=bars.get(at-5*M);if(!Array.from({length:5},(_,i)=>at-(5-i)*M).every(u=>valid(bars.get(u),u)))continue;
   if(q.d*(b.c-q.zone)>q.tol&&q.d*(b.c-f.o)>0){
    delete s.setups[row.symbol];
    if(at!==slot){skip(s,'LATE_RECLAIM');return null;}
    return {...q,reclaimAt:at,reference:b.c,first:at+M};
   }
  }
 }
 return null;
}
export function stepMegaPaper(prior,rows,slot,now){
 if(!prior||prior.policy!==POLICY||slot<=prior.slot||prior.state!=='RUNNING')return prior;
 const s=structuredClone(prior),by=new Map(rows.map(r=>[r.symbol,r]));
 s.cycles++;s.missingCycles+=Math.max(0,(slot-s.slot)/M-1);s.slot=slot;
 processPosition(s,by,slot);
 if(s.state==='INCOMPLETE')return s;
 for(const [symbol,q] of Object.entries(s.setups))if(slot>=q.confirmedAt+60*M){delete s.setups[symbol];skip(s,'TTL');}
 if(slot>=s.endAt){s.pending=null;if(s.position){if(slot>=s.endAt+3*M){s.unresolved++;s.state='INCOMPLETE';}return s;}s.state='FINISHED';return s;}
 const opportunities=[];
 for(const row of rows){try{observe(s,row,slot);const q=findReclaim(s,row,slot);if(q)opportunities.push({q,row});}catch{skip(s,'DATA_INVALID');}}
 if(s.position||s.pending||s.halt||day(s,slot).net<=-CAP*MAX_DAILY){if(opportunities.length)skip(s,'PORTFOLIO_BUSY_OR_RISK');return s;}
 for(const {q,row} of opportunities.sort((a,b)=>a.q.symbol.localeCompare(b.q.symbol))){
  const spread=row.book?.spreadBps;
  if(!Number.isFinite(spread)||spread<0||spread>20||!(row.at<=now&&now-row.at<=M)||q.first<=now||q.first+HOLD*M>s.endAt){skip(s,'COST_OR_STALE');continue;}
  // Observed spread + published reference taker 8bps each side + 3bps slip each side.
  s.pending={...q,fee:.0008,slip:.0003+spread/20000};break;
 }
 return s;
}
export async function runMegaPaper(prior,rows,slot,now,{read,write}){
 if(prior?.policy===POLICY)return stepMegaPaper(prior,rows,slot,now);
 try{const existing=await read(seed,{access:'private'});if(existing?.stream)return {policy:POLICY,state:'CHECKPOINT_LOST',slot};
  const s=createMegaPaper(slot);await write(seed,JSON.stringify({policy:POLICY,startAt:slot,endAt:s.endAt,capital:CAP}),{access:'private',allowOverwrite:false,addRandomSuffix:false,contentType:'application/json'});
  return stepMegaPaper(s,rows,slot,now);
 }catch{return {policy:POLICY,state:'CHECKPOINT_LOST',slot};}
}
export function megaPaperView(s){
 if(!s)return null;
 const h=s.history??[],fundingKnown=h.every(x=>x.fundingState==='PUBLIC_HISTORY'),fundingEstimate=h.reduce((a,x)=>a+(Number.isFinite(x.estimatedFunding)?x.estimatedFunding:0),0),gp=h.reduce((a,x)=>a+Math.max(0,x.netBeforeFunding),0),gl=h.reduce((a,x)=>a+Math.max(0,-x.netBeforeFunding),0);
 return {policy:POLICY,state:s.state,startAt:s.startAt,endAt:s.endAt,slot:s.slot,currency:'USD nominal paper',initial:CAP,balanceBeforeFunding:s.balance==null?null:round(s.balance),equityBeforeFunding:s.equity==null?null:round(s.equity),maxDrawdownBeforeFunding:s.maxDrawdown==null?null:round(s.maxDrawdown),profitFactorBeforeFunding:gl>0?gp/gl:null,trades:h.length,wins:h.filter(x=>x.netBeforeFunding>0).length,losses:h.filter(x=>x.netBeforeFunding<0).length,history:h,pending:s.pending,position:s.position,cycles:s.cycles,missingCycles:s.missingCycles,halt:s.halt,unresolved:s.unresolved,reasons:s.reasons,lastCandidates:s.lastCandidates,notTrade:true,ordersSent:0,automaticPromotion:false,fundingVerified:false,publicFundingCoverage:fundingKnown?'ALL_QUERIED':'PARTIAL',estimatedFunding:round(fundingEstimate),balanceWithPublicFundingEstimate:fundingKnown&&Number.isFinite(s.balance)?round(s.balance+fundingEstimate):null,leverage:1,maxConcurrent:1,scope:'CRYPTO; frozen exploratory LONG wick/SHORT same candle + M5 reclaim; stop at origin; 120m time exit; no funding included until settlement verified. NOT established profitable.'};
}

 // Fetch public settlement records only for completed paper positions; no account
 // access. Keep funding distinct from the cash ledger until boundary ambiguity is resolved.
export async function reconcileMegaFunding(s,slot,fetchImpl=fetch){
 if(!s?.history||s.lastFundingCheck===slot)return s;
 const h=s.history.find(x=>x.fundingState==='UNVERIFIED'||x.fundingState==='RETRY'&&(x.fundingAttempts??0)<3);
 if(!h)return s;
 s.lastFundingCheck=slot;h.fundingAttempts=(h.fundingAttempts??0)+1;
 try{
  const url='https://api-contract.weex.com/capi/v3/market/fundingRate?'+new URLSearchParams({symbol:h.symbol,startTime:String(h.entryAt),endTime:String(h.exitAt),limit:'50'});
  const r=await fetchImpl(url,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(2500),headers:{Accept:'application/json'}});
  if(!r.ok)throw Error('HTTP');const raw=await r.json(),rows=Array.isArray(raw)?raw:raw?.data;
  if(!Array.isArray(rows)||rows.length>=50)throw Error('FORMAT');
  const records=rows.map(x=>({symbol:x.symbol,at:Number(x.fundingTime),rate:Number(x.fundingRate),mark:Number(x.markPrice)}));
  if(records.some(x=>x.symbol!==h.symbol||!Number.isSafeInteger(x.at)||x.at<h.entryAt||x.at>h.exitAt||!Number.isFinite(x.rate)||!pos(x.mark))||new Set(records.map(x=>x.at)).size!==records.length)throw Error('DATA');
  h.fundingRecords=records;h.fundingState=records.some(x=>x.at===h.entryAt||x.at>=h.exitAt-M)?'BOUNDARY_AMBIGUOUS':'PUBLIC_HISTORY';
  h.estimatedFunding=h.fundingState==='PUBLIC_HISTORY'?records.reduce((a,x)=>a-(h.direction==='LONG'?1:-1)*h.quantity*x.mark*x.rate,0):null;
 }catch{h.fundingState=h.fundingAttempts>=3?'UNAVAILABLE':'RETRY';}
 return s;
}
