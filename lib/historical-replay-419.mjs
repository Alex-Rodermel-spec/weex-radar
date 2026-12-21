// #419 finite, private, closed-ledger replay. No exchange requests, live promotion or orders.
// Reuses #375/#395/#402/#414 engines. A fixed immutable checkpoint is the only source.
import {get,put} from '@vercel/blob';
import {readFile} from 'node:fs/promises';
import {readBatch} from './private-memory-reader-385.mjs';
import {ledger372} from './financial-reporting-372.mjs';
import {MEMORY_SYMBOLS} from '../memory-universe.mjs';
import {marketBars,replayFixedExit419,replayJoint402,replayQuality414,EXIT_ARMS395,JOINT_ARMS402,QUALITY_ARMS414} from './closed-exit-replay-375.mjs';
const M=60000,H=60*M,STEP=180*M,BLOCK=6*H;
export const SOURCE419=1797883500000,EXPECTED419=404,MAX_READS419=180,MAX_BYTES419=900000000;
const ROOT='market-memory/research-419/',CONTROL=ROOT+'control.json',POLICY='historical-replay-419-v1';
const MAX_STATE=2500000,DEADLINE=SOURCE419+24*H;
const FLAGS={notTrade:true,ordersSent:0,automaticPromotion:false,changesPortfolio:false,fundingVerified:false,actualFillsVerified:false,actualCostsVerified:false,independentValidation:false};
const ARMS={exit:EXIT_ARMS395,joint:Object.keys(JOINT_ARMS402),quality:Object.keys(QUALITY_ARMS414)};
const KEY=['LONG','SHORT',...MEMORY_SYMBOLS.flatMap(s=>['LONG','SHORT'].map(d=>s+'/'+d))];
const blank=(n)=>Array(n).fill(0);
const cell=()=>({expected:0,matched:{exit:0,joint:0,quality:0},exit:ARMS.exit.map(()=>blank(8)),joint:ARMS.joint.map(()=>blank(6)),quality:ARMS.quality.map(()=>blank(6))});
const round=x=>Number(x.toFixed(8));
const add=(a,b)=>{for(let i=0;i<a.length;i++)a[i]+=b[i];};
const keys=t=>[t.direction,t.symbol+'/'+t.direction];
const family=(r,arm)=>{const a=r.out[arm],b=r.out.BASE_30;return [1,Number(a.admitted),a.net,a.stress,b.net,b.stress];};
const inc=(x,k)=>x[k]=(x[k]??0)+1;
const options={access:'private',addRandomSuffix:false,contentType:'application/json'};
async function json(path,read){
 const v=await read(path,{access:'private',useCache:false});
 if(v===null)return null;
 if(!v?.stream)throw Error('READ_UNAVAILABLE');
 const raw=await new Response(v.stream).text();if(Buffer.byteLength(raw)>MAX_STATE)throw Error('SIZE');
 return JSON.parse(raw);
}
export async function readHistorical419(read=get){
 const s=await json(CONTROL,read);
 if(s!==null&&(s.policy!==POLICY||s.sourceSlot!==SOURCE419||s.ordersSent!==0||s.automaticPromotion!==false||!Array.isArray(s.trades)||s.trades.length!==EXPECTED419||!Number.isSafeInteger(s.index)||!Number.isSafeInteger(s.reads)||s.reads>MAX_READS419))throw Error('INVALID_CONTROL');
 return s;
}
async function save(s,write,overwrite=true){
 const raw=JSON.stringify(s);if(Buffer.byteLength(raw)>MAX_STATE)throw Error('SIZE');
 await write(CONTROL,raw,{...options,allowOverwrite:overwrite});return s;
}
async function lock(path,now,write){try{await write(path,JSON.stringify({at:now,sourceSlot:SOURCE419,...FLAGS}),{...options,allowOverwrite:false});return true;}catch{return false;}}
export function blocks419(trades){
 const out=new Map();for(const t of trades){const k=Math.floor(t.entryAt/BLOCK)*BLOCK;(out.get(k)??(out.set(k,[]),out.get(k))).push(t);}
 return [...out.entries()].sort((a,b)=>a[0]-b[0]).map(x=>x[1]);
}
export function archiveSlots419(trades){
 const start=Math.floor(Math.min(...trades.map(t=>t.entryAt))/M)*M,last=Math.max(...trades.map(t=>t.entryAt))+240*M;
 const slots=[start];while(slots.at(-1)+STEP<last)slots.push(slots.at(-1)+STEP);if(slots.at(-1)<last)slots.push(last);
 return slots;
}
export function initialize419(batch,now){
 const l=ledger372(batch?.unifiedPilot);
 if(batch?.slot!==SOURCE419||l?.asOf!==SOURCE419||l.records.length!==EXPECTED419)return null;
 const trades=batch.unifiedPilot.history.map(t=>Object.fromEntries(['id','symbol','direction','arm','executionPolicy397','entryAt','exitAt','entryPrice','exitPrice','plannedLevel','plannedEntryAt','observedAt','stop','target','notional','plannedRisk','costBps','netBeforeFunding','reason'].filter(k=>t[k]!==undefined).map(k=>[k,t[k]]))).sort((a,b)=>a.entryAt-b.entryAt||a.id.localeCompare(b.id));
 const cut=trades[Math.floor(trades.length*.65)].entryAt;
 return {...FLAGS,policy:POLICY,sourceSlot:SOURCE419,sourceSha256:l.sourceSha256,sourceBalance:l.balance,createdAt:now,at:now,cut,index:0,reads:1,processed:0,matched:{exit:0,joint:0,quality:0},reasons:{exit:{},joint:{},quality:{}},trades,matrix:{},groups:blocks419(trades).length,state:'RUNNING'};
}
export function accumulate419(s,trades,batches){
 const maps=new Map();
 for(const t of trades){
  const phase=t.entryAt+240*M<=s.cut?'train':t.entryAt>=s.cut?'holdout':'embargo';
  const cells=keys(t).flatMap(k=>['all',phase].map(p=>s.matrix[k+'/'+p]??=cell()));
  cells.forEach(c=>c.expected++);s.processed++;
  if(!maps.has(t.symbol))maps.set(t.symbol,marketBars(batches,t.symbol));
  const map=maps.get(t.symbol);
  const a=replayFixedExit419(t,map),j=replayJoint402(t,map),q=replayQuality414(t,map);
  for(const [k,r] of Object.entries({exit:a,joint:j,quality:q})){
   if(r.state!=='MEASURED'){inc(s.reasons[k],r.state);continue;}
   s.matched[k]++;
   for(const c of cells){c.matched[k]++;ARMS[k].forEach((id,i)=>add(c[k][i],k==='exit'?r.totals[i]:family(r,id)));}
  }
 }
 return s;
}
export function publicHistorical419(s,full=false){
 if(!s)return {...FLAGS,policy:POLICY,state:'AWAITING_FIRST_CRON',sourceSlot:SOURCE419,expected:EXPECTED419};
 const base={...FLAGS,policy:POLICY,state:s.state,sourceSlot:SOURCE419,sourceSha256:s.sourceSha256,sourceBalance:s.sourceBalance,at:s.at,expected:EXPECTED419,processed:s.processed,matched:s.matched,missing:Object.fromEntries(Object.keys(s.matched).map(k=>[k,s.processed-s.matched[k]])),groups:s.groups,completedGroups:s.index,reads:s.reads,maxReads:MAX_READS419,maxArchiveWireBytes:MAX_BYTES419,cut:s.cut,reasons:s.reasons,optuna:s.optuna?{state:s.optuna.state,at:s.optuna.at,version:s.optuna.version??null}:null,limitations:'Closed-fill-selected sample. Exact H30 control parity. Historical TRAIN/holdout separated by 240m embargo; funding, actual fills, fees and independent portfolio not verified. TP_SL_ONLY censored at 240m, never treated as zero profit.'};
 if(!full)return base;
 return {...base,arms:ARMS,exitFields:['closed','censored','unavailable','net','stress','pairedBaseline','wins','censoredMark'],entryFields:['opportunities','admitted','net','stress','baseline','baselineStress'],matrix:Object.fromEntries(KEY.flatMap(k=>['all','train','holdout','embargo'].map(p=>[k+'/'+p,s.matrix[k+'/'+p]??cell()]))),optunaResult:s.optuna?.result??null};
}
// Existing Python grid input; no censored/missing exits are silently treated as skipped trades.
export function optunaInput419(s,k){
 const armList=ARMS[k];
 const part=(key,p)=>{
  const c=s.matrix[key+'/'+p]??cell(),base=c.exit[0];
  return {expected:c.expected,measured:c.matched[k],arms:Object.fromEntries(armList.map((id,i)=>{
   const a=c[k][i],v=k==='exit'?[a[0],a[0],a[3],a[4],a[5],base[4]]:a;
   return [id,Object.fromEntries(['opportunities','admitted','net','stress','baseline','baselineStress'].map((f,n)=>[f,round(v[n])]))];
  }))};
 };
 const scope=key=>{const a=part(key,'train'),b=part(key,'holdout'),all=part(key,'all');return {train:a.arms,holdout:b.arms,trainExpected:a.expected,holdoutExpected:b.expected,trainMeasured:a.measured,holdoutMeasured:b.measured,ledgerTrades:all.expected,eligible:all.measured};};
 return {...FLAGS,policy:POLICY,family:k,journal:EXPECTED419,eligible:s.matched[k],requests:s.reads,reasons:s.reasons[k],cut:s.cut,groups:Object.fromEntries(KEY.slice(0,2).map(key=>[key,scope(key)])),byInstrumentDirection:Object.fromEntries(KEY.slice(2).map(key=>[key,scope(key)]))};
}
// ASTRA receives only frozen TRAIN rows, never the chronological validation set.
export function astraEvidence419(s){
 if(!s?.processed)return null;
 const byDirection={};
 for(const d of KEY.slice(0,2)){
  byDirection[d]={};
  for(const k of Object.keys(ARMS)){
   const a=optunaInput419(s,k).groups[d],b=a.train.BASE_30;
   const top=Object.entries(a.train).filter(([id,v])=>id!=='BASE_30'&&v.opportunities===b.opportunities&&v.opportunities>=20&&v.admitted>=Math.max(10,.2*v.opportunities)).sort((x,y)=>y[1].stress-x[1].stress||x[0].localeCompare(y[0])).slice(0,2);
   byDirection[d][k]={n:a.trainMeasured,expected:a.trainExpected,baseStress:round(b.stress),top:top.map(([id,v])=>[id,v.admitted,round(v.net),round(v.stress)])};
  }
 }
 return {sourceSlot:SOURCE419,processed:s.processed,scope:'RETROSPECTIVE_TRAIN_CLOSED_FILL_ONLY_NO_NOMINATION',byDirection};
}
// One bounded Optuna process, no private blob token, no exchange network,
// no additional scheduler. No retries after an immutable attempt.
async function optimize(s,now,write,sdk){
 const path=ROOT+'optuna-attempt.json';
 if(!await lock(path,now,write))return null;
 let box;
 try{
  const SDK=sdk??(await import('@vercel/sandbox')).Sandbox;
  box=await SDK.create({name:'weex-historical-419',persistent:false,timeout:180000,resources:{vcpus:1},networkPolicy:{allow:{'pypi.org':[],'files.pythonhosted.org':[]}}});
  const cwd=box.cwd;
  if(typeof cwd!=='string'||!cwd.startsWith('/'))throw Error('CWD');
  const script=await readFile(new URL('../scripts/weex-optuna-preliminary-397.py',import.meta.url));
  await box.writeFiles([{path:'preliminary.py',content:script},{path:'input.json',content:Buffer.from(JSON.stringify(Object.fromEntries(Object.keys(ARMS).map(k=>[k,optunaInput419(s,k)]))))}]);
  const install=await box.runCommand({cmd:'python3',args:['-m','pip','install','--disable-pip-version-check','--target',cwd+'/optuna-lib','optuna==4.6.0'],cwd,timeoutMs:90000});
  if(install.exitCode!==0)throw Error('INSTALL');
  await box.update({networkPolicy:'deny-all'});
  const run=await box.runCommand({cmd:'python3',args:['-c','import json;from preliminary import recorded_entry_grid398;print(json.dumps({k:recorded_entry_grid398(v) for k,v in json.load(open("input.json")).items()}))'],cwd,env:{PYTHONPATH:cwd+'/optuna-lib'},timeoutMs:45000});
  if(run.exitCode!==0)throw Error('EXECUTION');
  const raw=await run.stdout();if(Buffer.byteLength(raw)>400000)throw Error('OUTPUT_SIZE');
  const result=JSON.parse(raw);
  if(!Object.keys(ARMS).every(k=>result[k]?.optuna==='4.6.0'&&result[k].ordersSent===0&&result[k].promotion===false&&result[k].independentValidation===false&&Object.keys(result[k].byInstrumentDirection??{}).length===60))throw Error('OUTPUT_INVALID');
  return {state:'HISTORICAL_SCREEN_ONLY',at:now,version:'4.6.0',result};
 }catch{return {state:'OPTUNA_ATTEMPT_BLOCKED',at:now};}
 finally{if(box)try{await box.stop();}catch{}}
}
export async function runHistorical419({now=Date.now(),env=process.env,read=get,write=put,privateRead=readBatch,sdk}={}){
 if(env.VERCEL_ENV!=='production'||env.WEEX_MEMORY_ENABLED!=='true'||env.WEEX_OPTUNA_CLOUD_ENABLED!=='true'||now>DEADLINE)return null;
 let s=await readHistorical419(read);
 if(!s){
  if(!await lock(ROOT+'source-attempt.json',now,write))return null;
  s=initialize419(await privateRead(SOURCE419),now);if(!s)return {...FLAGS,state:'SOURCE_UNAVAILABLE',sourceSlot:SOURCE419};
  await save(s,write,false);
 }
 if(s.state==='COMPLETE_DIAGNOSTIC'||s.state==='PARTIAL_DIAGNOSTIC'){
  if(!s.optuna&&s.matched.joint+s.matched.exit+s.matched.quality>0){
   const o=await optimize(s,now,write,sdk);if(o){s.optuna=o;s.at=now;await save(s,write);}else{const prior=await json(ROOT+'optuna-attempt.json',read).catch(()=>null);if(prior&&now-prior.at>10*M){s.optuna={state:'OPTUNA_ATTEMPT_WITHOUT_REPORT',at:now};await save(s,write);}}
  }
  if(!s.optuna&&s.matched.joint+s.matched.exit+s.matched.quality===0){s.optuna={state:'INSUFFICIENT_MATCHED_DATA',at:now};await save(s,write);}
  return publicHistorical419(s);
 }
 const blocks=blocks419(s.trades);
 // One block per five-minute cron. Each block has immutable claim and a finite read bound.
 const trades=blocks[s.index];
 if(!trades)return publicHistorical419(s);
 const slots=archiveSlots419(trades);
 if(slots.at(-1)>Math.floor(now/M)*M-M)return {...publicHistorical419(s),state:'WAITING_PATH_MATURITY'};
 const claim=ROOT+'block-'+s.index+'.json';
 if(!await lock(claim,now,write)){
  // A prior invocation might still be running. Never repeat an uncertain read budget.
  const prior=await json(claim,read).catch(()=>null);
  if(!prior||now-prior.at<10*M)return publicHistorical419(s);
  // A crashed claim may have consumed its entire allocation. Charge the worst case.
  s.reads=Math.min(MAX_READS419,s.reads+slots.length);accumulate419(s,trades,[]);
 }else{
  const batches=[];
  for(const slot of slots){
   if(s.reads>=MAX_READS419)break;
   s.reads++;const b=await privateRead(slot).catch(()=>null);if(b?.slot===slot)batches.push(b);
  }
  accumulate419(s,trades,batches);
 }
 s.index++;s.at=now;
 if(s.index===blocks.length)s.state=s.matched.exit===EXPECTED419&&s.matched.joint===EXPECTED419&&s.matched.quality===EXPECTED419?'COMPLETE_DIAGNOSTIC':'PARTIAL_DIAGNOSTIC';
 await save(s,write);
 return publicHistorical419(s);
}
