// Prospective pressure receipts on the existing authenticated journal writer.
// No permission to trade. Frozen observed data only, no retrospective OI.
import {createHash} from 'node:crypto';
import {profileSymbols,marketForecastProfile} from './market-forecast-profiles.mjs';
import {normalizeOpenInterest,pressureBars,pressureSnapshot} from './pressure-research.mjs';
const M=60000,DAY=86400000,H=[1,5,10,15],COST=26;
const SYMBOLS=profileSymbols();
const ALLOWED=new Set(SYMBOLS),EXTRA=SYMBOLS.filter(s=>!marketForecastProfile(s)?.group.endsWith('CRYPTO'));
if(SYMBOLS.length!==30||EXTRA.length!==14||ALLOWED.has('CADUSDT'))throw Error('PRESSURE_UNIVERSE_EXPECTED_30');
const positive=x=>Number.isFinite(x)&&x>0;
const clock=x=>Number.isSafeInteger(x)&&x>0;
const round=x=>Math.round(x*100)/100;
const states=['BALANCED','PRICE_RESPONDS','PRICE_OPPOSES','WEAK_PRICE_RESPONSE'];
export const PRESSURE_LIMIT=6000;
export const PRESSURE_POLICY=Object.freeze({version:'pressure-forward-v2-all31',horizons:H,
 expectedMarkets:30,oiMarkets:SYMBOLS,extraCandleMarkets:EXTRA,additionalPublicRequestsPerWriterMax:44,requestConcurrencyMax:8,
 existingWriterNominalMinutes:20,retentionDaysMaximum:14,maximumRows:PRESSURE_LIMIT,
 costProxyBps:COST,autoPromote:false,ordersSent:0,liveGateChanges:0});
