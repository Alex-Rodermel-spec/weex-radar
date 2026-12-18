import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedE2E} from '../lib/bingx-e2e-preview.mjs';
const at=Date.parse('2026-12-08T18:25:30Z');
const env={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'research/bingx-market-adapter-20261208'};
const calculate=async()=>({observedAt:at,evidence:{five:{closeTime:at-30000}},radar:{direction:null,stage:'no_breakout',reason:'test'},forecast:{available:true,direction:'MIXED'},timer:{state:'WAIT_TRIGGER'},flow:{closedTakerVolume:'UNAVAILABLE'}});
function mock(){
 const rows=new Map();let sends=0;
 const write=async(p,v)=>{if(rows.has(p))throw Error('conflict');rows.set(p,v);};
 const read=async p=>{if(!rows.has(p))throw Error('missing');return {stream:new Response(rows.get(p)).body};};
 const fetchImpl=async(url,o)=>{sends++;const b=JSON.parse(o.body);assert.match(b.title,/NOT A TRADING SIGNAL/);assert.match(b.message,/NO_SIGNAL/);return new Response(JSON.stringify({...b,event:'message',id:'testid',time:Math.floor(at/1000)}),{status:200});};
 return {write,read,fetchImpl,get sends(){return sends;}};
}
test('isolated E2E journals before relay and duplicate cannot resend',async()=>{
 const m=mock(),args={calculate,env,clock:()=>at,...m};
 const x=await isolatedE2E(args);assert.equal(x.state,'RELAY_ACCEPTED');assert.equal(x.receiptVerified,true);assert.equal(x.ownerTopicUsed,false);assert.equal(x.phoneVerified,false);
 const y=await isolatedE2E(args);assert.equal(y.reused,true);assert.equal(m.sends,1);
});
test('production and journal failure fail closed',async()=>{
 const m=mock();const x=await isolatedE2E({calculate,env:{...env,VERCEL_ENV:'production'},clock:()=>at,...m});assert.equal(x.state,'BLOCKED_PREVIEW_GUARD');
 const y=await isolatedE2E({calculate,env,clock:()=>at,...m,read:async()=>null});assert.equal(y.state,'DATA_OR_JOURNAL_FAILED');assert.equal(m.sends,0);
});

test('phone test requires dedicated credentials and never writes or sends while blocked',async()=>{
 const m=mock(),token='t'.repeat(40),topic='p'.repeat(40),args={calculate,env:{...env,BINGX_PHONE_TEST_TOKEN:token},clock:()=>at,...m,kind:'phone'};
 const a=await isolatedE2E(args);assert.equal(a.state,'BLOCKED_AUTH');
 const b=await isolatedE2E({...args,authorization:'Bearer '+token});assert.equal(b.state,'BLOCKED_TEST_TOPIC');
 assert.equal(m.sends,0);
 const ready={...args,authorization:'Bearer '+token,env:{...args.env,BINGX_NTFY_TEST_TOPIC:topic}};
 const x=await isolatedE2E(ready);assert.equal(x.state,'RELAY_ACCEPTED');assert.equal(x.configuredPhoneTopicUsed,true);assert.equal(x.phoneVerified,false);assert.equal(m.sends,1);assert.equal(JSON.stringify(x).includes(topic),false);assert.equal(JSON.stringify(x).includes(token),false);
 const y=await isolatedE2E(ready);assert.equal(y.reused,true);assert.equal(m.sends,1);
});
