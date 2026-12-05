import test from 'node:test';
import assert from 'node:assert/strict';
import {makeTakerFlowIndex,takerBuyShareAt,summarizeTakerFlow} from '../lib/mega-market-entry.mjs';
const m=60000,at=Date.UTC(2026,11,5,12),now=at+1000;
const candle=(t,v,b)=>[t,'100','101','99','100',String(v),t+m,'0',10,String(b),'0'];
const raw=Array.from({length:5},(_,i)=>candle(at-(5-i)*m,10*(i+1),8*(i+1)));
test('volume weighted flow uses five completed bars only',()=>{
 const map=makeTakerFlowIndex([...raw,candle(at,999,0)],now);
 assert.equal(takerBuyShareAt(map,at),.8);
 assert.equal(map.has(at),false);
 assert.equal(takerBuyShareAt(map,at+m),null);
});
test('missing, duplicate, malformed and zero aggregate volume remain unknown',()=>{
 for(const bad of [raw.slice(1),[...raw,raw[0]],raw.map((r,i)=>i===0?candle(r[0],10,11):r),
  raw.map(r=>candle(r[0],0,0)),raw.map((r,i)=>i===0?r.slice(0,9):r),
  raw.map((r,i)=>i===0?candle(r[0],10,''):r)])
  assert.equal(takerBuyShareAt(makeTakerFlowIndex(bad,now),at),null);
});
test('same baseline comparison includes rejected and unknown; split excludes overlapping outcomes',()=>{
 const rows=[
  {at:at-60*m,direction:'LONG',takerBuyShare:.6,netBps:20,status:'TIMEOUT'},
  {at:at-40*m,direction:'SHORT',takerBuyShare:.4,netBps:-10,status:'TIMEOUT'},
  {at:at-20*m,direction:'LONG',takerBuyShare:.59,netBps:-30,status:'TIMEOUT'},
  {at:at-5*m,direction:'SHORT',takerBuyShare:.3,netBps:100,status:'TIMEOUT'},
  {at,direction:'LONG',takerBuyShare:null,netBps:9,status:'TIMEOUT'},
  {at:at+30*m,direction:'SHORT',takerBuyShare:.7,netBps:-5,status:'TIMEOUT'}];
 const s=summarizeTakerFlow(rows,at,15);
 assert.equal(s.training.knownBaseline.observed,3);
 assert.equal(s.training.candidate.observed,2);
 assert.equal(s.training.rejected.observed,1);
 assert.equal(s.holdout.unknownFlow,1);
 assert.equal(s.holdout.candidate.observed,0);
 assert.equal(s.all.allBaseline.observed,6);
 assert.equal(s.readyForPromotion,false);
});
