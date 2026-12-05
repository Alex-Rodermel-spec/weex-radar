// Paper-only automatic 5-coin journal using private Vercel Blob.
// Never calls an authenticated WEEX trade endpoint. No ntfy or real orders.
import {stepMarketStudy,summarizeMarketStudy,marketSetupsDue} from './mega-market-study.mjs';
import {get,put,del} from '@vercel/blob';
import {evaluateV110PaperTrades} from './v110-paper-trade-learning.mjs';
import {stepPrecisionAb,precisionAbDueSymbols,summarizePrecisionAb}
 from './v110-precision-ab.mjs';
import {PAPER_POLICY,validPaperPortfolio,
 stepPaperPortfolio,publicPaperStatus} from './paper-trading.mjs';

const STATE='paper-15eur-five/v1/portfolio.json';
const LOCK='paper-15eur-five/v1/cron.lock';
const staleLockMs=150_000;
const isConflict=e=>/exist|already|conflict|409/i.test(String(e?.message||e));
const readJson=async path=>{
 const blob=await get(path,{access:'private'});
 if(!blob?.stream)return null;
 return JSON.parse(await new Response(blob.stream).text());
};
export async function readPaperPortfolio(){
 const data=await readJson(STATE);
 if(data!==null&&!validPaperPortfolio(data))throw Error('PAPER_SAVED_STATE_INVALID');
 return data;
}
export async function paperTradingStatus(){
 const state=await readPaperPortfolio();
 return {enabled:process.env.WEEX_PAPER_TRADING_DISABLED!=='true',
  ...publicPaperStatus(state),
  tradeLearning:evaluateV110PaperTrades(state),
  precisionAb:summarizePrecisionAb(state?.precisionAb),marketEntryStudy:summarizeMarketStudy(state?.marketEntryStudy)};
}
async function acquirePaperLock(now){
 try{
  await put(LOCK,JSON.stringify({createdAt:now}),{
   access:'private',allowOverwrite:false,addRandomSuffix:false,
   contentType:'application/json'
  });
  return true;
 }catch(e){
  if(!isConflict(e))throw e;
  // Only a timed-out worker can leave a lock this old: the cron function
  // itself has a 60s server timeout. Never forcibly cancel a fresh run.
  let lock;
  try{lock=await readJson(LOCK)}catch{return false;}
  if(!lock||!Number.isFinite(lock.createdAt)||now-lock.createdAt<=staleLockMs)
   return false;
  try{
   await del(LOCK);
   await put(LOCK,JSON.stringify({createdAt:now}),{
    access:'private',allowOverwrite:false,addRandomSuffix:false,
    contentType:'application/json'
   });
   return true;
  }catch(e2){if(isConflict(e2))return false;throw e2;}
 }
}
async function collectQuotes(symbols,quoteReader){
 const quotes={};let cursor=0,failed=0;
 async function worker(){
  while(cursor<symbols.length){
   const symbol=symbols[cursor++];
   try{quotes[symbol]=await quoteReader(symbol)}
   catch{failed++;}
  }
 }
 await Promise.all(Array.from({length:Math.min(3,symbols.length)},()=>worker()));
 return {quotes,failed};
}
export async function runPaperTrading({
 confirmed=[],baselineCandidates=[],marketSetups=[],marketBars=null,quoteReader,now=Date.now()
}={}){
 const base={mode:'PAPER_ONLY',ordersSent:0,realOrders:false,
  maxPositions:PAPER_POLICY.maxPositions,marginEur:PAPER_POLICY.marginEur,
  leverage:PAPER_POLICY.leverage};
 if(process.env.WEEX_PAPER_TRADING_DISABLED==='true')
  return {...base,enabled:false,reason:'OWNER_KILL_SWITCH'};
 if(!Array.isArray(confirmed)||!Array.isArray(baselineCandidates)||
  baselineCandidates.length>32||!Array.isArray(marketSetups)||marketSetups.length>32||typeof quoteReader!=='function')
  throw Error('PAPER_INVALID_CRON_INPUT');
 // Most minutes have no fresh confirmed signal. Do not create a new
 // blob/lock or spend extra quote requests while no simulated position exists.
 const before=await readPaperPortfolio();
 if(!before?.active?.length&&!confirmed.length&&
  !baselineCandidates.length&&!before?.precisionAb?.pending?.length&&!marketSetups.length&&!before?.marketEntryStudy?.pending?.length)
  return {...base,enabled:true,opened:0,closed:0,active:0,
   realizedNetEur:before?.realizedNetEur||0};
 if(!(await acquirePaperLock(now)))
  return {...base,enabled:true,lockBusy:true,opened:0,closed:0,
   active:before?.active.length??0,
   precisionAb:summarizePrecisionAb(before?.precisionAb)};
 try{
  // Load again inside lock so a competing run cannot overwrite recent entries.
  const state=await readPaperPortfolio();
  const active=state?.active||[];
  const allowed=new Set(PAPER_POLICY.allowedCrypto);
  const candidates=confirmed.filter(x=>x?.exchange==='WEEX'&&allowed.has(x?.symbol));
  // Reuse the SAME existing private paper cron. Only a matured 5/15m
  // precision A/B observation may request an additional public quote.
  // Open PAPER positions keep first priority, no account API or new cron.
  const abDue=precisionAbDueSymbols(state?.precisionAb,now);
  const dueMarketSetups=marketSetupsDue(state?.marketEntryStudy,marketSetups,now);
  const symbols=[...new Set([...active.map(x=>x.symbol),
   ...abDue,...candidates.slice(0,10).map(x=>x.symbol),...dueMarketSetups.slice(0,2).map(x=>x.symbol)])].slice(0,10);
  const received=await collectQuotes(symbols,quoteReader);
  const {portfolio,metrics}=stepPaperPortfolio(state,candidates,received.quotes,now);
  // Frozen old vs strict gate candidates share one entry reference. This
  // observational journal NEVER changes open/closed PAPER positions.
  const precisionAb=stepPrecisionAb(state?.precisionAb,
   baselineCandidates,received.quotes,now);
  portfolio.precisionAb=precisionAb;
  const marketStudy=stepMarketStudy(state?.marketEntryStudy,dueMarketSetups,received.quotes,marketBars,Date.now());
  portfolio.marketEntryStudy=marketStudy.state;
  const marketChanged=JSON.stringify(state?.marketEntryStudy??null)!==JSON.stringify(marketStudy.state);
  const abChanged=JSON.stringify(state?.precisionAb??null)!==
   JSON.stringify(precisionAb);
  // Save event changes and one low-frequency operational heartbeat.
  if(!state||metrics.opened||metrics.closed||abChanged||marketChanged||
   !state.lastCycleAt||now-state.lastCycleAt>=5*60_000){
   await put(STATE,JSON.stringify(portfolio),{
    access:'private',allowOverwrite:true,addRandomSuffix:false,
    contentType:'application/json'
   });
  }
  return {...base,enabled:true,...metrics,quoteFailures:received.failed,
   precisionAb:summarizePrecisionAb(precisionAb),marketEntryStudy:marketStudy.summary,marketNotices:marketStudy.notices};
 }finally{
  try{await del(LOCK)}catch{/* A stale lock fails closed until expiry */ }
 }
}
