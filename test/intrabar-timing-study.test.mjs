import test from 'node:test';
import assert from 'node:assert/strict';
import {intrabarDecisions,intrabarOutcome,intrabarReplay} from '../lib/intrabar-timing-study.mjs';
const M=60000,at=100*M;
const bar=(t,c=100,v=100,b=v*.6)=>({t,o:c,h:c+.001,l:c-.001,c,v,b});
const prior=Array.from({length:100},(_,i)=>bar(i*M,99+i*.01));
test('early decisions cannot see the final 5m reversal or its volume',()=>{
 const first=bar(at,100.1,130);
 const rest=[bar(at+M,100.2),bar(at+2*M,100.3),bar(at+3*M,100.4),bar(at+4*M,99.8,10000)];
 const prefix=intrabarDecisions(prior,[first],at),full=intrabarDecisions(prior,[first,...rest],at);
 assert.deepEqual(prefix.earlyPartial5Flow,full.earlyPartial5Flow);
 assert.equal(full.earlyPartial5Flow.at,at+M);
 assert.equal(full.closed5,undefined);
 assert.equal(intrabarDecisions(prior.slice(1),[first],at),null);
});
test('elapsed volume normalized, missing/contradictory flow fails closed',()=>{
 const low=intrabarDecisions(prior,[bar(at,100.1,100)],at);
 assert.ok(low.early1);assert.equal(low.earlyPartial5,undefined);
 assert.equal(intrabarDecisions(prior,[bar(at,100.1,100,101)],at),null);
 const opposed=intrabarDecisions(prior,[bar(at,100.1,130,30)],at);
 assert.ok(opposed.earlyPartial5);assert.equal(opposed.earlyPartial5Flow,undefined);
});
test('entry waits one full minute; ambiguous touch stop first, costs counted',()=>{
 const path=Array.from({length:30},(_,i)=>bar(at+i*M));
 path[1]={...path[1],h:120,l:80};
 const d={at:at+M,sign:1};
 assert.equal(intrabarOutcome(path,d,at).netBps,-26);
 path[2]={...path[2],h:102,l:99};
 assert.equal(intrabarOutcome(path,d,at).netBps,-76);
 assert.equal(intrabarOutcome(path,d,at).reason,'AMBIGUOUS_STOP_FIRST');
 assert.equal(intrabarOutcome(path.slice(0,-1),d,at),null);
});
test('no signal is zero per window, not a fictional winning trade',()=>{
 const a=intrabarReplay([...prior,...Array.from({length:30},(_,i)=>bar(at+i*M,99.9))]);
 assert.equal(a.all.n,1);assert.equal(a.all.models.closed5.entered,0);assert.equal(a.all.models.closed5.meanNetPerWindowBps,0);assert.equal(a.all.models.closed5.meanNetPerTradeBps,null);
 assert.equal(a.tickHistory,false);assert.equal(a.readyForPromotion,false);
});
