// #299 matched, frozen BingX research; never publishes or changes current settings.
const M=60000,F=5*M,END=1796772000000,START=END-12*60*M,COST=20,HOLD=15*M;
const D=1440*M,W=7*D;
const names=['fibA','fibB','zigA','zigB','chochA','chochB','base','baseDay','day','baseWeek','week','timer0','timer5','timer10','timer15'];
const dir=x=>x==='LONG'?1:x==='SHORT'?-1:0;
const fresh=(z,t,d)=>z?.state==='TOUCHED'&&z.d===d&&z.touchAt<t&&t-z.touchAt<=15*M;
const stats=events=>{const a=events.filter(x=>x.netBps!==null).sort((a,b)=>a.exit-b.exit);let sum=0,peak=0,dd=0;for(const e of a){sum+=e.netBps;peak=Math.max(peak,sum);dd=Math.max(dd,peak-sum);}return {completed:a.length,positive:a.filter(e=>e.netBps>0).length,false:a.filter(e=>e.netBps<=0).length,late:a.filter(e=>e.late).length,sumNetBps:sum,meanNetBps:a.length?sum/a.length:null,drawdownBps:a.length?dd:null,maxAdverseBps:a.length?Math.max(...a.map(e=>e.adverseBps)):null,pending:events.length-a.length};};
export async function runQualitySeven({symbol,s,get,normalizeCandles,toModel,tailAt,priceContext,priceChoch,stepFibZones,radar,confirmAnalysis}){
 const data={},errors={};for(const [n,limit] of [['1m',1000],['5m',1000],['15m',500],['1h',160],['4h',100],['1d',30],['1w',12]])try{data[n]=normalizeCandles(await get('v3/quote/klines',{symbol:s,interval:n,limit,endTime:END}),n,END).bars;}catch(e){errors[n]=String(e.message).slice(0,100);}
 if(['1m','5m','15m','1h','4h'].some(n=>!data[n]?.length))return {symbol,start:START,end:END,state:'MISSING_REQUIRED_FRAMES',errors};
 const one=data['1m'],five=data['5m'],fifteen=data['15m'],mm=new Map(one.map(b=>[b.t,b])),history=new Map(),events=Object.fromEntries(names.map(k=>[k,[]])),unavailable=Object.fromEntries(names.map(k=>[k,0])),cancelled={timer0:0,timer5:0,timer10:0,timer15:0},raw=Object.fromEntries(names.map(k=>[k,0])),gateReasons={},moves=[],structSeeds={fibA:[],fibB:[],zigA:[],zigB:[],chochA:[],chochB:[]};
 const path=(a,b)=>{if(a%M||b%M||b<a)return null;const p=Array.from({length:(b-a)/M},(_,i)=>mm.get(a+i*M));return p.every(Boolean)?p:null;};
 function higher(n,ms,t){const p=(data[n]??[]).filter(b=>b.t+ms<=t).slice(-4);if(p.length!==4||p.some((b,i)=>i&&b.t-p[i-1].t!==ms)||t-p.at(-1).t-ms>=ms)return null;return Math.sign(p.at(-1).c-p[0].o);}
 function outcome(t,d,entry,seed){const p=path(entry,entry+HOLD);if(!p?.length||entry+HOLD>END)return null;const e=p[0].o,prior=mm.get(t-15*M),gross=10000*d*(p.at(-1).c/e-1);return {t,d,entry,exit:entry+HOLD,netBps:gross-COST,adverseBps:Math.max(0,...p.map(b=>-10000*d*((d===1?b.l:b.h)/e-1)))+COST,late:!!prior&&10000*d*(e/prior.o-1)>=50,seed};}
 function add(k,t,d,seed,entry=t+M){raw[k]++;const x=outcome(t,d,entry,seed);if(x)events[k].push(x);else unavailable[k]++;}
 let old=[null,null],last=null,contexts=[{},{}],coverage=0,structCoverage=0,dayCoverage=0,weekCoverage=0;
 for(const b of one){const t=b.t+M;if(t>END)break;if(last!==null&&t!==last+M)old=[null,null];last=t;
 for(let j=0;j<2;j++){for(const n of [60,240])if(!contexts[j][n]||t%(n*M)===0)contexts[j][n]=priceContext(data[n===60?'1h':'4h'],n,t,j===0?2:1);old[j]=stepFibZones(old[j],contexts[j],{live:{time:t},closedBars:[b]});}
 if(t<START-30*M||t%F)continue;
 const f=toModel(tailAt(five,5,t).slice(-124),5),h=toModel(tailAt(fifteen,15,t).slice(-124),15);
 if(f.length!==124||h.length!==124||Math.abs(f.at(-1).close-b.c)>Math.max(1e-10,b.c*1e-7)){continue;}
 const price=b.c,a=radar.getAnalysis(f,h,price,t+1000),q=confirmAnalysis(symbol,a,{bid:price*.9998,ask:price*1.0002},t+1000),d=q.gate==='PHONE_LONG_SHORT'?dir(q.direction):0;
 const stage=q.gate==='NOT_DIRECTIONAL'?a.filterDiagnostic?.stage??q.gate:q.gate;
 function structural(j,right,requireTouch){
  const zones=[60,240].map(n=>old[j]?.[n]).filter(z=>z?.slot===t&&[1,-1].includes(z.d)&&['WAIT_PULLBACK','TOUCHED','EXPIRED'].includes(z.state));
  const dirs=[...new Set(zones.map(z=>z.d))];if(dirs.length!==1)return {d:0,reason:dirs.length?'DIRECTION_CONFLICT':'NO_CONTEXT'};
  const d=dirs[0],x=priceChoch(five,5,t,d,right),touch=zones.some(z=>fresh(z,t,d));if(!x.hit)return {d:0,reason:x.reason,touch};
  if(requireTouch&&!touch)return {d:0,reason:'NO_FRESH_FIB_TOUCH',touch};
  return {d,reason:'BREAK_OBSERVED',touch,pivotTime:x.hit.pivotTime,level:x.hit.level,knownAt:x.hit.pivotKnownAt};
 }
 const st={fibA:structural(0,1,true),fibB:structural(0,1,false),zigA:structural(0,1,true),zigB:structural(1,1,true),chochA:structural(0,2,true),chochB:structural(0,1,true)};
 const day=higher('1d',D,t),week=higher('1w',W,t);
 history.set(t,{t,stage,d,day,week,structure:st,price,stop:a.stop,take:a.take});
 if(t<START||t>END-31*M)continue;
 coverage++;gateReasons[stage]=(gateReasons[stage]??0)+1;
 if(day!==null)dayCoverage++;if(week!==null)weekCoverage++;
 if(!['NO_CONTEXT','DIRECTION_CONFLICT','PIVOTS_MISSING','HISTORY_MISSING'].includes(st.fibB.reason))structCoverage++;
 for(const [k,v] of Object.entries(st))if(v.d){const seed={pivotTime:v.pivotTime,level:v.level,touch:v.touch,phoneGate:stage};structSeeds[k].push({t,d:v.d,...seed});add(k,t,v.d,seed);}
 if(d){add('base',t,d,{stage});if(day===null)unavailable.day++;else{add('baseDay',t,d,{stage});if(day===d)add('day',t,d,{stage});}if(week===null)unavailable.week++;else{add('baseWeek',t,d,{stage});if(week===d)add('week',t,d,{stage});}}
 }
 // Equal anchor cohort: all arms must have full 31-minute evaluation path.
 // Delayed arms are NEW checks, not an extension of the original 3m signal TTL.
 for(const [t,h] of history){if(t<START||t>END-31*M||!h.d)continue;
 if(!path(t,t+31*M)){for(const delay of [0,5,10,15])unavailable['timer'+delay]++;continue;}
 for(const delay of [0,5,10,15]){const k='timer'+delay,at=t+delay*M,check=history.get(at),pre=path(t,at+M);
 if(!check||!pre){unavailable[k]++;continue;}
 const invalid=pre.some(b=>h.d*((h.d===1?b.l:b.h)-h.stop)<=0||h.d*((h.d===1?b.h:b.l)-h.take)>=0);
 if(invalid||check.d!==h.d){cancelled[k]++;continue;}
 add(k,at,h.d,{anchor:t,delay},at+M);}
 }
 // For missed-move diagnostics, only the evaluation looks forward. Use nonoverlapping 15m anchors.
 for(let t=START;t<=END-31*M;t+=15*M){const h=history.get(t),p=path(t+M,t+M+HOLD);if(!h||!p?.length)continue;const gross=10000*(p.at(-1).c/p[0].o-1);if(Math.abs(gross)<70)continue;const d=Math.sign(gross),pass={base:h.d===d,baseDay:h.d===d&&h.day!==null,day:h.d===d&&h.day===d,baseWeek:h.d===d&&h.week!==null,week:h.d===d&&h.week===d};for(const [k,v] of Object.entries(h.structure))pass[k]=v.d===d;for(const delay of [0,5,10,15])pass['timer'+delay]=events['timer'+delay].some(x=>x.seed.anchor===t&&x.d===d);
 moves.push({t,d,grossBps:Math.abs(gross),pass,before:[5,10,15,30].map(m=>{const x=history.get(t-m*M);return {minutes:m,stage:x?.stage??'UNKNOWN',direction:x?.d??null,day:x?.day??null,week:x?.week??null,struct:x?Object.fromEntries(Object.entries(x.structure).map(([k,v])=>[k,v.reason])):null};})});}
 function matches(A,B){const used=new Set();let same=0,earlier=0,later=0,different=0;const examples=[];for(const b of structSeeds[B]){const a=structSeeds[A].find((a,i)=>!used.has(i)&&a.d===b.d&&a.pivotTime===b.pivotTime&&a.level===b.level&&Math.abs(a.t-b.t)<=30*M);if(!a){different++;continue;}used.add(structSeeds[A].indexOf(a));if(a.t===b.t)same++;else if(b.t<a.t)earlier++;else later++;if(a.t!==b.t)examples.push({a:a.t,b:b.t,d:b.d,pivotTime:b.pivotTime});}return {same,earlier,later,different,baselineOnly:structSeeds[A].length-used.size,examples};}
 return {symbol,start:START,end:END,actualStart:one[0]?.t,actualEnd:one.at(-1)?.t+M,coverage,structCoverage,dayCoverage,weekCoverage,errors,gateReasons,stats:Object.fromEntries(names.map(k=>[k,{...stats(events[k]),raw:raw[k],unavailable:unavailable[k],missed:moves.filter(m=>!m.pass[k]).length}])),events,cancelled,moves,matching:{zig:matches('zigA','zigB'),choch:matches('chochA','chochB')},fibBlocked:events.fibB.filter(b=>!events.fibA.some(a=>a.t===b.t&&a.d===b.d)),method:{structure:'independent #301 price-only structural research; not live phone gate; Fibonacci/Zig use existing CHoCH right=1; Zig context right=2 vs 1; CHoCH right=2 vs 1',dayWeek:'separate closed 4-bar direction, missing=unknown',quote:'close + modeled 4 bps spread; actual historic book absent',entry:'next minute open; 15m fixed exit; 20bps costs; equal notional synthetic drawdown; overlapping events possible',false:'nonpositive net after fixed hold, not proven false breakout',late:'preceding 15m move >=50bps',flow:'BLOCKED_FULL_EXECUTED_TRADE_HISTORY',book:'BLOCKED_HISTORICAL_DEPTH',noOrders:true}};
}
