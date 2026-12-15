// Offline parity audit of saved private market-memory batches. No network,
// credentials, active settings, portfolio writes, or reconstructed order books.
import {createReadStream} from 'node:fs';
import {createInterface} from 'node:readline';
import {isDeepStrictEqual} from 'node:util';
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
async function* readBatches(path){
 const reader=createInterface({input:createReadStream(path),crlfDelay:Infinity});
 for await(const line of reader){if(line.trim())yield JSON.parse(line);}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(!process.argv[2])throw Error('Usage: node scripts/weex-profile-replay-367.mjs private-batches.jsonl');
 console.log(JSON.stringify(await auditBatches(readBatches(process.argv[2])),null,2));
}
