// Explicit local-only export from existing private minute checkpoints.
// No WEEX requests, no writes to cloud, no secrets in output, no raw ledger.
// Run with the existing authorized Blob environment; never put tokens in CLI args.
import {open,unlink} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {readBatch} from '../lib/market-memory.mjs';
import {checkProfileBatch} from '../lib/profile-replay-parity-368.mjs';
const M=60000,MAX=120;
export function compactProfileBatch(b){
 checkProfileBatch(b);
 return {policy:b.policy,slot:b.slot,marketProfiles:b.marketProfiles,
 canonicalDecision:b.canonicalDecision?{slot:b.canonicalDecision.slot,observedAt:b.canonicalDecision.observedAt}:null,
 canonicalTiming:b.canonicalTiming?{slot:b.canonicalTiming.slot,pending:b.canonicalTiming.pending}:null,
 rows:b.rows.map(r=>({symbol:r.symbol,closedBars:r.closedBars,fifteen:r.fifteen,book:r.book?{spreadBps:r.book.spreadBps}:null}))};
}
export async function exportProfileBatches(start,end,path,{read=readBatch}={}){
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start%M||end%M||end<=start||end-start>MAX*M||end>Date.now()||!path)throw Error('REQUIRE_EXPLICIT_CLOSED_RANGE_MAX_120_MINUTES');
 const fh=await open(path,'wx',0o600);let n=0,ok=false;
 try{
  for(let t=start;t<end;t+=M){const b=await read(t);if(!b||b.slot!==t)throw Error('MISSING_BATCH '+t);
   await fh.writeFile(JSON.stringify(compactProfileBatch(b))+'\n');n++;}
  ok=true;return {state:'EXPORTED_PRIVATE_LOCAL',count:n,start,end,notTrade:true,ordersSent:0};
 }finally{await fh.close();if(!ok)await unlink(path);}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [from,to,path]=process.argv.slice(2);
 console.log(JSON.stringify(await exportProfileBatches(Date.parse(from),Date.parse(to),path)));
}
