import test from 'node:test';
import assert from 'node:assert/strict';
import {create420,step420,size420,transition420,public420,PAPER420} from '../lib/paper-epoch-420.mjs';
const M=60000,T=1797895200000;
const old=()=>({pilot:'weex-unified-paper-347-v1',policy:'weex-unified-paper-v1',initial:250,balance:249,history:[{id:'old',netBeforeFunding:-1}],pending:[{id:'old-plan',symbol:'BTCUSDT',d:1}],positions:[],state:'MODEL_RUNNING',ordersSent:0,notTrade:true,slot:T-M,reasons:{},audit:[]});
function store(){let payload=null;return {read:async()=>payload===null?null:{stream:new Response(payload).body},write:async(path,raw)=>{if(payload!==null)throw Error('already exists');payload=raw;},raw:()=>payload};}
const archive={sha256:'proof'};
const plan=(dir=1)=>({id:'new'+dir,symbol:'BTCUSDT',d:dir,key:'CRYPTO/'+(dir===1?'LONG':'SHORT'),first:T+M,checkFrom:T,observedAt:T+500,level:100,stop:dir===1?99.8:100.2,take1:dir===1?102:98,target:dir===1?104:96,cost:26});
function inputs(p,slot=T){return [{slot,pending:[p]},{slot,observedAt:slot+500,records:{[p.id]:{firstSeenAt:slot+500,state:'WAIT_ENTRY_CHECK',commonState:'READY',direction:p.d===1?'LONG':'SHORT',symbol:p.symbol,entryAt:p.first}}}];}
const candle=(t,o=100,h=100.1,l=99.9,c=100)=>({t,o,h,l,c});
test('fixed margin is exactly EUR 50; leverage and stress risk are capped',()=>{
 const state=create420(T,archive).active;const x=size420(state,plan(),100);assert.equal(x.margin,50);assert.equal(x.leverage,3);assert.ok(x.plannedRisk<=1);assert.ok(x.reserved>50);
 assert.equal(size420({...state,balance:49},plan(),100),null);
 assert.equal(size420(state,{...plan(),stop:90},100),null);
});
test('old journal is archived readback verified and old pending is cancelled; new account genuinely zero',async()=>{
 const p=old(),io=store(),r=await transition420(null,p,null,null,[],T,T+500,{...io,drain:()=>{throw Error('must not drain flat')}});
 assert.equal(r.old.state,'FINISHED');assert.deepEqual(r.old.history,p.history);assert.equal(r.old.balance,249);assert.equal(r.old.pending.length,0);assert.equal(p.pending.length,1);assert.equal(r.paper.active.balance,1000);assert.equal(r.paper.active.history.length,0);assert.equal(r.paper.active.startAt,T+M);assert.equal(r.paper.archive.state,'READBACK_VERIFIED');assert.ok(io.raw().includes('old-plan'));assert.ok(io.raw().includes('EPOCH420_CANCELLED_UNFILLED'));assert.equal(r.paper.ordersSent,0);
 const duplicate=await transition420(null,r.old,null,null,[],T+M,T+M+500,{...io,drain:()=>{throw Error('must not drain flat')}});
 assert.equal(duplicate.paper.state,'BLOCKED_CHECKPOINT_LOST');assert.equal(duplicate.paper.active,undefined);
});
test('old open position prevents a new start and unsuccessful readback blocks instead of resetting',async()=>{
 const p={...old(),positions:[{id:'open'}]};const io=store();const r=await transition420(null,p,null,null,[],T,T+500,{...io,drain:x=>x});
 assert.equal(r.paper.state,'WAITING_OLD_RECONCILIATION');assert.equal(io.raw(),null);
 const q=await transition420(null,old(),null,null,[],T,T+500,{read:async()=>null,write:async()=>{},drain:x=>x});assert.equal(q.paper.state,'BLOCKED_CHECKPOINT_LOST');
});
test('new LONG waits ten minutes; baseline separate; stop is conservative; closed history stays isolated',()=>{
 let s=create420(T,archive),p=plan();
 const [timing,lifecycle]=inputs(p);s=step420(s,timing,lifecycle,[],T,T+500);assert.equal(s.active.pending[0].scheduledAt,T+11*M);assert.equal(s.control.pending[0].scheduledAt,T+M);
 const data=[];for(let i=0;i<13;i++)data.push(candle(T+i*M));
 for(let i=1;i<=12;i++){const slot=T+i*M;s=step420(s,{slot,pending:[]},{slot,observedAt:slot+500,records:{}},[{symbol:p.symbol,at:slot,sessionPreference:'IN_MODEL_SESSION',closedBars:data.slice(0,i)}],slot,slot+500);}
 assert.equal(s.active.positions.length,1);assert.equal(s.active.positions[0].entryAt,T+11*M);assert.equal(s.active.positions[0].horizon,120);assert.equal(s.active.positions[0].margin,50);assert.equal(s.control.positions[0].horizon,30);
 const slot=T+13*M;data[12]=candle(T+12*M,100,105,99,100);
 s=step420(s,{slot,pending:[]},{slot,observedAt:slot+500,records:{}},[{symbol:p.symbol,at:slot,sessionPreference:'IN_MODEL_SESSION',closedBars:data}],slot,slot+500);
 assert.equal(s.active.history.length,1);assert.equal(s.active.history[0].reason,'STOP');assert.equal(s.active.positions.length,0);assert.equal(s.active.history[0].funding,'UNKNOWN');assert.equal(public420(s).profitProven,false);assert.equal(public420(s).initial,1000);
});
test('old records cannot seed the new account',()=>{
 let s=create420(T+M,archive),p=plan();const [t,l]=inputs(p);s=step420(s,t,l,[],T,T+500);assert.equal(s.active.pending.length,0);assert.equal(s.active.history.length,0);
});
