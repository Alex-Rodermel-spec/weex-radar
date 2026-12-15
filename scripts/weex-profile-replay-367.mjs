// Offline parity audit of saved private market-memory batches. No network,
// credentials, active settings, portfolio writes, or reconstructed order books.
import {createReadStream} from 'node:fs';
import {createInterface} from 'node:readline';
import {isDeepStrictEqual} from 'node:util';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {stepMarketProfiles,PROFILE_POLICY} from '../lib/market-profiles-367.mjs';
const M=60000;
function check(b){
 if(b?.policy!=='market-memory-v1'||!Number.isSafeInteger(b.slot)||b.slot%M!==0||!Array.isArray(b.rows)||new Set(b.rows.map(r=>r.symbol)).size!==b.rows.length)throw Error('INVALID_BATCH');
 const p=b.marketProfiles;
 if(p?.policy!==PROFILE_POLICY||p.state==='INCOMPLETE'||!Array.isArray(p.pending)||!Number.isSafeInteger(p.slot)||p.slot>b.slot||!Number.isSafeInteger(p.cycles))throw Error('PROFILE_CHECKPOINT_UNAVAILABLE');
 return p;
}
export function replayPair(previous,current){
 const prior=check(previous),actual=check(current);
 if(current.slot!==previous.slot+M)throw Error('NONCONTIGUOUS_BATCH');
 if(actual.slot!==current.slot){
  if(!isDeepStrictEqual(prior,actual))throw Error('UNEXPLAINED_CARRY');
  return {state:'CARRIED_NOT_EXECUTED',slot:current.slot};
 }
 const now=current.canonicalDecision?.observedAt;
 if(current.canonicalDecision?.slot!==current.slot||!Number.isSafeInteger(now)||now<current.slot||now>=current.slot+M)throw Error('OBSERVATION_TIME_UNAVAILABLE');
 if(current.canonicalTiming?.slot!==current.slot||!Array.isArray(current.canonicalTiming.pending))throw Error('CANONICAL_INPUT_UNAVAILABLE');
 const replay=stepMarketProfiles(prior,current.canonicalTiming,current.rows,current.slot,now);
 if(!isDeepStrictEqual(replay,actual))throw Error('PROFILE_REPLAY_MISMATCH '+current.slot);
 return {state:'EXACT_STATE_MATCH',slot:current.slot};
}
export async function auditBatches(batches){
 let previous=null,checked=0,carried=0,firstSlot=null,lastSlot=null;
 for await(const b of batches){
  check(b);
  if(previous){
   const r=replayPair(previous,b);
   if(r.state==='EXACT_STATE_MATCH')checked++;else carried++;
  }else firstSlot=b.slot;
  previous=b;lastSlot=b.slot;
 }
 if(!checked)throw Error('NO_EXECUTED_PAIR');
 return {policy:'profile-replay-parity-367-v1',state:carried?'PARTIAL_PARITY':'EXACT_PARITY',firstSlot,lastSlot,checked,carried,notTrade:true,ordersSent:0,automaticPromotion:false,portfolioVerified:false,actualCostsVerified:false,optunaConnected:false,notes:'Replays existing #367 state from a saved seed; not an independent profitability test or a proof of historical source completeness.'};
}
export async function* readBatches(path){
 const reader=createInterface({input:createReadStream(path),crlfDelay:Infinity});
 for await(const line of reader){if(line.trim())yield JSON.parse(line);}
}
const DAY=1440*M,SPAN=7*DAY;
const completeCoverage=z=>z.expected>0&&z.paired/z.expected>=.95&&z.missing/z.expected<=.05;
export function screenEconomics(g){
 const a=g.ATR_COST;
 if(!a||a.measured<100||a.days.length<3||!completeCoverage(a))return 'INSUFFICIENT_SAMPLE';
 // Relative benefit is only a screen, never a profit claim. A longer horizon
 // may improve the absolute result, so do not require net>0 at this stage.
 return a.pairedNet>0&&a.pairedStress>0?'HORIZON_RESEARCH':'NO_COST_ADVANTAGE';
}
export async function focusedTrain(batches,mode){
 let previous=null,state=null,first=null,last=null,checked=0;const digest=createHash('sha256');
 for await(const b of batches){
  const actual=check(b);
  if(first===null){
   first=b.slot;
   if(actual.since!==first||actual.slot!==first||actual.cycles!==1||actual.missingCycles!==0)throw Error('REQUIRE_ORIGINAL_PROFILE_SEED');
   if(!Number.isSafeInteger(b.canonicalDecision?.observedAt)||b.canonicalDecision?.slot!==first||b.canonicalTiming?.slot!==first)throw Error('SEED_INPUT_MISSING');
   if(!isDeepStrictEqual(stepMarketProfiles(null,b.canonicalTiming,b.rows,first,b.canonicalDecision.observedAt),actual))throw Error('SEED_MISMATCH');
  }else if(replayPair(previous,b).state!=='EXACT_STATE_MATCH')throw Error('CARRIED_BATCH_NOT_TRAINABLE');
  if(b.slot>=first+SPAN)throw Error('HOLDOUT_IN_TRAIN_INPUT');
  if(actual.inputMissing!==0||actual.missingCycles!==0||actual.capacityRefused!==0)throw Error('INCOMPLETE_PRODUCTION_SOURCE');
  state=stepMarketProfiles(state,b.canonicalTiming,b.rows,b.slot,b.canonicalDecision.observedAt,mode);
  digest.update(JSON.stringify(b)+'\n');previous=b;last=b.slot;checked++;
 }
 if(!state||checked<2)throw Error('NO_TRAIN_SOURCE');
 const complete=last===first+SPAN-M&&state.pending.length===0&&state.capacityRefused===0&&state.inputMissing===0&&state.missingCycles===0;
 return {policy:'profile-focused-train-368-v1',phase:'TRAIN',mode,first,last,checked,sourceSha256:digest.digest('hex'),complete,pending:state.pending.length,capacityRefused:state.capacityRefused,groups:state.cohorts.TRAIN,notTrade:true,ordersSent:0,automaticPromotion:false};
}
export async function runFocusedTrain(path){
 const first=await focusedTrain(readBatches(path),'ECONOMICS');
 const screen=Object.fromEntries(Object.entries(first.groups).map(([k,g])=>[k,first.complete?screenEconomics(g):'COLLECTING']));
 const selected=Object.keys(screen).filter(k=>screen[k]==='HORIZON_RESEARCH');
 let horizons=null;
 if(selected.length){
  const second=await focusedTrain(readBatches(path),'HORIZON');
  if(second.sourceSha256!==first.sourceSha256||!second.complete)throw Error('HORIZON_SOURCE_MISMATCH');
  // Both modes must present the same denominator and settled base/ATR statistics.
  for(const key of selected)for(const arm of ['BASE_30','ATR_COST'])if(!isDeepStrictEqual(first.groups[key][arm],second.groups[key][arm]))throw Error('PAIRED_UNIVERSE_MISMATCH');
  horizons=Object.fromEntries(selected.map(k=>[k,second.groups[k]]));
 }
 return {...first,screen,horizons,portfolioVerified:false,actualCostsVerified:false,holdoutExposed:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(!process.argv[2])throw Error('Usage: node scripts/weex-profile-replay-367.mjs private-batches.jsonl [--train]');
 console.log(JSON.stringify(await (process.argv.includes('--train')?runFocusedTrain(process.argv[2]):auditBatches(readBatches(process.argv[2]))),null,2));
}
