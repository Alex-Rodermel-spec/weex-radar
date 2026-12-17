import {readBatch,memoryEnabled} from './market-memory.mjs';
import {readJournal} from './journal-route.mjs';
import {instrumentRanking394} from './instrument-ranking-394.mjs';
const M=60000;
export async function readInstrumentRanking394({now=Date.now(),env=process.env,read=readBatch,journalRead=readJournal}={}){
 async function latest(){
  if(!memoryEnabled(env,now))return null;
  const slot=Math.floor(now/M)*M;
  for(let i=1;i<=4;i++){const b=await read(slot-i*M);if(b)return b;}
  return null;
 }
 const [batch,journal]=await Promise.allSettled([latest(),journalRead(now)]);
 return instrumentRanking394({now,batch:batch.status==='fulfilled'?batch.value:null,journal:journal.status==='fulfilled'?journal.value:null});
}
export async function handleInstrumentRanking394(req,res){
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Cache-Control','private, no-store');
 if(req.method!=='GET')return res.status(405).json({state:'METHOD_NOT_ALLOWED'});
 try {const x=await readInstrumentRanking394();return res.status(x.state==='UNAVAILABLE'?503:200).json(x);}
 catch{return res.status(503).json({state:'UNAVAILABLE',notTrade:true,ordersSent:0});}
}
