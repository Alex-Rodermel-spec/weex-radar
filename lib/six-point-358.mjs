// PAPER-only evidence and immutable private checkpoint copy. No trade or alert routes.
import {createHash} from 'node:crypto';
const M=60000,H=60*M,MAX=2000000;
const finite=Number.isFinite, n=x=>finite(x)?x:null;
const sum=(a,f)=>a.reduce((s,x)=>s+f(x),0);
const sources=['RADAR','FORECAST','FOLLOWER'];
const keys=['unifiedPilot','canonicalDecision','canonicalLifecycle','canonicalTiming','profitStudy','recoveryStudy','scannerEvidence','pilotArchive','pilotFunding','decisionDesk','dynamicDesk','leverageShadow','entryAudit','entryExitStudy','unifiedPolicy','costReference','independentReview','journalEvolution','megaPaper','autoTrial'];
const digest=x=>createHash('sha256').update(x).digest('hex');
export async function archivePaperCheckpoint(batch,slot,{read,write}){
 if(!Number.isSafeInteger(slot)||slot%H!==0||batch?.slot!==slot-M||batch?.unifiedPilot?.slot!==batch.slot||batch.unifiedPilot.state==='CHECKPOINT_LOST')return {state:'SOURCE_NOT_VERIFIED',slot};
 const payload=JSON.stringify({policy:'weex-paper-checkpoint-358-v1',slot:batch.slot,sections:Object.fromEntries(keys.map(k=>[k,batch[k]??null]))});
 const bytes=Buffer.byteLength(payload);
 if(bytes>MAX)return {state:'SIZE_LIMIT',slot,bytes};
 const path='market-memory/checkpoints-358/'+batch.slot+'.json',sha256=digest(payload);
 try{
  try{await write(path,payload,{access:'private',allowOverwrite:false,addRandomSuffix:false,contentType:'application/json'});}
  catch(e){if(!/already exists|conflict|409/i.test(String(e?.message??'')))throw e;}
  const copy=await read(path,{access:'private'});
  const raw=copy?.stream?await new Response(copy.stream).text():null;
  if(raw===null||Buffer.byteLength(raw)!==bytes||digest(raw)!==sha256)return {state:'READBACK_MISMATCH',slot,bytes};
  return {state:'READBACK_VERIFIED',slot,sourceSlot:batch.slot,bytes,sha256,storage:'SAME_PRIVATE_BLOB',independentBackup:false};
 }catch{return {state:'STORAGE_UNAVAILABLE',slot,bytes};}
}
export function sixPointEvidence(batch,v){
 const pilot=v.unifiedPilot, h=Array.isArray(pilot?.history)?pilot.history:[], audit=v.canonicalDecision?.sourceAudit, study=v.profitStudy, desk=v.decisionDesk;
 const measured=h.filter(x=>finite(x.notional)&&x.notional>0&&finite(x.costBps)&&x.costBps>=0&&finite(x.netBeforeFunding));
 const modeledCost=sum(measured,x=>x.notional*x.costBps/10000);
 const net=sum(measured,x=>x.netBeforeFunding);
 const validEntries=h.filter(x=>finite(x.entryPrice)&&x.entryPrice>0&&finite(x.plannedLevel)&&x.plannedLevel>0&&['LONG','SHORT'].includes(x.direction));
 const sourceRows=Object.fromEntries(sources.map(k=>{const a=audit?.sources?.[k];return [k,{direct:n(a?.directMarkets),declared:n(a?.declaredMarkets),alignment:n(a?.alignmentMarkets),scanner:a?.scanState??'UNKNOWN'}];}));
 const directlyVerified=!!audit&&sources.every(k=>sourceRows[k].direct>0);
 const allThree=(v.canonicalDecision?.decisions??[]).filter(x=>x.routes?.ALL_THREE===true&&sources.every(k=>x.observedReceiptSources?.includes(k)&&x.receiptStates?.[k]==='ALIGNED')).length;
 const archive=batch.historyArchive??null;
 return {policy:'weex-six-point-358-v1',slot:batch.slot,notTrade:true,ordersSent:0,changesPortfolio:false,
  entry:{state:'AUDIT_ONLY',closed:h.length,plannedLevelKnown:validEntries.length,meanAdverseChaseBps:validEntries.length?sum(validEntries,x=>Math.max(0,10000*(x.direction==='LONG'?1:-1)*(x.entryPrice/x.plannedLevel-1)))/validEntries.length:null,auditMeasured:n(v.entryAudit?.measured),roomResearch:study?.cohorts?.[study.phase]?.ROOM_SMART_60??null,retestResearch:study?.cohorts?.[study.phase]?.RETEST_SMART_60??null},
  exit:{state:study?.validated===true?'RESEARCH_VALIDATED_NOT_APPLIED':'NOT_VALIDATED',closed:h.length,reasons:h.reduce((a,x)=>(a[x.reason??'UNKNOWN']=(a[x.reason??'UNKNOWN']??0)+1,a),{}),horizons:[15,30,60,120,240],candidate:study?.candidate??null,measured:n(study?.resolved),validated:study?.validated===true,activeExitPolicy:batch.unifiedPilot?.research?.exitPolicy??(pilot?'BRACKET':null)},
  sources:{state:directlyVerified&&allThree>0?'CANDIDATE_EVIDENCE_PRESENT':'NOT_VERIFIED',bySource:sourceRows,allThreeAligned:allThree,scannerHealthVerified:false},
  costs:{state:'MODEL_ONLY',covered:measured.length,closed:h.length,modeledCostUSD:measured.length?modeledCost:null,netUSD:measured.length?net:null,grossBeforeModeledCostUSD:measured.length?net+modeledCost:null,fundingUnknown:h.filter(x=>x.funding==='UNKNOWN'||x.funding==null).length,accountFeesVerified:false,actualFillsVerified:false,fundingVerified:pilot?.fundingVerified===true},
  history:{state:archive?.state??'NOT_VERIFIED',lastArchive:archive,closed:h.length,trimmedCanonical:n(v.canonicalLifecycle?.trimmed),independentBackupVerified:false},
  evolution:{state:study?.validated===true?'REVIEW_REQUIRED':'COLLECTING_EVIDENCE',phase:desk?.state??null,nomination:desk?.nomination??null,active:pilot?.adaptive?.active??null,automaticPromotion:pilot?.automaticPromotion===true,profitEstablished:false}
 };
}
