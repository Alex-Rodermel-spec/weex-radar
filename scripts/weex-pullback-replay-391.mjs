// Explicit LOCAL replay over already authorized compact #370 JSONL files.
// No Blob access, new cron, account API, output of raw market rows or orders.
import {createReadStream} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {MEMORY_SYMBOLS,memoryGroup} from '../memory-universe.mjs';
import {sessionForMarket} from '../lib/mega-market-entry.mjs';
import {POLICY391,SPAN391,SPECS391,createStudy391,stepStudy391,report391,qualified391} from '../lib/pullback-research-391.mjs';

export function priorSelection391(prior,phase,start){
 if(phase==='TRAIN'){if(prior)throw Error('TRAIN_MUST_NOT_READ_PRIOR');return null;}
 if(prior?.policy!==POLICY391||prior.phase!==(phase==='HOLDOUT'?'TRAIN':'HOLDOUT')||prior.complete!==true||
  prior.checked!==10080||prior.marketMissing!==0||prior.start+SPAN391!==start||prior.end!==start||prior.notTrade!==true||prior.ordersSent!==0||
  prior.automaticPromotion!==false||prior.marketProfitProven!==false||! /^[a-f0-9]{64}$/.test(prior.sourceSha256??''))throw Error('PREVIOUS_COMPLETE_PHASE_REQUIRED');
 const out={};
 for(const g of ['CRYPTO','METALS','FX','EQUITY'].flatMap(x=>['LONG','SHORT'].map(y=>x+'/'+y))){
  if(!Object.hasOwn(prior.selection??{},g))throw Error('SELECTION_MISSING');
  const k=prior.selection[g];
  if(k===null){out[g]=null;continue;}
  if(!Object.hasOwn(SPECS391,k)||k==='BREAKOUT_30'||!prior.groups?.[g]?.[k])throw Error('INVALID_SELECTION');
  if(phase==='HOLDOUT'&&!qualified391(prior.groups[g][k],100))throw Error('TRAIN_CANDIDATE_NOT_QUALIFIED');
  out[g]=phase==='FORWARD'&&(!prior.passed?.[g]||!qualified391(prior.groups[g][k],60))?null:k;
 }
 return out;
}
export async function replay391(batches,{start,phase,prior=null,groupOf=memoryGroup,session=sessionForMarket}){
 const selection=priorSelection391(prior,phase,start),state=createStudy391(start,phase,selection),hash=createHash('sha256');
 for await(const b of batches){
  stepStudy391(state,b,{groupOf,session,expectedSymbols:MEMORY_SYMBOLS});
  hash.update(JSON.stringify(b)+'\n');
 }
 if(!state.cycles)throw Error('NO_SOURCE');
 return {...report391(state),sourceSha256:hash.digest('hex'),priorSourceSha256:prior?.sourceSha256??null};
}
async function* localFiles(paths){
 for(const path of paths){
  const iter=createInterface({input:createReadStream(path),crlfDelay:Infinity});
  try{for await(const line of iter){if(!line.trim())continue;if(Buffer.byteLength(line)>12000000)throw Error('PRIVATE_LINE_LIMIT');yield JSON.parse(line);}}
  finally{iter.close();}
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const [phase,from,...args]=process.argv.slice(2),start=Date.parse(from);
  if(!['TRAIN','HOLDOUT','FORWARD'].includes(phase)||!Number.isSafeInteger(start)||start+SPAN391>Date.now()||args.length<1)throw Error('EXPLICIT_COMPLETE_PAST_WINDOW_REQUIRED');
  let prior=null;let paths=args;
  if(phase!=='TRAIN'){
   if(args[0]!=='--prior'||args.length<3)throw Error('PRIOR_REPORT_REQUIRED');
   const raw=await readFile(args[1],'utf8');if(raw.length>1000000)throw Error('REPORT_SIZE');prior=JSON.parse(raw);paths=args.slice(2);
  }
  console.log(JSON.stringify(await replay391(localFiles(paths),{phase,start,prior}),null,2));
 }catch(e){console.error('PULLBACK_391_REPLAY_FAILED');process.exitCode=1;/* no private data or paths in errors */}
}
