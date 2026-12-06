import test from 'node:test';
import assert from 'node:assert/strict';
import {memoryRecord} from '../desktop-memory.mjs';
const at=1800000000000;
const book={receivedAt:at+6000,lastUpdateId:4,mid:100,spreadBps:1,bidShare:65,bidWall:{price:99.9,size:20,multiple:5},askWall:null,notTrade:true};
const args={symbol:'ALGOUSDT',interval:'1m',closed:{start:at-60000,end:at,buy:60,move:20,state:'ALIGNED'},live:{start:at,end:at+5000,buy:30,move:20,state:'OPPOSED'},book,structure:{at,bias:'LONG'},now:at+6500};
test('archive uses one time-aligned market context, refuses stale and mismatched structure',()=>{
 const r=memoryRecord(args);assert.equal(r.context.executed,'SELL');assert.equal(r.context.price,'UP');assert.equal(r.changes.bidWall,'UNKNOWN');
 assert.equal(memoryRecord({...args,structure:{at:at-60000,bias:'LONG'}}),null);
 assert.equal(memoryRecord({...args,book:{...book,receivedAt:at+9000},now:at+9500}),null);
 assert.equal(memoryRecord({...args,now:at+20000}),null);
});
test('large level change is an observation, never claimed execution',()=>{
 const prev=memoryRecord(args),next=memoryRecord({...args,now:at+11500,previous:prev,live:{...args.live,end:at+10000},book:{...book,receivedAt:at+11000,bidWall:null}});
 assert.equal(next.changes.bidWall,'NO_LONGER_LARGEST');assert.equal(next.notTrade,true);
 const other=memoryRecord({...args,symbol:'SOLUSDT',now:at+11500,previous:prev,live:{...args.live,end:at+10000},book:{...book,receivedAt:at+11000,bidWall:null}});
 assert.equal(other.changes.bidWall,'UNKNOWN');
});
