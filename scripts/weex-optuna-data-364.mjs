// Persistent JSON-lines adapter; reuse archived source and existing Fib engine.
import fs from 'node:fs/promises';
import readline from 'node:readline';
import {memoryGroup,MEMORY_SYMBOLS} from '../memory-universe.mjs';
import {prepareTuningAnchors,evaluateTuning} from '../lib/fib-wfo-362.mjs';
const dir=process.argv[2]??'history',DAY=86400000,rolling=process.argv[3]==='--rolling';
const names=(await fs.readdir(dir)).filter(n=>n.startsWith(rolling?'WEEX-365-':'WEEX-339-60d-')).sort();
const count=rolling?11:6,days=rolling?7:10;
if(names.length!==count)throw Error('EXPECTED_SOURCE_SHARDS');
const manifests=await Promise.all(names.map(n=>fs.readFile(dir+'/'+n+'/manifest.json','utf8').then(JSON.parse)));
const start=rolling?manifests[0].fromMs:Date.parse('2026-10-15T00:00:00Z'),end=start+count*days*DAY;
if(!Number.isSafeInteger(start)||start%DAY||end>Date.now())throw Error('INVALID_WINDOW');
const symbols=Object.keys(manifests[0].symbols).sort();
if(rolling&&JSON.stringify(symbols)!==JSON.stringify([...MEMORY_SYMBOLS].sort()))throw Error('UNIVERSE_MISMATCH');
for(let i=0;i<count;i++)if(manifests[i].fromMs!==start+i*days*DAY||manifests[i].toMs!==start+(i+1)*days*DAY||manifests[i].interval!=='1m'||JSON.stringify(Object.keys(manifests[i].symbols).sort())!==JSON.stringify(symbols)||symbols.length!==(rolling?31:12))throw Error('MANIFEST_MISMATCH');
const all=[],coverage={};
for(const symbol of symbols){
 const group=memoryGroup(symbol);if(!group)throw Error('UNKNOWN_SYMBOL');const bars=[],seen=new Set();let missingBuy=0;
 for(let i=0;i<count;i++){
  const z=JSON.parse(await fs.readFile(dir+'/'+names[i]+'/'+symbol+'.json','utf8'));
  if(z.symbol!==symbol||z.from!==manifests[i].fromMs||z.to!==manifests[i].toMs||z.bars.length!==manifests[i].symbols[symbol].bars)throw Error('SOURCE_MISMATCH');
  for(const b of z.bars){if(!Number.isSafeInteger(b.t)||b.t%60000||b.t<z.from||b.t>=z.to||seen.has(b.t))throw Error('INVALID_TIMESTAMP');seen.add(b.t);if(!Number.isFinite(b.takerBuyVolume)||b.takerBuyVolume<0||b.takerBuyVolume>b.v){missingBuy++;continue;}bars.push({t:b.t,o:b.o,h:b.h,l:b.l,c:b.c,v:b.v,b:b.takerBuyVolume});}
 }
 bars.sort((a,b)=>a.t-b.t);const r=prepareTuningAnchors(bars,group,symbol,{start,end});all.push(...r.anchors);coverage[symbol]={bars:bars.length,missingBuy,expectedMinutes:count*days*1440,rawMissingMinutes:count*days*1440-seen.size,fundingRecords:manifests.reduce((n,m)=>n+(m.symbols[symbol].fundingRecords??0),0),failedRequests:manifests.reduce((n,m)=>n+(m.symbols[symbol].failedRequests??0),0),...r.diag};
}
console.log(JSON.stringify({ready:true,start,end,symbols,coverage,groups:[...new Set(symbols.filter(s=>coverage[s].bars>0).map(memoryGroup))],rolling,sourceCoverageVerified:false}));
const rl=readline.createInterface({input:process.stdin,crlfDelay:Infinity});
for await(const line of rl){
 try{const q=JSON.parse(line);if(q.stop===true){rl.close();break;}
  if(!['CRYPTO','METALS','FX','EQUITY'].includes(q.group)||!['IMPULSE_TREND','CALM_TREND'].includes(q.regime)||!Number.isSafeInteger(q.start)||!Number.isSafeInteger(q.end)||q.start<start||q.end>end||q.start>=q.end)throw Error('INVALID_WINDOW');
  console.log(JSON.stringify({id:q.id,metrics:evaluateTuning(all,q.group,q.regime,q.start,q.end,q.cfg??null,36)}));
 }catch(e){console.log(JSON.stringify({error:String(e)}));}
}

rl.close();process.stdin.pause();
