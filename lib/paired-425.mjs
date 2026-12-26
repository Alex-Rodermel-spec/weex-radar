import {get,put} from '@vercel/blob';
import {readBatch} from './private-memory-reader-385.mjs';
import {account422} from './financial-reporting-372.mjs';
import {paired425} from './closed-exit-replay-375.mjs';
const source=1798250040000,root='market-memory/research-425/',opts={access:'private',allowOverwrite:false,addRandomSuffix:false,contentType:'application/json'};
export async function read425(){
 const b=await get(root+'summary.json',{access:'private',useCache:false});
 if(!b?.stream)return null;
 const x=JSON.parse(await new Response(b.stream).text());
 return x.source===source&&x.notTrade===true&&x.ordersSent===0?x:null;
}
export async function run425(){
 if(process.env.VERCEL_ENV!=='production'||process.env.WEEX_MEMORY_ENABLED!=='true'||process.env.WEEX_OPTUNA_CLOUD_ENABLED!=='true'||Date.now()>source+86400000)return;
 if(await get(root+'claim.json',{access:'private'}))return;
 await put(root+'claim.json',JSON.stringify({source}),opts);
 const b=await readBatch(source),p=account422(b?.paper420);
 if(p?.slot!==source||p.history.length!==160)throw Error('SOURCE');
 const batches=[],symbols=new Set(p.history.map(t=>t.symbol));
 const start=Math.min(...p.history.map(t=>t.entryAt));
 let reads=0;
 for(let slot=source;slot>=start&&reads<36;slot-=180*60000){
  reads++;
  const x=slot===source?b:await readBatch(slot);
  if(x?.slot===slot)batches.push({slot,rows:x.rows.filter(r=>symbols.has(r.symbol)).map(({symbol,closedBars})=>({symbol,closedBars}))});
 }
 const report={source,reads,received:batches.length,...paired425(p.history,batches)};
 await put(root+'summary.json',JSON.stringify(report),opts);
 console.info('WEEX_PAIRED_425 '+JSON.stringify({reads,matched:report.matched}));
}
