// Persistent JSON-lines adapter; reuse archived source and existing Fib engine.
import fs from 'node:fs/promises';
import readline from 'node:readline';
import {memoryGroup} from '../memory-universe.mjs';
import {prepareTuningAnchors,evaluateTuning} from '../lib/fib-wfo-362.mjs';
const dir=process.argv[2]??'history',DAY=86400000,start=Date.parse('2026-10-15T00:00:00Z'),end=start+60*DAY;
const names=(await fs.readdir(dir)).filter(n=>n.startsWith('WEEX-339-60d-')).sort();
if(names.length!==6)throw Error('EXPECTED_SIX_SHARDS');
const manifests=await Promise.all(names.map(n=>fs.readFile(dir+'/'+n+'/manifest.json','utf8').then(JSON.parse)));
const symbols=Object.keys(manifests[0].symbols).sort();
for(let i=0;i<6;i++)if(manifests[i].fromMs!==start+i*10*DAY||manifests[i].toMs!==start+(i+1)*10*DAY||manifests[i].interval!=='1m'||JSON.stringify(Object.keys(manifests[i].symbols).sort())!==JSON.stringify(symbols)||symbols.length!==12)throw Error('MANIFEST_MISMATCH');
const all=[],coverage={};
for(const symbol of symbols){
 const group=memoryGroup(symbol);if(!group)throw Error('UNKNOWN_SYMBOL');const bars=[],seen=new Set();let missingBuy=0;
 for(let i=0;i<6;i++){
  const z=JSON.parse(await fs.readFile(dir+'/'+names[i]+'/'+symbol+'.json','utf8'));
  if(z.symbol!==symbol||z.from!==manifests[i].fromMs||z.to!==manifests[i].toMs||z.bars.length!==manifests[i].symbols[symbol].bars)throw Error('SOURCE_MISMATCH');
  for(const b of z.bars){if(!Number.isSafeInteger(b.t)||b.t%60000||b.t<z.from||b.t>=z.to||seen.has(b.t))throw Error('INVALID_TIMESTAMP');seen.add(b.t);if(!Number.isFinite(b.takerBuyVolume)||b.takerBuyVolume<0||b.takerBuyVolume>b.v){missingBuy++;continue;}bars.push({t:b.t,o:b.o,h:b.h,l:b.l,c:b.c,v:b.v,b:b.takerBuyVolume});}
 }
 bars.sort((a,b)=>a.t-b.t);const r=prepareTuningAnchors(bars,group,symbol,{start,end});all.push(...r.anchors);coverage[symbol]={bars:bars.length,missingBuy,...r.diag};
}
console.log(JSON.stringify({ready:true,start,end,symbols,coverage,groups:[...new Set(symbols.map(memoryGroup))]}));
const rl=readline.createInterface({input:process.stdin,crlfDelay:Infinity});
for await(const line of rl){
 try{const q=JSON.parse(line);if(q.stop===true){rl.close();break;}
  if(!['CRYPTO','METALS','FX','EQUITY'].includes(q.group)||!['IMPULSE_TREND','CALM_TREND'].includes(q.regime)||!Number.isSafeInteger(q.start)||!Number.isSafeInteger(q.end)||q.start<start||q.end>end||q.start>=q.end)throw Error('INVALID_WINDOW');
  console.log(JSON.stringify({id:q.id,metrics:evaluateTuning(all,q.group,q.regime,q.start,q.end,q.cfg??null,36)}));
 }catch(e){console.log(JSON.stringify({error:String(e)}));}
}

rl.close();process.stdin.pause();
