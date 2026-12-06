// On-demand forward observation of two frozen decision policies. No orders,
// phone notices, credentials, background jobs or storage side effects.
import {pressureBars,pressureSnapshot} from './pressure-research.mjs';
import {independentStructureSnapshot} from './independent-structure-study.mjs';
import {scoreMatchedHorizons,HORIZONS} from './matched-horizon-study.mjs';
const M=60000,HOST='https://api-contract.weex.com/capi/v3/market/klines';
export const BASE_ID='radar-5m-shadow-v1';
export const NEXT_ID='zigzag-flow-shadow-v1';
const dir=s=>s===1?'LONG':s===-1?'SHORT':null;
async function candles(symbol,limit,fetchImpl,clock){
 const r=await fetchImpl(HOST+'?symbol='+encodeURIComponent(symbol)+'&interval=1m&limit='+limit,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(7000)});
 if(!r.ok||Number(r.headers?.get?.('content-length')||0)>240000)throw Error('FEED');
 const body=await r.text();if(body.length>240000)throw Error('SIZE');
 const raw=JSON.parse(body);return pressureBars(Array.isArray(raw)?raw:raw?.data,clock());
}
export function freezeNext({symbol,anchor,observedAt,baseline,bars}){
 const common={symbol,anchor,observedAt,policyIds:{baseline:BASE_ID,candidate:NEXT_ID},ordersSent:0,phoneNotices:0,mode:'SHADOW'};
 if(!Number.isSafeInteger(anchor)||anchor%(5*M)||!Number.isSafeInteger(observedAt)||observedAt<anchor||observedAt-anchor>5*M)return {...common,state:'MISSING'};
 const history=bars.filter(b=>b.t<anchor).slice(-250),p=pressureSnapshot(history);
 const structure=independentStructureSnapshot(history,anchor,p);
 const oldKnown=baseline?.status==='ok'&&baseline.exchange==='WEEX'&&baseline.candleCloseTime===anchor&&baseline.filterDiagnostic?.stage!=='quote_unavailable';
 const newKnown=!!structure&&structure.flow!==null;
 const decisions={
  baseline:{state:oldKnown?'KNOWN':'MISSING',side:oldKnown&&['LONG','SHORT'].includes(baseline.direction)?baseline.direction:null},
  candidate:{state:newKnown?'KNOWN':'MISSING',side:newKnown?dir(structure.candidates.zigzag_flow):null}
 };
 return {...common,id:[NEXT_ID,symbol,anchor].join('|'),state:oldKnown&&newKnown?'FROZEN':'MISSING',decisions,
  entryDecisionAt:Math.ceil((observedAt+1)/M)*M,delays:[0,5,10,15],reference:structure?.price??null,
  context:structure?{zigzag:structure.zigzag,flow:structure.flow,ema:structure.ema}:null,
  caveat:'Candidate is a fixed ZigZag + closed taker-flow hypothesis, not full MEGA or confirmed entry. Archive before outcome. Baseline is current read-only RADAR decision, not an actual notification.'};
}
export async function handleNext(req,res,allowed,scanSymbol,{fetchImpl=fetch,clock=Date.now}={}){
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
 const symbol=req.query?.symbol;if(req.method!=='GET'||typeof symbol!=='string'||!allowed.includes(symbol))return res.status(400).json({error:'Unsupported request'});
 const start=clock();
 try{
  if(req.query.mode==='next-snapshot'){
   const anchor=Math.floor((start-1000)/(5*M))*5*M;
   const [baseline,bars]=await Promise.all([scanSymbol(symbol),candles(symbol,260,fetchImpl,clock)]);
   const snapshot=freezeNext({symbol,anchor,observedAt:clock(),baseline,bars});
   return res.status(snapshot.state==='FROZEN'?200:503).json(snapshot);
  }
  // Score only a separately archived timestamp/direction. Caller-supplied values
  // are not evidence of an original signal; verify against journal before use.
  const at=Number(req.query.at),side=req.query.side,delay=Number(req.query.delay??0);
  if(!Number.isSafeInteger(at)||at%M||at<=0||at>start||!['LONG','SHORT'].includes(side)||![0,5,10,15].includes(delay))
   return res.status(400).json({error:'Invalid frozen decision reference'});
  const decision=at+delay*M;
  if(start<decision+241*M+1000)return res.status(200).json({state:'PENDING',symbol,at,delay,side});
  const bars=await candles(symbol,1000,fetchImpl,clock);
  const score=scoreMatchedHorizons({at:decision,sign:side==='LONG'?1:-1,bars,now:clock()-1000});
  return res.status(200).json({symbol,at,delay,side,...score,costProxyBps:26,fundingIncluded:false,horizonsRequested:HORIZONS,notTrade:true,callerReferenceOnly:true});
 }catch{return res.status(503).json({state:'MISSING',symbol,ordersSent:0,phoneNotices:0})}
}
