import fs from 'node:fs/promises';
import {memoryGroup} from '../memory-universe.mjs';
import {replayFibWindows,walkForward,ZONES,BASE} from '../lib/fib-wfo-362.mjs';
const [dir='history',out='weex362-fib-wfo.json']=process.argv.slice(2),DAY=86400000,start=Date.parse('2026-10-15T00:00:00Z'),end=start+60*DAY;
const names=(await fs.readdir(dir)).filter(n=>n.startsWith('WEEX-339-60d-')).sort();
if(names.length!==6)throw Error('EXPECTED_SIX_SHARDS');
const manifests=await Promise.all(names.map(n=>fs.readFile(dir+'/'+n+'/manifest.json','utf8').then(JSON.parse)));
const symbols=Object.keys(manifests[0].symbols).sort();
for(let i=0;i<6;i++)if(manifests[i].fromMs!==start+i*10*DAY||manifests[i].toMs!==start+(i+1)*10*DAY||manifests[i].interval!=='1m'||JSON.stringify(Object.keys(manifests[i].symbols).sort())!==JSON.stringify(symbols)||symbols.length!==12)throw Error('MANIFEST_MISMATCH');
const all=[],coverage={};
for(const symbol of symbols){
 const group=memoryGroup(symbol);if(!group)throw Error('UNKNOWN_SYMBOL '+symbol);
 const bars=[],seen=new Set();let missingBuy=0;
 for(let i=0;i<6;i++){
  const z=JSON.parse(await fs.readFile(dir+'/'+names[i]+'/'+symbol+'.json','utf8'));
  if(z.symbol!==symbol||z.from!==manifests[i].fromMs||z.to!==manifests[i].toMs||z.bars.length!==manifests[i].symbols[symbol].bars)throw Error('SOURCE_MISMATCH');
  for(const b of z.bars){if(!Number.isSafeInteger(b.t)||b.t%60000||b.t<z.from||b.t>=z.to||seen.has(b.t))throw Error('INVALID_TIMESTAMP');seen.add(b.t);if(!Number.isFinite(b.takerBuyVolume)||b.takerBuyVolume<0||b.takerBuyVolume>b.v){missingBuy++;continue;}bars.push({t:b.t,o:b.o,h:b.h,l:b.l,c:b.c,v:b.v,b:b.takerBuyVolume});}
 }
 bars.sort((a,b)=>a.t-b.t);
 const r=replayFibWindows(bars,group,symbol,{start,end});all.push(...r.rows);coverage[symbol]={bars:bars.length,missingBuy,...r.diag};console.log('FIB362_SYMBOL '+JSON.stringify({symbol,...coverage[symbol]}));
}
const reports=['CRYPTO','METALS','FX','EQUITY'].flatMap(g=>['IMPULSE_TREND','CALM_TREND'].map(r=>symbols.some(s=>memoryGroup(s)===g)?walkForward(all,g,r,start,end):{group:g,regime:r,folds:[],state:'NO_SOURCE_DATA',automaticPromotion:false}));
const result={policy:'fib-wfo-362-v1',scope:'REUSED_HISTORICAL_PRICE_PROXY',sourceRun:49220852156,symbols,period:[start,end],zones:ZONES,baseline:BASE,costBps:36,stressExtraBps:10,coverage,reports,notes:'Reused history; not pristine OOS; folds disjoint within each class/regime. Per-opportunity bps, no portfolio, actual funding/spread/slippage unknown. Fixed body trigger, structural stop + range proxy, 2R, 4h anchors. No Optuna or live integration; no automatic promotion.',automaticPromotion:false,ordersSent:0};
await fs.writeFile(out,JSON.stringify(result,null,2));
console.log('FIB362_SUMMARY '+JSON.stringify({symbols,coverage,reports:reports.map(r=>({group:r.group,regime:r.regime,state:r.state,folds:r.folds.length,chosen:r.folds.filter(f=>f.choice!==null).length,accepted:r.folds.filter(f=>f.accepted).length,holdoutBaselineTrades:r.folds.reduce((s,f)=>s+f.holdoutBaseline.trades,0)}))}));
