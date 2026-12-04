// №110 minute-level strong impulse research. No network, storage or live gates.
// Every sample uses only completed contiguous 1m candles already fetched by EARLY.
// Future returns are measured separately, never inputs to the frozen rule.
const MIN=60000,H=[5,10,15],THRESHOLD=50;
export const IMPULSE_POLICY=Object.freeze({version:'v110-minute-impulse-v1',
 targetBps:[50,100],horizons:H,shadowOnly:true,extraMarketRequests:0,ordersSent:0,
 rule:'Compression then directional pressure / initial breakout; relative volume >=1.2; body 3..25bps; prior directional 5m <=35bps; no mature extension',
 note:'Closed-price references only. No calibrated probability, exact onset, execution or profitability. Replay observations overlap.'});
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const round=x=>Math.round(x*100)/100;
function valid(b){return b&&Number.isSafeInteger(b.closeTime)&&b.closeTime%MIN===0&&
 [b.open,b.high,b.low,b.close,b.volume].every(finite)&&Math.min(b.open,b.low,b.close)>0&&
 b.high>=Math.max(b.open,b.close,b.low)&&b.low<=Math.min(b.open,b.close)&&b.volume>=0;}
function contiguous(b){return b.length>0&&b.every((x,i)=>valid(x)&&(!i||x.closeTime===b[i-1].closeTime+MIN));}
const width=(a,p)=>(Math.max(...a.map(x=>x.high))-Math.min(...a.map(x=>x.low)))/p*10000;
function classify(b){
 if(b.length<41||!contiguous(b.slice(-41)))return {side:'NONE',reason:'MISSING_CONTIGUOUS_HISTORY'};
 const x=b.at(-1),p=x.close,pre=b.slice(-13,-1),old=b.slice(-33,-13);
 const avgVol=b.slice(-21,-1).reduce((s,c)=>s+c.volume,0)/20;
 const vol=avgVol>0?x.volume/avgVol:null;
 const priorWidth=width(pre,p),olderWidth=width(old,p);
 const body=10000*(p/x.open-1),side=body>0?'LONG':body<0?'SHORT':'NONE',sign=side==='LONG'?1:-1;
 const barrier=side==='LONG'?Math.max(...pre.map(c=>c.high)):Math.min(...pre.map(c=>c.low));
 const distance=sign*(barrier-p)/p*10000;
 const pre5=sign*(p/b.at(-6).close-1)*10000;
 const avgRange=pre.reduce((s,c)=>s+(c.high-c.low)/p*10000,0)/12;
 const features={bodyBps:round(body),relativeVolume:vol===null?null:round(vol),
  priorWidthBps:round(priorWidth),olderWidthBps:round(olderWidth),
  distanceBps:round(distance),prior5SignedBps:round(pre5)};
 const reject=reason=>({side:'NONE',reason,...features});
 if(side==='NONE'||Math.abs(body)<3||Math.abs(body)>25)return reject('BODY_OUTSIDE_RANGE');
 if(olderWidth<=0||priorWidth>0.8*olderWidth)return reject('NO_COMPRESSION');
 if(vol===null||vol<1.2)return reject('WEAK_VOLUME');
 if(pre5>35)return reject('ALREADY_EXTENDED');
 if(avgRange<=0||distance>Math.max(3,0.5*avgRange)||distance< -Math.max(3,avgRange))
  return reject('NOT_NEAR_BOUNDARY');
 return {side,reason:distance>0?'PRE_BREAK_PRESSURE':'INITIAL_BREAK',...features};
}
// Independent challenger. Thresholds fixed before any new outcomes; not fit
// to the overnight examples. No mandatory compression or single-bar spike.
export const IMPULSE_V2_POLICY=Object.freeze({
 version:'v110-minute-pressure-v2',shadowOnly:true,extraMarketRequests:0,ordersSent:0,
 rule:'Three closed 1m candles: at least two aligned bodies, signed 3m displacement 5..30bps and >=0.6 of prior mean 1m range, 3m mean volume >= prior 20m mean, signed 5m displacement <=35bps, last body not opposing',
 targetBps:[50,100],horizons:H
});
export function classifyPressureV2(b){
 if(!Array.isArray(b)||b.length<41||!contiguous(b.slice(-41)))return {side:'NONE',reason:'MISSING_CONTIGUOUS_HISTORY'};
 const recent=b.slice(-3),base=b.slice(-23,-3),p=b.at(-1).close;
 const move=10000*(p/b.at(-4).close-1);
 const side=move>0?'LONG':move<0?'SHORT':'NONE',sign=side==='LONG'?1:-1;
 const aligned=recent.filter(c=>sign*(c.close-c.open)>0).length;
 const volBase=base.reduce((s,c)=>s+c.volume,0)/20;
 const vol=volBase>0?recent.reduce((s,c)=>s+c.volume,0)/3/volBase:null;
 const meanRange=base.reduce((s,c)=>s+(c.high-c.low)/p*10000,0)/20;
 const pre5=sign*(p/b.at(-6).close-1)*10000;
 const features={move3Bps:round(move),alignedBodies:aligned,relativeVolume3:vol===null?null:round(vol),
  baselineRangeBps:round(meanRange),prior5SignedBps:round(pre5)};
 const reject=reason=>({side:'NONE',reason,...features});
 if(side==='NONE'||aligned<2||sign*(recent[2].close-recent[2].open)<=0)return reject('NO_SUSTAINED_PRESSURE');
 if(Math.abs(move)<5||Math.abs(move)>30||meanRange<=0||Math.abs(move)<0.6*meanRange)return reject('DISPLACEMENT_OUTSIDE_RANGE');
 if(vol===null||vol<1)return reject('WEAK_AGGREGATE_VOLUME');
 if(pre5>35)return reject('ALREADY_EXTENDED');
 return {side,reason:'SUSTAINED_EARLY_PRESSURE',...features};
}
// V3 is a pre-registered timing challenger, not a trained or approved entry.
// Wait for a modest pullback after a V2 seed, then the FIRST recovery close.
// No forecast is allowed to chase beyond the seed price, and no future bars
// are used in selection. All candidates still stay in the research log.
export const IMPULSE_V3_POLICY=Object.freeze({
 version:'v110-minute-pullback-recovery-v3',shadowOnly:true,ordersSent:0,
 seedAgeMinutes:[2,5],pullbackBps:[5,20],recoveryMinBps:3,maxPastSeedBps:3,
 prior15SignedMaxBps:60,minimumRecoveryVolumeRatio:0.8,
 targetBps:50,stopBps:25,roundTripCostProxyBps:22,
 note:'Fixed experimental thresholds, not optimized from replay. Closed-price barrier observations only.'
});
export function classifyPullbackV3(b){
 if(!Array.isArray(b)||b.length<46||!contiguous(b.slice(-46)))return {side:'NONE',reason:'MISSING_CONTIGUOUS_HISTORY'};
 const x=b.at(-1),p=x.close;
 for(let age=2;age<=5;age++){
  const i=b.length-1-age,seed=classifyPressureV2(b.slice(0,i+1));
  if(!['LONG','SHORT'].includes(seed.side))continue;
  const s=seed.side==='LONG'?1:-1,ref=b[i].close;
  const path=b.slice(i+1).map(z=>10000*s*(z.close/ref-1));
  const previous=path.slice(0,-1),dip=Math.min(...previous),cur=path.at(-1);
  if(dip> -5||dip< -20||cur>3||cur<dip+3||cur-previous.at(-1)<3||
   previous.some(v=>v>3)||s*(x.close-x.open)<=0)continue;
  // Reject a repeat recovery already seen on an earlier closed bar.
  let recovered=false,trough=0,prior=0;
  for(const z of previous){
   if(trough<=-5&&z>=trough+3&&z-prior>=3){recovered=true;break;}
   trough=Math.min(trough,z);prior=z;
  }
  if(recovered)continue;
  const vol=b.slice(-21,-1).reduce((n,z)=>n+z.volume,0)/20;
  const pre15=10000*s*(p/b.at(-16).close-1);
  if(vol<=0||x.volume/vol<0.8||pre15>60)continue;
  return {side:seed.side,reason:'FIRST_PULLBACK_RECOVERY',seedAgeMinutes:age,
   pullbackBps:round(-dip),recoveryBps:round(cur-dip),pastSeedBps:round(cur),prior15SignedBps:round(pre15)};
 }
 return {side:'NONE',reason:'NO_EARLY_PULLBACK_RECOVERY'};
}
// Explicit 50bps target / 25bps adverse-close stop. First close wins;
// subtract the same illustrative 22bps once from the observed outcome.
// No limit-fill or intrabar ordering is claimed.
function scoreRiskPath(side,path){
 if(!['LONG','SHORT'].includes(side))return {status:'NO_CANDIDATE'};
 if(!Array.isArray(path)||path.length<2||!contiguous(path))return {status:'NO_DATA'};
 const p=path[0].close,s=side==='LONG'?1:-1;
 for(let k=1;k<path.length;k++){
  const m=10000*s*(path[k].close/p-1);
  if(m>=50||m<=-25)return {status:m>=50?'TARGET_FIRST':'STOP_FIRST',minute:k,
   observedBps:round(m),afterCostProxyBps:round(m-22)};
 }
 const m=10000*s*(path.at(-1).close/p-1);
 return {status:'TIMEOUT',minute:path.length-1,observedBps:round(m),afterCostProxyBps:round(m-22)};
}
// Closed-price target ordering, not intrabar ordering, fills or net profit.
function scoreImpulse(side,result){
 if(!['LONG','SHORT'].includes(side))return {status:'NO_CANDIDATE'};
 const favorable=side==='LONG'?result.up50:result.down50;
 const adverse=side==='LONG'?result.down50:result.up50;
 return {status:favorable!==null&&(adverse===null||favorable<adverse)?'FAVORABLE_FIRST':
  adverse!==null&&(favorable===null||adverse<favorable)?'ADVERSE_FIRST':
  favorable===null&&adverse===null?'NEITHER':'AMBIGUOUS',
  favorableMinute:favorable,adverseMinute:adverse,
  signedCloseBps:side==='LONG'?result.closeBps:-result.closeBps};
}
function outcome(b,i,h){
 const path=b.slice(i,i+h+1);
 if(path.length!==h+1||!contiguous(path))return null;
 const p=path[0].close;let up50=null,down50=null,up100=null,down100=null;
 for(let k=1;k<path.length;k++){
  const m=10000*(path[k].close/p-1);
  if(up50===null&&m>=50)up50=k;
  if(down50===null&&m<=-50)down50=k;
  if(up100===null&&m>=100)up100=k;
  if(down100===null&&m<=-100)down100=k;
 }
 return {anchor: path[0].closeTime,closeBps:round(10000*(path.at(-1).close/p-1)),up50,down50,up100,down100};
}
export function minuteImpulseAudit(one,now=Date.now()){
 if(!Array.isArray(one)||one.length>200||one.length<41||!Number.isSafeInteger(now))return null;
 const last=one.at(-1);
 if(!valid(last)||last.closeTime>now-1000||now-last.closeTime>90000)return null;
 const current=classify(one),challenger=classifyPressureV2(one),pullback=classifyPullbackV3(one);
 // For each horizon, the outcome refers to the actual anchor exactly h
 // minutes earlier. The past classifier receives a truncated array.
 const matured=Object.fromEntries(H.map(h=>{
  const i=one.length-1-h;
  const result=outcome(one,i,h);
  if(!result)return [h,null];
  const past=one.slice(0,i+1),baseline=classify(past),v2=classifyPressureV2(past);
  const v3=classifyPullbackV3(past);
  const comparable=baseline.reason!=='MISSING_CONTIGUOUS_HISTORY'&&v2.reason!=='MISSING_CONTIGUOUS_HISTORY';
  return [h,{...result,replay:baseline.side,replayV2:v2.side,
   comparison:comparable?{v1:scoreImpulse(baseline.side,result),v2:scoreImpulse(v2.side,result)}:null,
   replayV3:v3.side,riskComparison:comparable&&v3.reason!=='MISSING_CONTIGUOUS_HISTORY'?{
    v1:scoreRiskPath(baseline.side,one.slice(i,i+h+1)),v2:scoreRiskPath(v2.side,one.slice(i,i+h+1)),
    v3:scoreRiskPath(v3.side,one.slice(i,i+h+1))}:null}];
 }));
 return {v:IMPULSE_POLICY.version,v2:IMPULSE_V2_POLICY.version,at:last.closeTime,price:last.close,current,challenger,pullback,v3:IMPULSE_V3_POLICY.version,matured};
}
export function compactEarlyAudit(symbol,watch,now=Date.now()){
 const a=watch?.impulseAudit;
 const fresh=Boolean(a&&a.at<=now&&now-a.at<=90000);
 return {symbol,observedAt:now,at:fresh?a.at:null,price:fresh?a.price:null,
  early:watch?.status==='ok'?watch.level:'UNAVAILABLE',
  side:watch?.direction??null,watchType:watch?.watchType??null,
  reason:typeof watch?.reason==='string'?watch.reason.slice(0,125):'DATA_UNAVAILABLE',
  fresh,impulse:fresh?a.current:null,impulseV2:fresh?a.challenger??null:null,impulseV2Version:fresh?a.v2??null:null,impulseV3:fresh?a.pullback??null:null,impulseV3Version:fresh?a.v3??null:null,matured:fresh?a.matured:null};
}
export function logMinuteImpulseRows(rows,logger=console.info){
 // One row per line to avoid provider truncating an entire market batch.
 // No private relay names, keys, personal balances or order data.
 for(const row of rows.slice(0,31))logger('WEEX_RADAR_IMPULSE_MINUTE '+JSON.stringify(row));
}
