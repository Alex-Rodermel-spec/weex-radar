// Archive-only integration replay. Real collector; isolated immutable RAM adapter.
// Never writes to Vercel Blob, starts scans, calls exchange or sends notifications.
import {cycle,cycleJournal} from './bingx-cycle-preview.mjs';
import {archiveSlot,displayRow,symbols} from './bingx-pc-retest-journal.mjs';
import {entryCardFromDecision,entryCardState,entryPreview} from '../bingx-entry-card.mjs';
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b),F=300000,base='bingx/research/cycle/v1/';
const assert=(x,why)=>{if(!x)throw Error(why)};
const secret='ISOLATED_DEMO_ONLY_NOT_A_REAL_TOKEN_301';
const fixtures=[{symbol:'ALGOUSDT',slot:1796772900000,id:'ecbe7ff5281e72803b2940bd',direction:'SHORT'},{symbol:'AVAXUSDT',slot:1796827200000,id:'e203488e80f0785d4b9556ca',direction:'LONG'}];
function store(){
 const data=new Map();let writes=0,conflicts=0,reads=0;
 return {data,counts:()=>({files:data.size,writes,conflicts,reads}),
 write:async(path,value,options)=>{assert(path.startsWith(base)&&options.allowOverwrite===false&&options.addRandomSuffix===false,'UNSAFE_DEMO_WRITE');if(data.has(path)){conflicts++;throw Error('ALREADY_EXISTS')}writes++;data.set(path,String(value))},
 read:async(path)=>{reads++;return data.has(path)?{stream:new Response(data.get(path)).body}:null}};
}
function replayInput(d){
 const f=d.candle;assert(f&&f.closeTime===d.candleCloseTime&&f.time+F===f.closeTime&&f.close===d.price,'ARCHIVED_CANDLE_MISMATCH');
 const row={status:'OK',symbol:d.symbol,observedAt:d.observedAt,confirmation:{gate:d.gate,direction:d.direction},observationDirection:d.direction,evidence:{five:f,closedOnly:true,sameExchangeTimeframeCloseMatched:true}};
 if(d.entryPlan?.source==='ORIGINAL_RADAR_CONFIRMATION_V1'&&d.entryPlan.decisionId===d.id){const p=d.entryPlan;row.radar={entrySnapshot:{direction:p.direction,candleCloseTime:d.candleCloseTime,entry:p.entry,stop:p.stop,target:p.target,bid:p.bid,ask:p.ask,quoteAt:p.quoteAt}}}
 return row;
}
function synthetic(direction,slot){
 const symbol=direction==='LONG'?'BTCUSDT':'ETHUSDT',k=direction==='LONG'?1:-1,observedAt=slot+2000;
 return {status:'OK',symbol,observedAt,confirmation:{gate:'PHONE_LONG_SHORT',direction},observationDirection:direction,evidence:{five:{time:slot-F,closeTime:slot,open:100-k,high:102,low:98,close:100,volume:12},closedOnly:true,sameExchangeTimeframeCloseMatched:true},radar:{entrySnapshot:{direction,candleCloseTime:slot,entry:100,bid:99.98,ask:100.02,stop:100-2*k,target:100+4*k,quoteAt:observedAt-1000}}};
}
async function runOne(row,{original=null,kind}){
 const s=store(),slot=row.evidence.five.closeTime,now=row.observedAt,shard=Math.floor(symbols.indexOf(row.symbol)/3);
 assert(shard>=0,'INVALID_SYMBOL');let networkCalls=0,calculations=0;
 const opts={authorization:'Bearer '+secret,env:{VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'research/bingx-market-adapter-20261208',BINGX_PHONE_TEST_TOKEN:secret,BINGX_SHADOW_MARKET_ENABLED:'0'},clock:()=>now,calculate:async()=>{calculations++;return [row]},write:s.write,read:s.read,fetchImpl:async()=>{networkCalls++;throw Error('NETWORK_FORBIDDEN')},shard,scheduledAt:slot};
 const first=await cycle(opts);assert(first.manifestVerified&&first.results.length===1&&first.results[0].journalVerified,'COLLECTOR_FAILED');
 const d=first.results[0],stored=JSON.parse(s.data.get(base+d.id+'/decision.json')),canonical=JSON.parse(s.data.get(base+'scheduled/'+slot+'/decisions/'+row.symbol+'.json'));
 assert(eq(stored,canonical),'CANONICAL_MISMATCH');
 for(const k of ['id','symbol','direction','expiresAt','price','entryPlan','entryCostEstimate','entryPlanReason'])assert(eq(d[k],stored[k]),'COLLECTOR_FIELD_MISMATCH_'+k);
 if(original)for(const k of ['id','symbol','direction','expiresAt','price','observedAt','candleCloseTime'])assert(eq(original[k],stored[k]),'ARCHIVE_IDENTITY_MISMATCH_'+k);
 const before=s.counts(),repeat=await cycle(opts);assert(repeat.reused&&repeat.manifestVerified&&calculations===1&&eq(repeat.results,first.results),'MANIFEST_REPLAY_MISMATCH');
 const after=s.counts();assert(before.files===after.files&&before.writes===after.writes,'DUPLICATE_WRITE');
 const retry=await cycleJournal({row,symbol:row.symbol,scheduledAt:slot,write:s.write,read:s.read});
 assert(retry.reused&&eq(retry.value,stored)&&s.counts().writes===before.writes,'DECISION_RETRY_MISMATCH');
 const archive=await archiveSlot(slot,s.read),proof=archive.rows.find(x=>x.symbol===row.symbol);
 assert(proof?.journalVerified&&proof.id===stored.id,'ARCHIVE_READBACK_FAILED');
 const pc=displayRow(proof,{now,slot,archived:false}),expired=displayRow(proof,{now:stored.expiresAt??now+F,slot,archived:true});
 const card=pc.entryCard??null,projection=entryCardFromDecision(stored,{now});
 assert(eq(card,projection)&&(!card||pc.ntfyPreview===entryPreview(projection)),'PC_PREVIEW_MISMATCH');
 let stateChecks=null;
 if(stored.entryPlan){assert(eq(card.costs,stored.entryCostEstimate),'STORED_COST_MISMATCH');const q={symbol:row.symbol,price:stored.entryPlan.entry,at:now};stateChecks={valid:entryCardState(card,{now,verified:true,quote:q}),invalidated:entryCardState(card,{now,verified:true,quote:{...q,price:stored.entryPlan.stop}}),expired:entryCardState(card,{now:stored.expiresAt,verified:true,quote:q})};assert(stateChecks.valid==='CONFIRMED_REVIEW'&&stateChecks.invalidated==='INVALIDATED'&&stateChecks.expired==='EXPIRED','STATE_CHECK_FAILED')}
 if(stored.status==='OBSERVATION')assert(!card&&pc.decision==='NO_SIGNAL'&&!pc.ntfyPreview,'WATCH_PROMOTED');
 if(stored.status==='CONFIRMED')assert(expired.entryCard.state==='EXPIRED'&&expired.decision==='EXPIRED_CONFIRMATION','EXPIRED_PROMOTED');
 assert(networkCalls===0&&first.deliveryEnabled===false&&first.ordersSent===0,'SIDE_EFFECT');
 return {kind,original:original?{id:original.id,direction:original.direction,symbol:original.symbol,observedAt:original.observedAt,expiresAt:original.expiresAt,price:original.price,candle:original.candle,originalEntryPlanPresent:!!original.entryPlan,originalFieldNames:Object.keys(original).sort()}:null,collector:{id:d.id,direction:d.direction,status:d.status,gate:d.gate,entryPlan:d.entryPlan??null,entryCostEstimate:d.entryCostEstimate??null,entryPlanReason:d.entryPlanReason??null,expiresAt:d.expiresAt,delivery:d.delivery},journal:stored,pc,archivedPC:expired,ntfyPreview:expired.ntfyPreview??null,stateChecks,duplicate:{manifestReused:repeat.reused,decisionReused:retry.reused,files:after.files,successfulWrites:after.writes,conflicts:s.counts().conflicts,calculations},verified:{identity:true,canonical:true,archiveReadback:true,pcProjection:true,preview:true,noDuplicate:true,expiredOrWatch:true},networkCalls,ordersSent:0,marketPush:false};
}
export async function replayCollectorArchive({reader}={}){
 const archived=[];
 for(const f of fixtures){const a=await archiveSlot(f.slot,reader),d=a.signals.find(x=>x.symbol===f.symbol);assert(d?.id===f.id&&d.direction===f.direction&&d.gate==='PHONE_LONG_SHORT'&&d.journalVerified===true,'ORIGINAL_SIGNAL_MISSING_'+f.symbol);archived.push(await runOne(replayInput(d),{original:d,kind:'ORIGINAL_ARCHIVE_DECISION_REPLAY'}))}
 return {scope:'ISOLATED_COLLECTOR_REPLAY_NOT_LIVE',store:'IN_MEMORY_IMMUTABLE_ADAPTER_ONLY',archiveReadsOnly:true,archived,control:await replayCollectorControls(),marketPush:false,ordersSent:0};
}
export async function replayCollectorControls(){
 const slot=1796836500000,controls=[];
 for(const d of ['LONG','SHORT'])controls.push(await runOne(synthetic(d,slot),{kind:'SYNTHETIC_FULL_INPUT_NOT_MARKET'}));
 const watch=synthetic('LONG',slot+F);watch.confirmation={gate:'NOT_DIRECTIONAL',direction:null};
 controls.push(await runOne(watch,{kind:'SYNTHETIC_CANCEL_OR_WATCH'}));return controls;
}
