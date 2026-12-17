import test from 'node:test';
import assert from 'node:assert/strict';
import {MEMORY_GROUPS,MEMORY_SYMBOLS} from '../memory-universe.mjs';
import {stepSelfEvolution,selfEvolutionSummary} from '../lib/self-evolution.mjs';
import {researchSession,stepGroupedEvolution,groupedEvolutionSummary} from '../lib/self-evolution-groups.mjs';
const M=60000,FRI=Date.parse('2026-12-11T15:00:00Z'),SAT=Date.parse('2026-12-12T15:00:00Z'),MON=Date.parse('2026-12-14T15:00:00Z');
test('all 30 distinct markets in four independent ledgers; preserve prior crypto research',()=>{
 const old=stepSelfEvolution(null,[],FRI,FRI+1000,MEMORY_GROUPS.CRYPTO);
 const s=stepGroupedEvolution(old,[],FRI+M,FRI+M+1000),v=groupedEvolutionSummary(s);
 assert.equal(v.universe,30);
 assert.deepEqual(Object.fromEntries(Object.entries(v.groups).map(([g,x])=>[g,x.configured])),{CRYPTO:16,METALS:3,FX:4,EQUITY:7});
 assert.equal(new Set(MEMORY_SYMBOLS).size,30);
 assert.equal(s.groups.CRYPTO.epoch,old.epoch);
 assert.deepEqual(s.groups.CRYPTO.days,old.days);
 assert.notEqual(s.groups.FX,s.groups.EQUITY);
 assert.equal(v.ordersSent,0);assert.equal(v.changesLiveSignals,false);
});
test('session rules use prospective windows; weekends are not false errors',()=>{
 assert.equal(researchSession('EQUITY','NVDAUSDT',FRI),true);
 assert.equal(researchSession('FX','EURUSDT',FRI),true);
 assert.equal(researchSession('EQUITY','NVDAUSDT',SAT),false);
 assert.equal(researchSession('FX','EURUSDT',SAT),false);
 assert.equal(researchSession('METALS','XAUUSDT',SAT),false);
 assert.equal(researchSession('METALS','XAGUSDT',SAT),false);
 assert.equal(researchSession('METALS','XAUTUSDT',SAT),true);
 assert.equal(researchSession('CRYPTO','BTCUSDT',SAT),true);
 assert.equal(researchSession('EQUITY','NVDAUSDT',MON),true);
 const s=stepGroupedEvolution(null,[],SAT,SAT+1000),v=groupedEvolutionSummary(s);
 assert.equal(v.groups.EQUITY.metrics.B4.expected,0);
 assert.equal(v.groups.FX.metrics.B4.expected,0);
 assert.equal(v.groups.METALS.metrics.B4.expected,1);
 assert.equal(v.groups.CRYPTO.metrics.B4.expected,16);
});
test('missed eligible blocks count against coverage; noneligible blocks do not',()=>{
 const eligible=(_sym,slot)=>slot===FRI||slot===FRI+40*M;
 let s=stepSelfEvolution(null,[],FRI,FRI+1000,['EURUSDT'],eligible);
 assert.equal(selfEvolutionSummary(s).metrics.B4.expected,1);
 s=stepSelfEvolution(s,[],FRI+20*M,FRI+20*M+1000,['EURUSDT'],eligible);
 assert.equal(selfEvolutionSummary(s).metrics.B4.expected,1);
 s=stepSelfEvolution(s,[],FRI+41*M,FRI+41*M+1000,['EURUSDT'],eligible);
 assert.equal(selfEvolutionSummary(s).metrics.B4.expected,2);
 assert.equal(selfEvolutionSummary(s).metrics.B4.measured,0);
 assert.equal(s.epoch,FRI);
});

