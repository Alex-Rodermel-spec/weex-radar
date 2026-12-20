// #404: day volume context as a shadow extension of canonical timing.
// No new feeds, scheduler, wallet, orders or active strategy gate.
import {MEMORY_SYMBOLS,memoryGroup} from '../memory-universe.mjs';
import {aggregateClosed} from './memory-mtf.mjs';
import {profileSession} from './market-profiles-367.mjs';
import {classifyV110MarketRegime} from './v110-regime-shadow.mjs';
import {economics403} from './canonical-audit-403.mjs';
import {evaluateExitPath} from './scenario-timing-exit.mjs';
const M=60000,F=5*M,Q=15*M,DAY=1440*M,W=30*M,SPAN=7*DAY;
export const REGIME404='volume-regime-404-v1';
export const ARMS404=['RR1_CONTROL','OUTSIDE_VALUE_MID','REGIME_ALIGNED','CONFIRMED_SETUP','PROFILE_TP','PROFILE_TP_PROTECT','SETUP_PROFILE_TP'];
const finite=Number.isFinite,positive=x=>finite(x)&&x>0,dayAt=t=>Math.floor(t/DAY)*DAY;
const phase=(s,t)=>t<s.since+SPAN?'TRAIN':t<s.since+2*SPAN?'HOLDOUT':'FORWARD';
const valid=(b,t)=>b?.t===t&&[b.o,b.h,b.l,b.c].every(positive)&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c,b.h)&&finite(b.v)&&b.v>=0;
const uniqueMap=rows=>{const m=new Map();for(const b of rows??[])m.set(b.t,m.has(b.t)?null:b);return m;};
const markets=new Map();
// Reuse existing market model sessions. Cache expected 15m opens per
// group/day; weekend or closed model sessions are not missing intervals.
export function expectedDay404(symbol,day){
 const group=memoryGroup(symbol);if(!group||!Number.isSafeInteger(day)||day%DAY)return [];
 const kind=group==='METALS'?(symbol==='XAUTUSDT'?'XAUT':'METALS'):group,key=kind+'/'+day;
 if(!markets.has(key)){
  const a=[];for(let t=day;t<day+DAY;t+=Q)if(profileSession(symbol,group,t)&&profileSession(symbol,group,t+Q-1))a.push(t);
  markets.set(key,a);while(markets.size>60)markets.delete(markets.keys().next().value);
 }
 return markets.get(key);
}
export function previousDays404(symbol,slot){
 const days=[];for(let d=dayAt(slot)-DAY;d>=dayAt(slot)-8*DAY&&days.length<2;d-=DAY)if(expectedDay404(symbol,d).length)days.push(d);
 return days;
}
// Native 15m OHLCV approximation: every complete candle's volume is placed at
// typical price, not true trade-at-price VPOC or footprint. No fabricated gaps.
export function profileDay404(symbol,day,rows,asOf){
 if(day+DAY>asOf)return null;
 const expected=expectedDay404(symbol,day),map=uniqueMap(rows);
 if(!expected.length)return null;
 const a=expected.map(t=>map.get(t));if(!a.every((b,i)=>valid(b,expected[i])))return null;
 const hi=Math.max(...a.map(b=>b.h)),lo=Math.min(...a.map(b=>b.l)),range=hi-lo;
 if(!positive(range))return null;
 const bins=Array(48).fill(0),step=range/bins.length;
 for(const b of a){const i=Math.max(0,Math.min(47,Math.floor(((b.h+b.l+b.c)/3-lo)/step)));bins[i]+=b.v;}
 const volume=bins.reduce((x,y)=>x+y,0);if(!positive(volume))return null;
 const max=Math.max(...bins);if(bins.filter(x=>x===max).length!==1)return null; // ambiguous POC stays unavailable
 const poc=bins.indexOf(max);let low=poc,high=poc,total=bins[poc];
 while(total<.7*volume&&(low>0||high<47)){
  if((high<47?bins[high+1]:-1)>=(low>0?bins[low-1]:-1))total+=bins[++high];else total+=bins[--low];
 }
 return {day,availableAt:day+DAY,pdh:hi,pdl:lo,open:a[0].o,close:a.at(-1).c,range,vpoc:lo+(poc+.5)*step,val:lo+low*step,vah:lo+(high+1)*step,bars:a.length,kind:'NATIVE_15M_TYPICAL_PRICE_PROXY'};
}
export function dayRegime404(p,older){
 if(!p||!older)return 'UNKNOWN';
 const body=(p.close-p.open)/p.range,shift=(p.vpoc-older.vpoc)/((p.range+older.range)/2);
 const overlap=Math.max(0,Math.min(p.vah,older.vah)-Math.max(p.val,older.val))/Math.max(1e-12,p.vah-p.val);
 if(Math.abs(body)>=.6&&Math.abs(shift)>=.5&&Math.sign(body)===Math.sign(shift)&&overlap<.6)return body>0?'TREND_UP':'TREND_DOWN';
 if(Math.abs(body)<=.4||overlap>=.6)return 'BALANCE';
 return 'MIXED';
}
export const outsideValueMid404=(p,price)=>!p||!positive(price)?null:!(price>=p.val+.25*(p.vah-p.val)&&price<=p.vah-.25*(p.vah-p.val));
const compact=b=>[b.t,b.o,b.h,b.l,b.c,b.v,b.b];
const expand=a=>({t:a[0],o:a[1],h:a[2],l:a[3],c:a[4],v:a[5],b:a[6]});
const native=(b,d)=>({time:b.t,closeTime:b.t+d,open:b.o,high:b.h,low:b.l,close:b.c});
const marketDirection=r=>r==='TREND_UP'?1:r==='TREND_DOWN'?-1:0;
const skip={skipped:true};
const hasData=x=>x!==null&&x!==undefined;
function window5(x,row,slot){
 const end=Math.floor(slot/F)*F;
 if(x.fiveAt===end)return (x.five??[]).map(expand);
 const old=(x.five??[]).map(expand),current=aggregateClosed(row?.closedBars,1,5,slot,42)??aggregateClosed(row?.closedBars,1,5,slot,1)??[];
 const by=new Map(old.map(b=>[b.t,b]));for(const b of current)by.set(b.t,b);
 const a=[...by.values()].filter(b=>b.t+F<=end).sort((a,b)=>a.t-b.t).slice(-60);
 x.fiveAt=end;x.five=a.map(compact);return a;
}
export function stateSetup(p,regime,intraday,bars,slot){
 if(!p||regime==='UNKNOWN'||intraday==='UNKNOWN'||bars.length<22||!bars.slice(-22).every((b,i)=>valid(b,Math.floor(slot/F)*F-(22-i)*F)&&finite(b.b)&&b.b>=0&&b.b<=b.v))return {state:'UNKNOWN',d:0};
 if(regime==='MIXED'||['MIXED','VOLATILE'].includes(intraday))return {state:'NONE',d:0};
 const a=bars.slice(-22),b=a.at(-1),past=a.slice(-21,-1),avg=past.reduce((s,x)=>s+x.v,0)/20;
 const sd=Math.sqrt(past.reduce((s,x)=>s+(x.v-avg)**2,0)/20),z=sd>0?(b.v-avg)/sd:null;
 const atr=past.slice(-14).reduce((s,x)=>s+x.h-x.l,0)/14;
 if(!finite(z)||!positive(atr)||!positive(b.v))return {state:'UNKNOWN',d:0};
 const d=marketDirection(regime),intra=marketDirection(intraday),dr=b.b/b.v;
 const flow=side=>side===1?dr>=.55:dr<=.45;
 if(d){
  // Closed pullback THEN a later closed continuation trigger; not same-bar hindsight.
  const level=d===1?p.vah:p.val,previous=a.slice(-4,-1);
  const touched=previous.some(x=>x.l<=level+.4*atr&&x.h>=level-.4*atr&&d*(x.c-level)>=-.4*atr);
  const extreme=d===1?Math.max(...previous.map(x=>x.h)):Math.min(...previous.map(x=>x.l));
  return d===intra&&touched&&d*(b.c-level)>0&&d*(b.c-extreme)>0&&z>=1.5&&flow(d)?{state:'BREAK_IN',d,at:b.t+F}:{state:'NONE',d:0};
 }
 if(regime!=='BALANCE')return {state:'NONE',d:0};
 // Three consecutive closed acceptance bars, a separate retest and a later
 // trigger. All from the current UTC model day; no state inferred from future.
 for(const side of [1,-1]){
  const level=side===1?p.pdh:p.pdl,tol=.25*atr;
  if(intra===-side||z<1.2||!flow(side))continue;
  const recent=a.slice(-13,-1).filter(x=>dayAt(x.t)===dayAt(slot));
  for(let i=0;i+3<recent.length;i++){
   const ac=recent.slice(i,i+3);if(!ac.every(x=>side*(x.c-level)>0))continue;
   const ex=side===1?Math.max(...ac.map(x=>x.h)):Math.min(...ac.map(x=>x.l));
   const after=recent.slice(i+3);
   if(after.some(x=>side*(x.c-level)<-tol))continue;
   if(after.some(x=>x.l<=level+tol&&x.h>=level-tol)&&side*(b.c-ex)>0)return {state:'BALANCE_ACCEPTANCE_BREAKOUT',d:side,at:b.t+F};
  }
 }
 return {state:'NONE',d:0};
}
export function begin404(prior,slot){
 return prior?.policy===REGIME404?prior:{policy:REGIME404,since:slot,slot:slot-M,markets:{},pending:{},cells:{},strata:{},setupReceipts:{},errors:0,boundary:0};
}
export function observe404(s,rows,slot){
 for(const symbol of MEMORY_SYMBOLS){
  const row=rows.get(symbol),x=s.markets[symbol]??={profiles:{},five:[]};
  if(!row){x.observedSlot=null;continue;}
  if(x.profileAt!==Math.floor(slot/Q)*Q){
   x.profileAt=Math.floor(slot/Q)*Q;const dates=previousDays404(symbol,slot);
   for(const day of dates)if(!x.profiles[day]){
    const p=profileDay404(symbol,day,row.fifteen,slot);if(p)x.profiles[day]=p;
   }
   for(const k of Object.keys(x.profiles))if(!dates.includes(Number(k)))delete x.profiles[k];
   x.dates=dates;
  }
  const f=window5(x,row,slot),t=row.fifteen??[],end=Math.floor(slot/F)*F;
  const p=x.profiles[x.dates?.[0]],older=x.profiles[x.dates?.[1]];
  const dr=dayRegime404(p,older);
  // Actual contiguous five/fifteen minute samples only, no synthetic 5m bars.
  const intra=f.at(-1)?.t+F===end&&t.at(-1)?.t+Q===Math.floor(slot/Q)*Q?classifyV110MarketRegime(f.map(b=>native(b,F)),t.map(b=>native(b,Q)),slot).regime:'UNKNOWN';
  const setup=stateSetup(p,dr,intra,f,slot);
  x.observedSlot=slot;x.dayRegime=dr;x.intraday=intra;x.setup=setup;
  if(setup.d&&x.lastReceipt!==setup.at){x.lastReceipt=setup.at;const k=phase(s,slot)+'/'+symbol+'/'+(setup.d===1?'LONG':'SHORT')+'/'+setup.state;s.setupReceipts[k]=(s.setupReceipts[k]??0)+1;}
 }
 s.slot=slot;
}
export function freeze404(s,q,slot){
 const ph=phase(s,q.first);if(ph!==phase(s,q.first+W)){s.boundary++;return;}
 const x=s.markets[q.symbol],fresh=x?.observedSlot===slot;
 const p=fresh?x.profiles[x.dates?.[0]]:null,older=fresh?x.profiles[x.dates?.[1]]:null;
 // Freeze only then-known context. Never use newer profiles on settlement.
 s.pending[q.id]={phase:ph,profile:p??null,older:older??null,dayRegime:fresh?x.dayRegime:'UNKNOWN',intraday:fresh?x.intraday:'UNKNOWN',setup:fresh?x.setup:{state:'UNKNOWN',d:0}};
}
const blank=()=>[0,0,0,0,0,0,0];
export const COLUMNS404=['expected','measured','skipped','missing','netBps','stressBps','wins'];
function mark(o,k,v){const z=o[k]??=blank();z[0]++;if(!v)z[3]++;else if(v.skipped)z[2]++;else{z[1]++;z[4]+=v.netBps;z[5]+=v.stressBps;z[6]+=Number(v.netBps>0);}}
const gate=(v,ok)=>!v||v.skipped?v:!hasData(ok)?null:ok?v:skip;
function structural(q,m,control,bars,protect){
 if(!control||control.skipped)return control;
 if(!m.profile)return null;
 const levels=[m.profile,m.older].filter(Boolean).flatMap(p=>[p.pdh,p.pdl,p.vah,p.val,p.vpoc]).filter(x=>positive(x)&&q.d*(x-control.entry)>0).sort((a,b)=>q.d*(a-b));
 const target=levels[0];
 if(!positive(target))return skip;
 const risk=10000*q.d*(1-q.stop/control.entry)+q.cost,reward=10000*q.d*(target/control.entry-1)-q.cost;
 if(!(risk>0&&risk<=250&&reward>=risk))return skip;
 // Old stop, same opening candle, same H30. Existing conservative exit
 // engine handles gaps, SL-first ambiguity and next-bar protection.
 const v=evaluateExitPath({...q,target},bars,0,protect?'PROTECT_1R':'BRACKET',{horizon:30,costBps:q.cost});
 return v?.status==='MEASURED'?{...v,stressBps:v.netBps-10}:v?.status==='SKIPPED'?skip:null;
}
export function compare404(q,m,raw,bars){
 const base=economics403(q,raw?.DELAY_0),mid=outsideValueMid404(m.profile,base?.entry);
 const d=q.d,day=m.dayRegime,intra=m.intraday;
 const aligned=day==='UNKNOWN'||intra==='UNKNOWN'?null:day==='BALANCE'?intra!==(d===1?'TREND_DOWN':'TREND_UP')&&!['MIXED','VOLATILE'].includes(intra):marketDirection(day)===d&&marketDirection(intra)===d;
 const setup=m.setup?.state==='UNKNOWN'||!m.setup?null:m.setup.d===d;
 const tp=structural(q,m,base,bars,false);
 return {RR1_CONTROL:base,OUTSIDE_VALUE_MID:gate(base,mid),REGIME_ALIGNED:gate(base,aligned),CONFIRMED_SETUP:gate(base,setup),PROFILE_TP:tp,PROFILE_TP_PROTECT:structural(q,m,base,bars,true),SETUP_PROFILE_TP:gate(tp,setup)};
}
export function settle404(s,q,raw,bars){
 const m=s.pending[q.id];if(!m)return;delete s.pending[q.id];
 const vals=compare404(q,m,raw,bars),side=q.d===1?'LONG':'SHORT',key=m.phase+'/'+q.symbol+'/'+side,g=s.cells[key]??={};
 const strat=s.strata[m.phase+'/'+memoryGroup(q.symbol)+'/'+side+'/'+m.dayRegime]??={};
 for(const k of ARMS404){mark(g,k,vals[k]);mark(strat,k,vals[k]);}
}
export function view404(s){
 if(s?.policy!==REGIME404)return null;
 const markets=Object.fromEntries(MEMORY_SYMBOLS.map(symbol=>{const x=s.markets[symbol],fresh=x?.observedSlot===s.slot;return [symbol,{dayProfile:fresh?x.profiles[x.dates?.[0]]??null:null,previousProfile:fresh?x.profiles[x.dates?.[1]]??null:null,dayRegime:fresh?x.dayRegime:'UNKNOWN',intraday:fresh?x.intraday:'UNKNOWN',setup:fresh?x.setup:null,fiveBars:x?.five?.length??0}];}));
 return {policy:REGIME404,slot:s.slot,since:s.since,phase:phase(s,s.slot),configured:MEMORY_SYMBOLS.length,marketProfilesAvailable:Object.values(markets).filter(x=>x.dayProfile).length,twoDayProfilesAvailable:Object.values(markets).filter(x=>x.previousProfile&&x.dayProfile).length,intradayAvailable:Object.values(markets).filter(x=>x.intraday!=='UNKNOWN').length,markets,arms:ARMS404,columns:COLUMNS404,cells:s.cells,strata:s.strata,setupReceipts:s.setupReceipts,pending:Object.keys(s.pending).length,errors:s.errors,boundary:s.boundary,ordersSent:0,automaticPromotion:false,fundingVerified:false,
 notes:'Model-session previous complete UTC-day typical-price OHLCV profile proxy, not trade-at-price. Two complete profiles determine prior-day regime; existing V110 M5/M15 regime requires contiguous real bars. No synthetic missing volume. Closed pullback/acceptance/retest evidence only. Existing canonical RR1 path, H30 with original stop, structural target or next-bar 1R protection; not independent fills or missed-move capture. Funding/account fees unverified; 26bps plus observed spread and +10bps stress.'};
}
export function train404(s,slot){
 if(s?.policy!==REGIME404||s.slot!==slot||phase(s,slot)!=='TRAIN')return null;
 const totals={};
 for(const [key,arms] of Object.entries(s.cells))if(key.startsWith('TRAIN/')){
  const side=key.split('/')[2];for(const k of ARMS404){const a=arms[k];if(!a)continue;const z=totals[side+'/'+k]??=blank();a.forEach((v,i)=>z[i]+=v);}
 }
 const rows=Object.entries(totals).filter(([,v])=>v[0]>=10).map(([k,v])=>[k,...v.map(x=>Math.round(x*100)/100)]);
 return rows.length?{scope:'VOLUME_404_TRAIN_PROXY_H30',columns:['key',...COLUMNS404],rows}:null;
}
