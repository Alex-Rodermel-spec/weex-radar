// One-shot isolated integration smoke test. Never uses the owner's topic.
// No trading, cron, production signal or account API calls.
import {randomBytes} from 'node:crypto';
import {put,get} from '@vercel/blob';
export const TEST_RUN='20261208-btc-01';
const prefix='bingx/research/e2e/'+TEST_RUN+'/';
const opts={access:'private',allowOverwrite:false,addRandomSuffix:false,contentType:'application/json'};
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
async function readRecord(path,read){
 const b=await read(path,{access:'private'});
 if(!b?.stream)throw Error('JOURNAL_READ_MISSING');
 return JSON.parse(await new Response(b.stream).text());
}
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export async function isolatedE2E({calculate,env=process.env,clock=Date.now,write=put,read=get,fetchImpl=fetch}){
 const base={runId:TEST_RUN,exchange:'BingX',testOnly:true,marketAlert:false,phoneVerified:false,ownerTopicUsed:false,ordersSent:0};
 if(env.VERCEL_ENV!=='preview'||env.VERCEL_GIT_COMMIT_REF!=='research/bingx-market-adapter-20261208'||clock()>Date.parse('2026-12-09T00:00:00Z'))return {...base,state:'BLOCKED_PREVIEW_GUARD'};
 // Atomic claim: at most one POST per test run even if an HTTP response is lost.
 try{await write(prefix+'claim.json',JSON.stringify({runId:TEST_RUN,at:clock()}),opts);}
 catch(e){
  try{const receipt=await readRecord(prefix+'receipt.json',read);return {...receipt,reused:true,receiptVerified:true};}
  catch{return {...base,state:'CLAIM_FAILED_OR_ALREADY_STARTED',relayAttempted:false,retryAllowed:false};}
 }
 let journal=null,receipt=null;
 try{
  const c=await calculate();
  if(!c?.evidence?.five?.closeTime||c.evidence.five.closeTime>clock()||c.evidence.five.closeTime%300000||clock()-c.evidence.five.closeTime>=302000||!c.forecast?.available)throw Error('CLOSED_DATA_UNAVAILABLE');
  journal={...base,state:'CALCULATED',observedAt:c.observedAt,symbol:'BTCUSDT',data:c.evidence,decision:c.radar.direction??'NO_SIGNAL',stage:c.radar.stage,reason:c.radar.reason,forecast:c.forecast.direction,timer:c.timer?.state,flow:c.flow.closedTakerVolume};
  await write(prefix+'decision.json',JSON.stringify(journal),opts);
  const proof=await readRecord(prefix+'decision.json',read);
  if(!equal(proof,journal))throw Error('JOURNAL_READBACK_MISMATCH');
 }catch(e){return {...base,state:'DATA_OR_JOURNAL_FAILED',error:String(e.message||e).replace(/https?:\/\/\S+/g,'[redacted]').slice(0,100),relayAttempted:false};}
 const topic='wr-'+randomBytes(16).toString('hex');
 const message='TEST ONLY — NOT A MARKET SIGNAL. BingX BTC-USDT closed 5m '+new Date(journal.data.five.closeTime).toISOString()+'; computed decision: '+journal.decision+'; journal: '+TEST_RUN+'. No orders.';
 try{
  const r=await fetchImpl('https://ntfy.sh/',{method:'POST',redirect:'error',signal:AbortSignal.timeout(5500),headers:{'Content-Type':'application/json'},body:JSON.stringify({topic,title:'BINGX TEST — NOT A TRADING SIGNAL',message,priority:2})});
  const httpStatus=r.status;
  if(!r.ok){receipt={...base,state:'RELAY_REJECTED',httpStatus,journalVerified:true,journal,relayAttempted:true,relayAccepted:false};}
  else{
   let body=null;try{body=await r.json();}catch{}
   const verified=body?.event==='message'&&body.topic===topic&&body.message===message&&validId(body.id);
   receipt={...base,state:verified?'RELAY_ACCEPTED':'RELAY_RESPONSE_UNVERIFIED',httpStatus,ntfyId:verified?body.id:null,ntfyTime:verified?body.time:null,journalVerified:true,journal,relayAttempted:true,relayAccepted:verified};
  }
 }catch{receipt={...base,state:'RELAY_OUTCOME_UNKNOWN',journalVerified:true,journal,relayAttempted:true,relayAccepted:null,retryAllowed:false};}
 try{
  await write(prefix+'receipt.json',JSON.stringify(receipt),opts);
  const proof=await readRecord(prefix+'receipt.json',read);
  if(!equal(proof,receipt))throw Error('RECEIPT_READBACK_MISMATCH');
  return {...receipt,receiptVerified:true};
 }catch{return {...receipt,receiptVerified:false};}
}
