// The exact original private reader, isolated from the scanner and exchange code.
import {get} from '@vercel/blob';
import {HISTORICAL_MEMORY_SYMBOLS} from '../memory-universe.mjs';
import {decodeCheckpoint376,MAX_WIRE_376} from './checkpoint-storage-376.mjs';
export const batchPath=slot=>'market-memory/v1/'+new Date(slot).toISOString().slice(0,16).replace(/:/g,'-')+'.json';
export async function probeBatch409(slot,read=get,{useCache}={}){
 try{
  const blob=await read(batchPath(slot),{access:'private',...(useCache===false?{useCache:false}:{})});
  if(blob===null)return {state:'ABSENT'};
  if(!blob?.stream)return {state:'UNAVAILABLE'};
  const raw=await new Response(blob.stream).text();if(raw.length>MAX_WIRE_376)return {state:'INVALID'};
  const x=decodeCheckpoint376(raw);
  return x?.slot===slot&&x.policy==='market-memory-v1'&&Array.isArray(x.rows)&&x.rows.length<=HISTORICAL_MEMORY_SYMBOLS.length&&x.rows.every(r=>HISTORICAL_MEMORY_SYMBOLS.includes(r?.symbol))&&new Set(x.rows.map(r=>r.symbol)).size===x.rows.length?{state:'VALID',batch:x}:{state:'INVALID'};
 }catch(e){return e?.name==='BlobNotFoundError'?{state:'ABSENT'}:{state:'UNAVAILABLE'};}
}
export async function readBatch(slot,read=get){return (await probeBatch409(slot,read)).batch??null;}


