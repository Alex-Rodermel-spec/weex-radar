// Read-only parity of adjacent persisted #367 profile checkpoints.
import {isDeepStrictEqual} from 'node:util';
import {stepMarketProfiles,PROFILE_POLICY} from './market-profiles-367.mjs';
const M=60000;
export function checkProfileBatch(b){
 if(b?.policy!=='market-memory-v1'||!Number.isSafeInteger(b.slot)||b.slot%M!==0||!Array.isArray(b.rows)||new Set(b.rows.map(r=>r.symbol)).size!==b.rows.length)throw Error('INVALID_BATCH');
 const p=b.marketProfiles;
 if(p?.policy!==PROFILE_POLICY||p.state==='INCOMPLETE'||!Array.isArray(p.pending)||!Number.isSafeInteger(p.slot)||p.slot>b.slot||!Number.isSafeInteger(p.cycles))throw Error('PROFILE_CHECKPOINT_UNAVAILABLE');
 return p;
}
export function replayPair(previous,current){
 const prior=checkProfileBatch(previous),actual=checkProfileBatch(current);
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

export function profileReplayEvidence(previous,current){
 const flags={notTrade:true,ordersSent:0,automaticPromotion:false,changesPortfolio:false};
 if(!previous||!current)return {state:'SOURCE_UNAVAILABLE',...flags};
 try{return {...replayPair(previous,current),...flags};}catch(e){const reason=String(e?.message??'').split(' ')[0];return {state:'UNVERIFIED',reason:/^[A-Z_]+$/.test(reason)?reason:'REPLAY_ERROR',slot:current.slot,...flags};}
}
