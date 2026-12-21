import test from 'node:test';
import assert from 'node:assert/strict';
import {SOURCE419,EXPECTED419,MAX_READS419,archiveSlots419,blocks419,initialize419,accumulate419,publicHistorical419,optunaInput419,astraEvidence419,runHistorical419} from '../lib/historical-replay-419.mjs';
import {replayFixedExit419,marketBars,EXIT_ARMS395} from '../lib/closed-exit-replay-375.mjs';
const M=60000,at=SOURCE419-600*M;
const t={id:'a',symbol:'BTCUSDT',direction:'LONG',arm:'DELAY_0',entryAt:at,exitAt:at+30*M,entryPrice:100,exitPrice:100,stop:98,target:104,notional:100,costBps:20,netBeforeFunding:-.2,reason:'TIME'};
const bars=Array.from({length:240},(_,i)=>({t:at+i*M,o:100,h:100.1,l:99.9,c:100,v:1,b:.5}));
const map=new Map(bars.map(b=>[b.t,b]));
const fixture=()=>({slot:SOURCE419,unifiedPilot:{pilot:'weex-unified-paper-347-v1',state:'MODEL_RUNNING',initial:250,balance:250-EXPECTED419*.2,startAt:at-M,slot:SOURCE419,notTrade:true,ordersSent:0,history:Array.from({length:EXPECTED419},(_,i)=>({...t,id:String(i)}))}});
test('419 frozen ledger is exact and rejected when source changes',()=>{
 const s=initialize419(fixture(),SOURCE419);assert.equal(s.trades.length,404);assert.equal(s.sourceBalance,169.2);
 const f=fixture();f.unifiedPilot.history[1].id='0';assert.equal(initialize419(f,SOURCE419),null);
 assert.equal(initialize419({...fixture(),slot:SOURCE419-M},SOURCE419),null);
});
test('419 unchanged H30 parity, TP/SL only censors, no missing candle imputation',()=>{
 const x=replayFixedExit419(t,map);assert.equal(x.state,'MEASURED');assert.equal(x.totals[0][0],1);assert.equal(x.totals[0][3],-.2);
 const raw=x.totals[EXIT_ARMS395.indexOf('TP_SL_ONLY')];assert.equal(raw[0],0);assert.equal(raw[1],1);assert.equal(raw[7],-.2);
 assert.equal(replayFixedExit419({...t,exitPrice:101},map).state,'BASELINE_MISMATCH');
 const incomplete=new Map(map);incomplete.delete(at+50*M);
 assert.equal(replayFixedExit419(t,incomplete).state,'MISSING_OR_CONFLICTING_CANDLE');
});
test('419 archive intervals are bounded and non-overlapping train/holdout',()=>{
 const ts=[t,{...t,entryAt:at+359*M}];const a=archiveSlots419(ts);
 assert.equal(a[0],at);assert.equal(a.at(-1),at+599*M);assert.ok(a.every((v,i)=>!i||v-a[i-1]<=180*M));assert.ok(blocks419(ts).length<=2);
});
test('419 explicit denominator, all thirty instruments, no holdout in ASTRA input',()=>{
 const s=initialize419(fixture(),SOURCE419);s.cut=at+240*M;
 accumulate419(s,[t],[{slot:at+240*M,rows:[{symbol:t.symbol,closedBars:bars}]}]);
 assert.equal(s.processed,1);assert.equal(s.matched.exit,1);assert.equal(s.matched.joint,0);
 const p=publicHistorical419(s,true);assert.equal(p.matrix['BTCUSDT/LONG/all'].expected,1);assert.equal(p.matrix['ALGOUSDT/SHORT/all'].expected,0);assert.equal(p.automaticPromotion,false);assert.equal(p.trades,undefined);
 const a=optunaInput419(s,'exit');assert.equal(Object.keys(a.byInstrumentDirection).length,60);assert.equal(a.groups.LONG.train.BASE_30.opportunities,1);assert.equal(a.groups.LONG.train.TP_SL_ONLY.opportunities,0);
 assert.equal(astraEvidence419(s).byDirection.LONG.exit.n,1);assert.ok(!JSON.stringify(astraEvidence419(s)).includes('holdout'));
});
test('419 disabled cron has no storage or compute side effect',async()=>{
 const no=async()=>{throw Error('MUST_NOT_CALL');};assert.equal(await runHistorical419({now:SOURCE419,env:{},read:no,write:no,privateRead:no}),null);assert.ok(MAX_READS419<=180);
});
test('419 runs only one bounded archived block and records unavailable coverage',async()=>{
 const db=new Map(),reads=[];
 const read=async p=>db.has(p)?{stream:new Response(db.get(p)).body}:null;
 const write=async(p,v,o)=>{if(!o.allowOverwrite&&db.has(p))throw Error('exists');db.set(p,v);return {};};
 const privateRead=async slot=>{reads.push(slot);return slot===SOURCE419?fixture():null;};
 const env={VERCEL_ENV:'production',WEEX_MEMORY_ENABLED:'true',WEEX_OPTUNA_CLOUD_ENABLED:'true'};
 const r=await runHistorical419({now:SOURCE419+M,env,read,write,privateRead});
 assert.equal(r.processed,404);assert.equal(r.matched.exit,0);assert.equal(r.state,'PARTIAL_DIAGNOSTIC');assert.equal(r.ordersSent,0);assert.ok(reads.length<=4);
 const next=await runHistorical419({now:SOURCE419+2*M,env,read,write,privateRead});assert.equal(next.optuna.state,'INSUFFICIENT_MATCHED_DATA');assert.equal(next.reads,reads.length);
});
