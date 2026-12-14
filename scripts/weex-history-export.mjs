// Read-only historical data export from WEEX public REST; no orders or credentials.
import fs from 'node:fs/promises';
const M=60000,DAY=1440*M,HOST='https://api-contract.weex.com/capi/v3/market/';
const SYMBOLS=['BTCUSDT','ETHUSDT','SOLUSDT','BNBUSDT','XAUUSDT','DOGEUSDT','ALGOUSDT','ZECUSDT','ADAUSDT','HYPEUSDT','TRXUSDT','1000SHIBUSDT'];
const [fromISO,toISO,output='weex-history-export']=process.argv.slice(2);
const from=Date.parse(fromISO),to=Date.parse(toISO);
if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from%M||to%M||to<=from||to-from>90*DAY||to>Date.now())throw Error('Use an explicit UTC [start,end) interval of 1 minute to 90 days, ending in the past.');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let nextRequest=0,calls=0;
async function get(path,params){
 let last;
 for(let retry=0;retry<3;retry++){
  const start=Math.max(Date.now(),nextRequest);nextRequest=start+350;await sleep(Math.max(0,start-Date.now()));calls++;
  try{
   const r=await fetch(HOST+path+'?'+new URLSearchParams(params),{signal:AbortSignal.timeout(12000),redirect:'error',headers:{Accept:'application/json'}});
   if(!r.ok)throw Error('HTTP '+r.status);
   const body=await r.json(),data=Array.isArray(body)?body:body.data;
   if(!Array.isArray(data))throw Error('Unexpected response envelope');
   return data;
  }catch(e){last=e;if(retry<2)await sleep(1000*(retry+1));}
 }
 throw last;
}
const numeric=x=>(typeof x==='number'||typeof x==='string'&&x.trim()!=='')&&Number.isFinite(Number(x));
function candle(row,start,end){
 if(!Array.isArray(row)||row.length<7||!row.slice(0,7).every(numeric))return null;
 const [t,o,h,l,c,v,e]=row.slice(0,7).map(Number);
 if(!Number.isSafeInteger(t)||t%M||t<start||t>=end||![t+M,t+M-1].includes(e)||t+M>to||Math.min(o,h,l,c)<=0||h<Math.max(o,c,l)||l>Math.min(o,c,h)||v<0)return null;
 return {t,o,h,l,c,v,closeTime:e,quoteVolume:numeric(row[7])?Number(row[7]):null,trades:numeric(row[8])?Number(row[8]):null,takerBuyVolume:numeric(row[9])?Number(row[9]):null,takerBuyQuoteVolume:numeric(row[10])?Number(row[10]):null};
}
await fs.mkdir(output,{recursive:true});
const manifest={source:HOST,generatedAt:new Date().toISOString(),from:fromISO,to:toISO,fromMs:from,toMs:to,interval:'1m',priceType:'LAST',expectedMinutesPerSymbol:(to-from)/M,notTrade:true,accountFeesVerified:false,orderbookIncluded:false,actualFillsIncluded:false,notes:'Missing bars are not interpolated. Scheduled noncrypto closures are not inferred. Funding query success does not prove complete settlement coverage or account exposure. Public data only.',symbols:{}};
async function collect(symbol){
 const bars=new Map(),funding=new Map(),failures=[],duplicates=[],invalid=[],fundingWindows=[];
 for(let start=from;start<to;start+=100*M){
  const end=Math.min(to,start+100*M);
  try{
   const rows=await get('historyKlines',{symbol,interval:'1m',startTime:start,endTime:end-1,limit:100,priceType:'LAST'});
   for(const raw of rows){const b=candle(raw,start,end);if(!b){invalid.push({windowStart:start,rawTime:raw?.[0]??null});continue;}
    if(bars.has(b.t)){duplicates.push(b.t);if(JSON.stringify(bars.get(b.t))!==JSON.stringify(b))bars.set(b.t,null);}else bars.set(b.t,b);
   }
  }catch(e){failures.push({kind:'OHLCV',start,end,error:String(e)});}
 }
 for(let start=from;start<to;start+=7*DAY){
  const end=Math.min(to,start+7*DAY);
  try{
   const rows=await get('fundingRate',{symbol,startTime:start,endTime:end-1,limit:1000});
   let valid=0,rejected=0;
   for(const r of rows){
    if(r?.symbol!==symbol||![r.fundingTime,r.fundingRate,r.markPrice].every(numeric)||!Number.isSafeInteger(Number(r.fundingTime))||Number(r.fundingTime)<start||Number(r.fundingTime)>=end||Number(r.markPrice)<=0){rejected++;continue;}
    const v={at:Number(r.fundingTime),rate:Number(r.fundingRate),rateBps:Number(r.fundingRate)*10000,markPrice:Number(r.markPrice)};
    if(funding.has(v.at)){rejected++;continue;}funding.set(v.at,v);valid++;
   }
   fundingWindows.push({start,end,returned:rows.length,accepted:valid,rejected,querySucceeded:true,possiblyTruncated:rows.length>=1000});
  }catch(e){failures.push({kind:'FUNDING',start,end,error:String(e)});fundingWindows.push({start,end,querySucceeded:false});}
 }
 const validBars=[...bars.values()].filter(Boolean).sort((a,b)=>a.t-b.t),gaps=[];
 for(let t=from;t<to;){if(bars.get(t)){t+=M;continue;}const start=t;while(t<to&&!bars.get(t))t+=M;gaps.push({start,end:t,minutes:(t-start)/M});}
 const result={symbol,from,to,bars:validBars,funding:[...funding.values()].sort((a,b)=>a.at-b.at),fundingWindows,fundingCoverageVerified:false,gaps,failures,duplicates,invalid};
 await fs.writeFile(output+'/'+symbol+'.json',JSON.stringify(result));
 manifest.symbols[symbol]={bars:validBars.length,missingMinutes:(to-from)/M-validBars.length,fundingRecords:funding.size,fundingWindows,failedRequests:failures.length,invalidRows:invalid.length,duplicateRows:duplicates.length};
 console.log(symbol,JSON.stringify(manifest.symbols[symbol]));
}
let i=0;await Promise.all(Array.from({length:3},async()=>{while(i<SYMBOLS.length)await collect(SYMBOLS[i++]);}));
manifest.httpAttempts=calls;await fs.writeFile(output+'/manifest.json',JSON.stringify(manifest,null,2));
console.log('EXPORT_SUMMARY '+JSON.stringify(manifest));
if(!Object.values(manifest.symbols).some(s=>s.bars>0))process.exitCode=2;
