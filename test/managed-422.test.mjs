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
import {gate422,manage422,observe422} from '../lib/managed-422.mjs';
import {finance422,account422} from '../lib/financial-reporting-372.mjs';
function advance(s,p,bars,i){
 const slot=T+i*M;
 return step420(s,...(i===0?inputs(p):[null,null]),[{symbol:p.symbol,at:slot,sessionPreference:'IN_MODEL_SESSION',closedBars:bars.slice(Math.max(0,i-40),i)}],slot,slot+500,true);
}
for(const d of [1,-1])test('no TIME past 240 bars even with rolling window '+d,()=>{
 const p=plan(d),bars=Array.from({length:251},(_,i)=>candle(T+i*M));
 let s=create420(T,archive);
 for(let i=0;i<=250;i++)s=advance(s,p,bars,i);
 assert.equal(s.active.positions.length,1);assert.equal(s.active.positions[0].entryAt,T+M);
 assert.equal(s.active.positions[0].margin,50);assert.equal(s.control.history[0].reason,'TIME');
 assert.equal(s.control.history[0].exitAt,T+31*M);
 bars[250]=candle(T+250*M,100,106,94,100);
 s=advance(s,p,bars,251);assert.equal(s.active.history[0].reason,'STOP');
 assert.equal(s.active.history[0].partialAt,null);
 assert.equal(s.ordersSent,0);assert.equal(public420(s).managedResults.trades,1);
 assert.equal(finance422(s,s.slot).currency,'EUR');assert.equal(finance422(s,s.slot).balance,s.active.balance);
 assert.equal(account422({...s,ordersSent:1}),null);
});
for(const d of [1,-1])test('half, trailing and gap '+d,()=>{
 const x={...plan(d),entryPrice:100,processedAt:T,activeStop:d===1?99.8:100.2};
 const b=candle(T,100,d===1?102.2:100.1,d===1?99.9:97.8,100+2*d);
 const m=manage422(x,[b]);assert.equal(m.status,'ACTIVE');assert.equal(x.partialAt,T+M);
 assert.ok(d*(x.activeStop-100)>0);
 const v=manage422(x,[candle(T+M,100,100.1,99.9,100)]);assert.equal(v.reason,'STOP_GAP');
 assert.equal(v.average,100+d);assert.ok(Math.abs(v.netBps-74)<1e-8);
});
test('confirmed break executes on next open only',()=>{
 const x={...plan(),stop:95,entryPrice:100,processedAt:T,activeStop:95};
 const bars=Array.from({length:5},(_,i)=>candle(T+i*M));
 bars.push(candle(T+5*M,100,100,98,99),candle(T+6*M,99,99,98,98.5));
 assert.equal(manage422(x,bars).status,'ACTIVE');
 const r=manage422(x,[candle(T+7*M,98,99,97,98)]);assert.equal(r.reason,'STRUCTURE');assert.equal(r.exit,98);
});
test('retest, cost and anti-chase gates, no capital reset on migration',async()=>{
 const p=plan(),s=create420(T,archive),a=s.active,b=[candle(T,99.9,100,99.85,99.99)];
 assert.equal(gate422(a,p,99.95,b).size.mode,'RETEST');
 assert.equal(gate422(a,p,100.1,b).reason,'CHASE_ABOVE_8BPS');
 assert.equal(gate422(a,{...p,take1:100.1},100,b).reason,'TP1_BELOW_STRESS_COST');
 const oldState=step420(s,...inputs(p),[],T,T+500);
 const n=await transition420(oldState,old(),null,null,[],T+M,T+M+500,{});
 assert.equal(n.paper.active.pending[0].scheduledAt,T+11*M);assert.equal(n.paper.active.balance,1000);
 assert.deepEqual(n.paper.archive,s.archive);
});
test('no future candles in refusal observation; gaps are explicit',()=>{
 const p=plan(),bars=[candle(T,100,103,99.9,100),candle(T+M)];
 let s=advance(create420(T,archive),p,bars,0);s=advance(s,p,bars,2);
 const x=s.active.rejected422[0];assert.equal(x.reason,'TP1_BEFORE_ENTRY');
 assert.equal(x.mfe,undefined);observe422(s.active,()=>new Map(),T+4*M);assert.equal(x.done,'GAP');
});