// Existing 16 crypto candles are reused; 14 additional markets need their
// own 125-minute feed. One bounded pool for 30 OI + 14 kline requests.
export async function collectPressureMarkets({fetchImpl=fetch,clock:time=Date.now,now=Date.now()}={}){
 const oi=new Map(),snapshots=new Map(),candles=new Map();
 const tasks=[...SYMBOLS.map(symbol=>({symbol,kind:'oi'})),...EXTRA.map(symbol=>({symbol,kind:'bars'}))];
 let next=0;
 async function worker(){
  while(next<tasks.length){
   const {symbol,kind}=tasks[next++];
   try{
    const path=kind==='oi'?'/capi/v3/market/openInterest?symbol='+symbol:'/capi/v3/market/klines?symbol='+symbol+'&interval=1m&limit=125';
    const r=await fetchImpl('https://api-contract.weex.com'+path,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(2400),headers:{Accept:'application/json'}});
    if(!r.ok)continue;
    const raw=await r.text();if(raw.length>220000)continue;
    const data=JSON.parse(raw);
    if(kind==='oi'){const value=normalizeOpenInterest(data?.data??data,symbol,time());if(value)oi.set(symbol,value);}
    else{
     const bars=pressureBars(Array.isArray(data)?data:data?.data,now);
     // Price-only outcomes use closed valid OHLC rows, even if an individual
     // taker volume field is missing. Do not invent pressure in that case.
     const priceRows=new Map(),duplicates=new Set();
     const src=Array.isArray(data)?data:data?.data;
     if(Array.isArray(src)&&src.length<=200)for(const x of src){
      if(!Array.isArray(x)||x.length<6)continue;
      const [t,o,h,l,c,v]=x.slice(0,6).map(Number);
      if(!clock(t)||t%M||t+M>now-1000||t<now-125*M||![o,h,l,c].every(positive)||!Number.isFinite(v)||v<0||h<Math.max(o,c,l)||l>Math.min(o,c))continue;
      if(priceRows.has(t))duplicates.add(t);else priceRows.set(t,{time:t,closeTime:t+M,open:o,high:h,low:l,close:c});
     }
     for(const t of duplicates)priceRows.delete(t);
     candles.set(symbol,[...priceRows.values()].sort((a,b)=>a.time-b.time));
     const s=pressureSnapshot(bars);if(s)snapshots.set(symbol,s);
    }
   }catch{}
  }
 }
 await Promise.all(Array.from({length:8},()=>worker()));
 return {oi,snapshots,candles,attempted:tasks.length};
}
function validOI(oi,at){return oi&&positive(oi.contracts)&&clock(oi.at)&&oi.at<=at&&at-oi.at<=120000}
function normalize(r,now,historical=false){
 if(!r||!(ALLOWED.has(r.symbol)||historical&&r.symbol==='JPYUSDT')||!clock(r.at)||r.at%M||!clock(r.frozenAt)||r.frozenAt>now||
  r.at>r.frozenAt||r.frozenAt-r.at>120000||r.frozenAt<=now-14*DAY||
  !positive(r.price)||!Number.isFinite(r.buy5)||r.buy5<0||r.buy5>100||
  !Number.isFinite(r.deltaPp)||Math.abs(r.deltaPp)>100||!Number.isFinite(r.priceMove5Bps)||Math.abs(r.priceMove5Bps)>10000||
  ![-1,0,1].includes(r.sign)||!states.includes(r.state)||typeof r.accelerating!=='boolean'||
  !Array.isArray(r.moves)||r.moves.length!==4||r.moves.some(v=>v!==null&&(!Number.isFinite(v)||Math.abs(v)>10000)))return null;
 const oi=validOI(r.oi,r.frozenAt)?{contracts:r.oi.contracts,at:r.oi.at}:null;
 const change=oi&&Number.isFinite(r.oiChangePct)&&Math.abs(r.oiChangePct)<=10000&&Number.isFinite(r.oiElapsedMinutes)&&r.oiElapsedMinutes>=10&&r.oiElapsedMinutes<=120;
 return {symbol:r.symbol,at:r.at,frozenAt:r.frozenAt,price:r.price,buy5:r.buy5,deltaPp:r.deltaPp,
  priceMove5Bps:r.priceMove5Bps,sign:r.sign,state:r.state,accelerating:r.accelerating,oi,
  oiChangePct:change?r.oiChangePct:null,oiElapsedMinutes:change?r.oiElapsedMinutes:null,moves:r.moves.slice()};
}
const key=r=>r.symbol+'|'+r.at;
export function freezePressureRows(snapshots,ois,previous,now=Date.now()){
 if(!(snapshots instanceof Map)||!(ois instanceof Map)||!Array.isArray(previous)||!clock(now))return [];
 const rows=[];
 for(const symbol of SYMBOLS){
  const s=snapshots.get(symbol);if(!s)continue;
  const oi=validOI(ois.get(symbol),now)?ois.get(symbol):null;
  const prior=oi?previous.filter(r=>r.symbol===symbol&&validOI(r.oi,r.frozenAt)&&r.oi.at<=oi.at-10*M&&r.oi.at>=oi.at-120*M).sort((a,b)=>b.oi.at-a.oi.at)[0]:null;
  const row=normalize({symbol,at:s.at,frozenAt:now,price:s.price,buy5:s.buy5,deltaPp:s.deltaPp,priceMove5Bps:s.priceMove5Bps,sign:s.sign,state:s.state,accelerating:s.accelerating,oi,
   oiChangePct:prior?round(100*(oi.contracts/prior.oi.contracts-1)):null,
   oiElapsedMinutes:prior?round((oi.at-prior.oi.at)/M):null,moves:[null,null,null,null]},now);
  if(row)rows.push(row);
 }
 return rows;
}
// Entry proxy is the first full minute's open strictly AFTER the receipt.
// All intervening closed bars are required. No same-minute fill assumption.
function score(r,bars,now){
 if(!Array.isArray(bars)||bars.length>200)return 0;
 const start=(Math.floor(r.frozenAt/M)+1)*M,map=new Map(),dups=new Set();
 for(const b of bars){
  if(!clock(b?.time)||b.time%M||b.closeTime!==b.time+M||b.closeTime>now-1000||!positive(b.open)||!positive(b.close))continue;
  if(map.has(b.time))dups.add(b.time);else map.set(b.time,b);
 }
 let updated=0;
 for(let j=0;j<H.length;j++){
  const h=H[j];if(r.moves[j]!==null||start+h*M>now-1000)continue;
  const times=Array.from({length:h},(_,i)=>start+i*M);
  if(times.some(t=>!map.has(t)||dups.has(t)))continue;
  const v=10000*(map.get(times.at(-1)).close/map.get(start).open-1);
  if(Number.isFinite(v)&&Math.abs(v)<=10000){r.moves[j]=round(v);updated++}
 }
 return updated;
}
export function mergePressureJournal(previous,fresh,candles,now=Date.now()){
 const map=new Map();let added=0,updated=0,dropped=0;
 for(const x of Array.isArray(previous)?previous:[]){const r=normalize(x,now,true);if(!r){dropped++;continue}if(!map.has(key(r)))map.set(key(r),r);}
 for(const x of Array.isArray(fresh)?fresh.slice(0,SYMBOLS.length):[]){const r=normalize(x,now);if(r&&!map.has(key(r))){map.set(key(r),r);added++;}}
 for(const r of map.values())if(r.moves.some(v=>v===null)&&now-r.frozenAt<125*M)updated+=score(r,candles instanceof Map?candles.get(r.symbol):null,now);
 const rows=[...map.values()].sort((a,b)=>b.frozenAt-a.frozenAt||a.symbol.localeCompare(b.symbol));
 if(rows.length>PRESSURE_LIMIT){dropped+=rows.length-PRESSURE_LIMIT;rows.length=PRESSURE_LIMIT;}
 return {rows,added,updated,dropped,changed:!!(added||updated||dropped)};
}
export function summarizePressureJournal(rows,now=Date.now()){
 const valid=(Array.isArray(rows)?rows:[]).map(r=>normalize(r,now,true)).filter(Boolean);
 const metrics=rs=>Object.fromEntries(H.map((h,j)=>{
  const mature=rs.filter(r=>(Math.floor(r.frozenAt/M)+1+h)*M<=now-1000);
  const a=mature.filter(r=>r.moves[j]!==null).map(r=>r.moves[j]*r.sign);
  return [h,{candidates:rs.length,matured:mature.length,observed:a.length,unknown:mature.length-a.length,
   favorable:a.filter(v=>v>0).length,aboveCost:a.filter(v=>v>COST).length,
   meanNetProxyBps:a.length?round(a.reduce((s,v)=>s+v,0)/a.length-COST):null}];
 }));
 const panel=rs=>({flow:metrics(rs.filter(r=>r.sign)),accelerating:metrics(rs.filter(r=>r.sign&&r.accelerating)),
  responds:metrics(rs.filter(r=>r.sign&&r.state==='PRICE_RESPONDS')),
  weakResponse:metrics(rs.filter(r=>r.sign&&r.state==='WEAK_PRICE_RESPONSE')),
  opposed:metrics(rs.filter(r=>r.sign&&r.state==='PRICE_OPPOSES')),
  oiRising:metrics(rs.filter(r=>r.sign&&r.oiChangePct!==null&&r.oiChangePct>0)),
  oiFalling:metrics(rs.filter(r=>r.sign&&r.oiChangePct!==null&&r.oiChangePct<0)),
  accelerationOiRising:metrics(rs.filter(r=>r.sign&&r.accelerating&&r.oiChangePct!==null&&r.oiChangePct>0))});
 const last=Math.max(0,...valid.map(r=>r.frozenAt));
 return {policy:PRESSURE_POLICY,status:!last?'NO_SAMPLES':now-last>90*M?'STALE_SAMPLES':'COLLECTING',
  archived:valid.length,lastFrozenAt:last||null,distinctDays:new Set(valid.map(r=>Math.floor(r.frozenAt/DAY))).size,
  oiSnapshots:valid.filter(r=>r.oi).length,oiChanges:valid.filter(r=>r.oiChangePct!==null).length,
  marketCoverage:SYMBOLS.map(symbol=>{const rs=valid.filter(r=>r.symbol===symbol);return {symbol,observations:rs.length,oiSnapshots:rs.filter(r=>r.oi).length,oiChanges:rs.filter(r=>r.oiChangePct!==null).length,lastFrozenAt:rs.length?Math.max(...rs.map(r=>r.frozenAt)):null}}),
  horizons:H,all:panel(valid),bySide:{LONG:panel(valid.filter(r=>r.sign===1)),SHORT:panel(valid.filter(r=>r.sign===-1))},
  readyForPromotion:false,ordersSent:0,limitation:'Actual writer timing, not continuous minute scanning. The rolling 6000-row cap can shorten the 14-day retention. OI change is measured only between captured observations, not a 5m history. Next full minute open proxy; no real fills, liquidation data, or validated edge.'};
}
export function pressureSequence(r){return createHash('sha256').update('pressure-pro-v1|'+key(r)).digest('hex').slice(0,32)}
