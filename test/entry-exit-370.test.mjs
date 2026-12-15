import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {advance370,stepEntryExit370,entryExit370View,ARMS_370,GROUPS_370,nominate370} from '../lib/entry-exit-370.mjs';
import {pilotReplay370,entryExitReplay370,createPortfolio370,stepPortfolio370,portfolioSummary370,comparePortfolios370} from '../lib/portfolio-replay-370.mjs';
import {createUnifiedPilot,stepUnifiedPilot,applyOwnerPaperMode,applyDynamicCapacity,applyEntryQuality} from '../lib/unified-paper-pilot-347.mjs';
import {replay370} from '../scripts/weex-entry-exit-370.mjs';
import {compact370,backup370} from '../scripts/weex-private-export-370.mjs';
import {trainingBrief} from '../lib/astra-weekly-342.mjs';
import {ledgerSnapshot370} from '../mobile-cockpit-369.mjs';
const M=60000,T=Date.UTC(2026,11,15,12);
const p=(d=1)=>({id:'p',symbol:'BTCUSDT',key:'CRYPTO/'+(d===1?'LONG':'SHORT'),source:'SMART_LINKED',d,first:T,level:100,stop:100-d,take1:100+d,target:100+2.5*d,cost:20,evidence:{group:'CRYPTO',atr:.8,atrBps:80,atrCost:1.3},room:{state:'CLEAR',barrier:100+4*d}});
const bar=(t,o=100.1,h=100.2,l=99.99,c=100.1)=>({t,o,h,l,c,v:100,b:50});
const wait=()=>({state:'WAIT',scheduled:T,orderAt:null});
test('anti-chase is symmetric, room checked at actual fill, ATR economics frozen',()=>{
 for(const d of [1,-1]){
  const a=wait(),q=p(d),b=d===1?bar(T,100.3,100.4,100.2,100.3):bar(T,99.7,99.8,99.6,99.7);
  advance370(q,a,'ATR_CHASE_ROOM_30',b);assert.equal(a.reason,'CHASE_ATR');
  const r=wait(),x={...q,room:{state:'LIMITED',barrier:100+d*.5}};
  advance370(x,r,'ATR_DIRECT_120',d===1?bar(T):bar(T,99.9,100.01,99.8,99.9));assert.equal(r.reason,'ROOM_NET_RR');
 }
});
test('closed retest never fills on its confirmation candle; hold clock starts at fill',()=>{
 const q=p(),a=wait();advance370(q,a,'ATR_RETEST_60',bar(T));assert.equal(a.state,'WAIT');assert.equal(a.orderAt,T+M);
 advance370(q,a,'ATR_RETEST_60',bar(T+M));assert.equal(a.entryAt,T+M);assert.equal(a.state,'OPEN');
 for(let i=2;i<=60;i++)advance370(q,a,'ATR_RETEST_60',bar(T+i*M));
 assert.equal(a.state,'DONE');assert.equal(a.reason,'TIME');assert.equal(a.exitAt-a.entryAt,60*M);
 assert.ok(a.auditMfe>=0&&a.auditMae>=0);assert.equal(a.cost,20);
});
test('time-decay executes next open, stop gap takes precedence',()=>{
 const q=p(),a=wait();advance370(q,a,'ATR_RETEST_DECAY_120',bar(T));
 for(let i=1;i<=60;i++)advance370(q,a,'ATR_RETEST_DECAY_120',bar(T+i*M));
 assert.equal(a.state,'OPEN');assert.equal(a.decayNext,true);
 const b={...a};advance370(q,a,'ATR_RETEST_DECAY_120',bar(T+61*M));assert.equal(a.reason,'TIME_DECAY_NEXT_OPEN');assert.equal(a.exitAt,T+61*M);
 advance370(q,b,'ATR_RETEST_DECAY_120',bar(T+61*M,98.8,99,98.7,98.9));assert.equal(b.reason,'STOP_GAP');
});
test('maker proxy requires strict penetration, no discount, no same-bar target',()=>{
 const q=p(),a=wait();advance370(q,a,'ATR_MAKER_120',bar(T));
 advance370(q,a,'ATR_MAKER_120',bar(T+M,100.1,100.2,100,100.1));assert.equal(a.state,'WAIT');
 advance370(q,a,'ATR_MAKER_120',bar(T+2*M));assert.equal(a.state,'OPEN');assert.equal(a.entry,100);assert.equal(a.cost,20);
 const x=wait();advance370(q,x,'ATR_MAKER_120',bar(T));advance370(q,x,'ATR_MAKER_120',bar(T+M,100.1,101.2,99.99,100.2));assert.equal(x.reason,'AMBIGUOUS_TARGET_BEFORE_LIMIT');
});
function fixtures(){
 const a={policy:'market-memory-v1',slot:T,rows:[],canonicalDecision:{slot:T,observedAt:T+1000},canonicalTiming:{slot:T,pending:[]},canonicalLifecycle:{slot:T,observedAt:T+1000,records:{}}};
 a.entryExit370=stepEntryExit370(null,a.canonicalTiming,a.rows,T,T+1000);
 a.unifiedPilot=stepUnifiedPilot(createUnifiedPilot(T),a.canonicalTiming,a.canonicalLifecycle,a.rows,T,T+1000);
 const slot=T+M,b={...a,slot,canonicalDecision:{slot,observedAt:slot+1000},canonicalTiming:{slot,pending:[]},canonicalLifecycle:{slot,observedAt:slot+1000,records:{}}};
 b.entryExit370=stepEntryExit370(a.entryExit370,b.canonicalTiming,b.rows,slot,slot+1000);
 const seed=applyEntryQuality(applyDynamicCapacity(applyOwnerPaperMode(a.unifiedPilot,slot),slot),slot);
 b.unifiedPilot=stepUnifiedPilot(seed,b.canonicalTiming,b.canonicalLifecycle,b.rows,slot,slot+1000);
 return [a,b];
}
test('exact new study and actual pilot parity, compact export and no premature TRAIN nomination',async()=>{
 const [a,b]=fixtures();assert.equal(entryExitReplay370(null,a).state,'EXACT_SEED_MATCH');
 assert.equal(entryExitReplay370(a,b).state,'EXACT_STATE_MATCH');assert.equal(pilotReplay370(a,b).state,'EXACT_PILOT_STATE_MATCH');
 const c=compact370(a),d=compact370(b);assert.equal(pilotReplay370(c,d).state,'EXACT_PILOT_STATE_MATCH');
 const r=await replay370([c,d]);assert.equal(r.complete,false);assert.equal(r.pilotChecked,1);assert.equal(r.holdoutExposed,false);
 assert.equal(Object.keys(r.groups).length,8);assert.equal(Object.keys(r.groups['FX/SHORT']).length,10);
 assert.equal(entryExit370View(b.entryExit370,b.slot).candidates['CRYPTO/LONG'].state,'TRAIN_COLLECTING');
 assert.equal(pilotReplay370(a,{...b,unifiedPilot:{...b.unifiedPilot,balance:999}}).state,'PILOT_STATE_MISMATCH');
 await assert.rejects(replay370([c,{...d,entryExit370:{...d.entryExit370,offered:42}}]),/PARITY_FAILED/);
});
test('observation phase boundary is embargoed and source gaps block nomination',()=>{
 const [a]=fixtures(),slot=T+10079*M,now=slot+1000,q={...p(),id:'x',first:slot+2*M,checkFrom:slot,observedAt:now,plan:{rewardBps:100}};
 const s=stepEntryExit370({...a.entryExit370,slot:slot-M}, {slot,pending:[q]},[],slot,now);
 assert.equal(s.pending.length,0);assert.equal(s.boundaryRefused,1);
 const metric={expected:120,measured:100,paired:120,missing:0,days:[1,2,3],net:20,stress:5,pairedNet:50,pairedStress:30,gains:40,losses:20};
 const g=Object.fromEntries(Object.keys(ARMS_370).map(k=>[k,{...metric}]));
 g.ATR_MAKER_120.stress=100000;assert.notEqual(nominate370(g),'ATR_MAKER_120');
 g.ATR_COST.pairedStress=-1;assert.equal(nominate370(g),null);
});
test('portfolio uses original risk sizing and concentration checks, no premature research pass',()=>{
 const selection=Object.fromEntries(GROUPS_370.map(g=>[g,'BASE_30'])),slot=T+M,now=slot+1000;
 const a=createPortfolio370(slot,selection),b=bar(T),q=p(),events=[{key:'BASE_30',anchor:q,arm:{state:'DONE',entry:b.o,entryAt:T,exitAt:slot,net:100,cost:20,reason:'TARGET'},bar:b,entered:true},
 {key:'BASE_30',anchor:{...q,id:'second',symbol:'ETHUSDT'},arm:{state:'DONE',entry:b.o,entryAt:T,exitAt:slot,net:100,cost:20,reason:'TARGET'},bar:b,entered:true}];
 const s=stepPortfolio370(a,events,[{symbol:'BTCUSDT',at:now,closedBars:[b]},{symbol:'ETHUSDT',at:now,closedBars:[b]}],slot,now);
 assert.equal(s.history.length,1);assert.ok(s.history[0].plannedRisk<=.25+1e-8);assert.equal(s.reasons.CORRELATION_UNKNOWN,1);assert.equal(s.ordersSent,0);
 const v=portfolioSummary370(s);assert.equal(comparePortfolios370(v,v),'INSUFFICIENT_PORTFOLIO_SAMPLE');
});
test('ASTRA gets only bounded TRAIN, separate old study and no holdout leakage',()=>{
 const [a]=fixtures(),m={expected:25,measured:20,skipped:5,missing:0,net:-10,stress:-20,pairedNet:5,pairedStress:2,gross:10,cost:20,mfeBps:30,maeBps:40,holdMinutes:100,reasons:{TIME:20}};
 const b={slot:T,entryExit370:{...a.entryExit370,cohorts:{TRAIN:{'CRYPTO/LONG':{BASE_30:m}},HOLDOUT:{'CRYPTO/LONG':{BASE_30:{...m,net:987654321}}}}},profitStudy:{cohorts:{TRAIN:{H120:m},HOLDOUT:{H120:{...m,net:987654321}}}}};
 const brief=trainingBrief(b);assert.equal(brief.entryExitTrain.rows.length,1);assert.ok(brief.profitStudyTrain.rows.H120);assert.ok(!JSON.stringify(brief).includes('987654321'));assert.ok(Buffer.byteLength(JSON.stringify(brief))<=6000);
});
test('encrypted local archive verification and mobile snapshot digest are independent of active state',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'weex-370-'));
 try{
  const path=join(dir,'archive.enc'),raw=JSON.stringify({slot:T,history:[{id:'one'}]}),sha=createHash('sha256').update(raw).digest('hex');
  const r=await backup370(T,path,'test-only-long-passphrase',{read:async()=>({slot:T,pilotArchive:{state:'READBACK_VERIFIED',slot:T,verifiedCount:1,sha256:sha}}),readBlob:async()=>({stream:new Response(raw).body})});
  assert.equal(r.state,'ENCRYPTED_LOCAL_READBACK_VERIFIED');assert.equal(r.rotationPerformed,false);assert.equal(r.sha256,sha);assert.ok(!(await readFile(path,'utf8')).includes('one'));
  const d={state:'FRESH',completedAt:T,commit:'test',unifiedPilot:{policy:'weex-unified-paper-347-v1',notTrade:true,ordersSent:0,initial:250,balanceBeforeFunding:249,slot:T,trades:1,history:[{id:'one',symbol:'BTCUSDT',direction:'LONG',netBeforeFunding:-1,costBps:20,notional:100}],positions:[],pending:[]}};
  const doc=await ledgerSnapshot370(d,T+1000);assert.equal(doc.sha256,createHash('sha256').update(doc.payload).digest('hex'));assert.equal(doc.rotationPerformed,false);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('profit protection is armed only after closed bar and applies on next bar',()=>{
 const q=p(),a=wait();advance370(q,a,'ATR_RETEST_PROTECT_120',bar(T));advance370(q,a,'ATR_RETEST_PROTECT_120',bar(T+M));
 advance370(q,a,'ATR_RETEST_PROTECT_120',bar(T+2*M,100.1,101.4,100.0,101.3));
 assert.equal(a.state,'OPEN');assert.equal(a.protected,true);assert.ok(a.stop>a.entry);
 advance370(q,a,'ATR_RETEST_PROTECT_120',bar(T+3*M,101.3,101.4,100.2,100.3));
 assert.equal(a.reason,'PROTECTED_STOP');assert.ok(a.net>=9.999);
});
