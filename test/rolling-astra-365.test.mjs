import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';
import {trainingBrief,runAstraWeek} from '../lib/astra-weekly-342.mjs';
import {ledgerEvidence} from '../lib/evidence-360.mjs';
const t=1800000000000;
test('365 ASTRA receives only train aggregate and denominator, not validation',()=>{
 const stats={measured:20,expected:50,net:-200,stress:-400};
 const a=trainingBrief({slot:t,recoveryStudy:{cohorts:{TRAIN:{BASE_30:stats},HOLDOUT:{SECRET:stats}}}});
 assert.equal(a.rows.length,1);assert.equal(a.rows[0].netPerOpportunityBps,-4);assert.ok(!JSON.stringify(a).includes('SECRET'));
});
test('365 one paid attempt per week; no secret in stored result',async()=>{
 const store=new Map();let calls=0;
 const read=async k=>store.has(k)?{stream:new Response(store.get(k)).body}:null;
 const write=async(k,v)=>{if(store.has(k))throw Error('exists');store.set(k,v)};
 const batch={slot:t,recoveryStudy:{cohorts:{TRAIN:{BASE_30:{measured:20,expected:50,net:-200,stress:-400}}}}};
 const fetchImpl=async()=>{calls++;return new Response(JSON.stringify({model:'openai/gpt-6.3-astra',choices:[{message:{content:JSON.stringify({finding:'f',limitation:'l',nextTest:'t'})}}]}))};
 const a=await runAstraWeek(batch,t+1000,{enabled:true,token:'secret-token',read,write,fetchImpl});
 assert.equal(a.state,'REVIEW_RECEIVED');
 const b=await runAstraWeek(batch,t+2000,{enabled:true,token:'secret-token',read,write,fetchImpl});
 assert.equal(b.state,'ALREADY_ATTEMPTED');assert.equal(calls,1);assert.ok(!JSON.stringify([...store]).includes('secret-token'));
});
test('365 current public fee-only scenario never becomes verified account PnL',()=>{
 const h={id:'a',symbol:'BTCUSDT',notional:100,costBps:30,netBeforeFunding:.7,entryPrice:100,exitPrice:101};
 const e=ledgerEvidence({history:[h]},null,null,{contracts:{BTCUSDT:{at:t,taker:.001,apiTaker:.0008}}},t+1000);
 assert.equal(e.costs.publicContractRatesFresh,1);assert.ok(Math.abs(e.costs.feeOnlyScenarios[0].feeUSD-.201)<1e-8);
 assert.equal(e.costs.accountFeesVerified,false);assert.equal(e.costs.feeOnlyScenarios[0].excludesSpreadSlippageFunding,true);
});
test('365 runtime OIDC read occurs only after authenticated production guard',async()=>{
 const s=await fs.readFile(new URL('../api/astra-research-cron.mjs',import.meta.url),'utf8');
 assert.ok(s.indexOf("memoryAuthorized(req.headers.authorization")<s.indexOf("req.headers['x-vercel-oidc-token']"));
 assert.ok(s.indexOf("process.env.VERCEL_ENV!=='production'")<s.indexOf("req.headers['x-vercel-oidc-token']"));
});
