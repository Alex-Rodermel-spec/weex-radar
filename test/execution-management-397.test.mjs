import test from 'node:test';
import assert from 'node:assert/strict';
import {replayPartial1R395,replayProfitExit} from '../lib/scenario-profit-capture.mjs';
import {compareScenarioExits} from '../lib/scenario-exit-research.mjs';
import {EXECUTION397,DYNAMIC_POLICY,stepExecutionChallenge396,executionOwnerPolicy397} from '../lib/decision-desk-350.mjs';
import {createUnifiedPaper,stepUnifiedPaper} from '../lib/mega-unified-paper.mjs';
import {MEMORY_SYMBOLS} from '../memory-universe.mjs';
import {lossReview397,preliminary397} from '../lib/execution-review-397.mjs';
const M=60000,t=1800000000000;
const candle=(i,o,h,l,c)=>({t:t+i*M,o,h,l,c});
const seed={d:1,first:t,stop:98,target:106,cost:30};
test('active partial at 1R has weighted marks and locks cost-aware stop only next bar',()=>{
 const a=[candle(0,100,102.2,99,102.1)];
 const q=replayPartial1R395(seed,a,{horizon:120,allowActive:true});
 assert.equal(q.status,'ACTIVE');assert.equal(q.partialTaken,true);
 assert.ok(Math.abs(q.netBps-175)<1e-8);
 const r=replayPartial1R395(seed,[...a,candle(1,102,102.3,100,100.1)],{horizon:120,allowActive:true});
 assert.equal(r.reason,'PROTECTED_STOP');assert.equal(r.exitAt,t+2*M);
 assert.ok(Math.abs(r.exit-100.3)<1e-8);
 assert.ok(Math.abs(r.netBps-85)<1e-8);
 const stop=replayPartial1R395(seed,[candle(0,100,103,97,102)],{horizon:120,allowActive:true});
 assert.equal(stop.reason,'STOP');assert.equal(stop.partialTaken,false);
});
test('trailing and structure are active on incomplete path; exits are causal',()=>{
 const a=[candle(0,100,101.1,99.9,101)];
 const q=replayProfitExit(seed,a,'TRAILING',{horizon:120,allowActive:true});
 assert.equal(q.status,'ACTIVE');
 const trail=replayProfitExit(seed,[...a,candle(1,101,101.1,100,100.1)],'TRAILING',{horizon:120,allowActive:true});
 assert.equal(trail.reason,'PROTECTED_STOP');assert.ok(trail.netBps>0);
 const b=[candle(0,100,101,99.8,100.7),candle(1,100.7,103,100,102),candle(2,102,102.5,100.5,101)];
 const r=compareScenarioExits(seed,b,{horizon:120,costBps:30,allowActive:true,onlyArm:'STRUCTURE_MANAGED'}).arms.STRUCTURE_MANAGED;
 assert.equal(r.status,'ACTIVE');
 const end=compareScenarioExits(seed,[...b,candle(3,101,103.1,100.9,102.9)],{horizon:120,costBps:30,allowActive:true,onlyArm:'STRUCTURE_MANAGED'}).arms.STRUCTURE_MANAGED;
 assert.equal(end.reason,'TARGET');assert.equal(end.exit,103);
});
test('397 starts five independent arms, holds longer than 30m through same actual kernel',()=>{
 let s=stepExecutionChallenge396(null,[],[],t,t+1000,true,EXECUTION397);
 assert.equal(Object.keys(s.arms).length,5);
 assert.equal(s.arms.PARTIAL_120.ledger.research.exitPolicy,'PARTIAL_1R');
 assert.equal(s.arms.TRAIL_120.ledger.research.horizon396,120);
 const arm={'CRYPTO/LONG/SMART_LINKED':'DELAY_0'};
 const p={...seed,id:'a',symbol:'BTCUSDT',key:'CRYPTO/LONG',source:'SMART_LINKED',first:t+2*M,checkFrom:t,observedAt:t+1000,level:100,take1:102};
 let l={...createUnifiedPaper(t,arm),pilot:'weex-unified-paper-347-v1',adaptive:{active:'EXEC397_PARTIAL_120',generation:t-M},research:{policy396:'OWNER_EXECUTION_397',exitPolicy:'PARTIAL_1R',horizon396:120}};
 const bars=Array.from({length:125},(_,i)=>candle(i,100,101,99.8,100.5));
 for(let i=0;i<=32;i++)l=stepUnifiedPaper(l,i===0?[p]:[],[{symbol:'BTCUSDT',at:t+i*M+500,closedBars:bars.slice(0,i)}],t+i*M,t+i*M+1000);
 assert.equal(l.positions.length,1);assert.equal(l.history.length,0);
 for(let i=33;i<=122;i++)l=stepUnifiedPaper(l,[],[{symbol:'BTCUSDT',at:t+i*M+500,closedBars:bars.slice(0,i)}],t+i*M,t+i*M+1000);
 assert.equal(l.history[0].reason,'TIME');assert.equal(l.history[0].executionHorizon,120);assert.equal(l.ordersSent,0);
});
test('owner selection rejects weak or stale proof; independent 100/60 gate accepts and rollback revokes',()=>{
 const winner='PARTIAL_120';
 const stat=(n,good)=>({state:'MODEL_RUNNING',halt:null,trades:n,days:3,net:good?3:-1,stress:good?2:-2,pf:good?2:.5,drawdown:1,cycles:300,missing:0});
 const before=t-7*1440*M,mid=t-4*1440*M,after=t-2*M;
 const s=stepExecutionChallenge396(null,[],[],t-M,t-M+1000,true,EXECUTION397);
 Object.assign(s,{phase:'MONITOR',phaseCycles:1,phaseStart:after+M,active:winner,nomination:winner,completed:[
 {phase:'TRAIN',from:before,to:mid,missing:0,results:{BASE_30:stat(100,false),HOLD_BRACKET_120:stat(100,false),[winner]:stat(100,true)}},
 {phase:'HOLDOUT',from:mid+M,to:after,missing:0,nomination:winner,results:{BASE_30:stat(60,false),HOLD_BRACKET_120:stat(60,false),[winner]:stat(60,true)}}]});
 const desk={policy:DYNAMIC_POLICY,slot:t-M,universeSize:MEMORY_SYMBOLS.length,lastInputFresh:true,execution397:s};
 assert.equal(executionOwnerPolicy397(desk,t)?.exitPolicy,'PARTIAL_1R');
 s.completed[1].results[winner].trades=59;assert.equal(executionOwnerPolicy397(desk,t),null);
 s.completed[1].results[winner].trades=60;assert.equal(executionOwnerPolicy397(desk,t+M),null);
 s.active='BASE_30';assert.equal(executionOwnerPolicy397(desk,t),null);
});
test('loss analysis separates gross loss and modeled costs; preliminary screen ignores holdout and maker',()=>{
 const h={id:'a',symbol:'BTCUSDT',direction:'LONG',notional:100,costBps:30,entryPrice:100.1,plannedLevel:100,exitAt:t,reason:'TIME'};
 const pilot={slot:t,history:[{...h,netBeforeFunding:-.1},{...h,netBeforeFunding:-.3},{...h,netBeforeFunding:-.5}]};
 const r=lossReview397(pilot,t);
 assert.equal(r.incident,true);assert.equal(r.hour.costErased,2);assert.equal(r.hour.wrongDirection,1);assert.equal(r.hour.timeLoss,3);
 const q={expected:20,measured:12,paired:20,missing:0,net:5,stress:2,pairedNet:8,pairedStress:4};
 const p=preliminary397({policy:'entry-exit-370-v1',slot:t,cohorts:{TRAIN:{'CRYPTO/LONG':{ATR_COST:q,ATR_MAKER_120:{...q,pairedStress:999}}},HOLDOUT:{'CRYPTO/LONG':{ATR_RETEST_120:{...q,pairedStress:999}}}}});
 assert.equal(p.groups['CRYPTO/LONG'].ranked.length,1);assert.equal(p.groups['CRYPTO/LONG'].best.id,'ATR_COST');
 assert.equal(p.automaticPromotion,false);
});
