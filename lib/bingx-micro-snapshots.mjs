// #299 prospective market evidence: sparse public snapshots only, NOT full trade flow.
import {get,put} from '@vercel/blob';
import {authorizedResearch} from './bingx-additional-research.mjs';
const F=300000,BASE='bingx/research/micro/v1/',END=1796842800000;
const opts={access:'private',allowOverwrite:false,addRandomSuffix:false,contentType:'application/json'};
const symbols='BTC ETH XRP ALGO SOL BNB DOGE HYPE 1000SHIB ZEC 1000PEPE ADA LINK SUI AVAX TRX XAUT'.split(' ').map(s=>s+'USDT');
const read=async p=>{try{const x=await get(p,{access:'private'});return x?.stream?JSON.parse(await new Response(x.stream).text()):null;}catch{return null;}};
const n=x=>typeof x==='number'||typeof x==='string'&&x.trim()?Number(x):NaN;
const valid=x=>Number.isFinite(x)&&x>0;
const cleanError=e=>String(e?.message??e).slice(0,100);
export async function collectMicro({authorization,slot,shard,fetchPublic,clock=Date.now}){
 const now=clock();
 if(!authorizedResearch(authorization))return {state:'UNAUTHORIZED'};
 if(now>=END||!Number.isSafeInteger(slot)||slot%F||slot-now<=0||slot-now>90000||!Number.isInteger(shard)||shard<0||shard>=6)return {state:'INVALID_WINDOW'};
 const path=BASE+slot+'/'+shard+'.json',old=await read(path);if(old)return {...old,reused:true,journalVerified:true};
 const rows=[];
 for(const symbol of symbols.slice(shard*3,shard*3+3)){
  const s=symbol.replace(/USDT$/,'-USDT'),startedAt=clock(),row={symbol,startedAt,anchor:slot,book:null,trades:null,errors:{}};
  if(startedAt>=slot){rows.push({...row,errors:{window:'AFTER_ANCHOR'}});continue;}
  try{const b=await fetchPublic('v2/quote/depth',{symbol:s,limit:20}),receivedAt=clock(),time=n(b.T??b.time);
   const side=a=>Array.isArray(a)?a.slice(0,20).map(x=>[n(x[0]),n(x[1])]).filter(x=>x.every(valid)):[];
   const bids=side(b.bids).sort((a,b)=>b[0]-a[0]),asks=side(b.asks).sort((a,b)=>a[0]-b[0]);
   if(!bids.length||!asks.length||bids[0][0]>=asks[0][0]||!Number.isSafeInteger(time)||time>receivedAt+1000||receivedAt-time>10000||receivedAt>=slot)throw Error('STALE_OR_INVALID_BOOK');
   row.book={exchangeTime:time,receivedAt,bids,asks,spreadBps:10000*(asks[0][0]-bids[0][0])/((asks[0][0]+bids[0][0])/2)};
  }catch(e){row.errors.book=cleanError(e);}
  try{const raw=await fetchPublic('v2/quote/trades',{symbol:s,limit:100}),receivedAt=clock();
   if(!Array.isArray(raw)||receivedAt>=slot)throw Error('INVALID_TRADE_SAMPLE');
   const trades=raw.map(x=>({id:x.id??x.tradeId??null,time:n(x.time??x.ts),price:n(x.price),qty:n(x.qty),aggressor:typeof x.isBuyerMaker==='boolean'?(x.isBuyerMaker?'SELL':'BUY'):null})).filter(x=>Number.isSafeInteger(x.time)&&x.time<=receivedAt+1000&&x.time<slot&&valid(x.price)&&valid(x.qty)&&x.aggressor).sort((a,b)=>a.time-b.time);
   if(!trades.length||receivedAt-trades.at(-1).time>90000)throw Error('STALE_OR_EMPTY_TRADE_SAMPLE');
   row.trades={receivedAt,oldest:trades[0].time,newest:trades.at(-1).time,rows:trades,completeHistory:false,receivedCount:raw.length};
  }catch(e){row.errors.trades=cleanError(e);}
  rows.push(row);
 }
 const value={source:'BINGX_PUBLIC_MICRO_SNAPSHOT',anchor:slot,shard,finishedAt:clock(),rows,completeFlow:false,signalPermission:false,ordersSent:0};
 try{await put(path,JSON.stringify(value),opts);}catch{const saved=await read(path);if(saved)return {...saved,reused:true,journalVerified:true};throw Error('WRITE_FAILED');}
 const proof=await read(path);if(JSON.stringify(proof)!==JSON.stringify(value))throw Error('READBACK_MISMATCH');
 return {...proof,journalVerified:true};
}
export async function microRead(now=Date.now()){
 const upcoming=Math.ceil(now/F)*F,cycles=[];
 for(const slot of [upcoming,upcoming-F,upcoming-2*F]){const a=(await Promise.all(Array.from({length:6},(_,i)=>read(BASE+slot+'/'+i+'.json')))).filter(x=>x?.anchor===slot&&x.source==='BINGX_PUBLIC_MICRO_SNAPSHOT');if(!a.length)continue;
 const rows=a.flatMap(x=>x.rows);
 cycles.push({anchor:slot,shards:a.length,bookCount:rows.filter(r=>r.book).length,tradeSampleCount:rows.filter(r=>r.trades).length,rows:rows.map(r=>({symbol:r.symbol,bookTime:r.book?.exchangeTime??null,bookLevels:r.book?[r.book.bids.length,r.book.asks.length]:null,tradeCount:r.trades?.rows.length??0,tradeFrom:r.trades?.oldest??null,tradeTo:r.trades?.newest??null,errors:r.errors})),completeFlow:false,journalVerified:true});}
 return {scope:'PROSPECTIVE_SPARSE_SNAPSHOTS',observedAt:now,cycles,ordersSent:0,marketPush:false};
}
