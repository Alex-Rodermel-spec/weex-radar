// Consume only persisted, prospectively validated timing calibration.
// Changes the observation checkpoint, NEVER a trading permission or direction.
import {validAutoState} from './mega-auto-calibration.mjs';
const DAY=86400000,TTL=20*60000;
export function observationDelay(state,source,direction,now){
 if(!validAutoState(state)||!['FORECAST','FOLLOWER'].includes(source)||!['LONG','SHORT'].includes(direction)||!Number.isSafeInteger(now))return 5;
 const slot=state.slots[source+'_'+direction],last=slot?.last;
 if(![5,10,15].includes(slot?.champion)||!last||!['PROMOTED','KEPT','REJECTED'].includes(last.status)||
  slot.generation<1||last.at>now||now-last.at>8*DAY||!slot.trial||slot.trial.baseline!==slot.champion)return 5;
 return slot.champion;
}
let cache=null,inflight=null;
export async function loadObservationCalibration({now=Date.now(),fetchImpl=fetch,read}={}){
 if(cache&&now>=cache.at&&now-cache.at<TTL)return cache.state;
 if(inflight)return inflight;
 const task=async()=>{
  try{
   const reader=read??(await import('./journal-route.mjs')).readJournal;
   const boundedFetch=(url,options={})=>fetchImpl(url,{...options,signal:AbortSignal.timeout(1000)});
   const result=await reader(now,boundedFetch);
   const state=validAutoState(result?.megaAutoState)?result.megaAutoState:null;
   cache={at:now,state};return state;
  }catch{cache={at:now,state:null};return null;}
 };
 inflight=task();try{return await inflight;}finally{inflight=null;}
}
