import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeBook,jointBookContext} from '../desktop-book-study.mjs';
const at=1800000000000;
const raw={lastUpdateId:17,bids:[[99.99,10],[99.98,1],[99.96,1],[99.94,1],[99.92,1],[99.89,1]],asks:[[100.01,1],[100.03,1],[100.05,1],[100.07,1],[100.09,1],[100.11,1]]};
test('compare both sides in same price band and find relative large level',()=>{
 const b=normalizeBook(raw,at,100);
 assert.equal(b.covered,true);assert.ok(b.bidShare>60);assert.equal(b.bidWall.price,99.99);assert.equal(b.askWall,null);
 assert.equal(normalizeBook({...raw,asks:raw.asks.slice(0,2)},at,100).bidShare,null);
 assert.equal(normalizeBook({...raw,bids:[[101,1]]},at,100),null);
 assert.equal(normalizeBook(raw,at,2600),null);
 assert.equal(normalizeBook({...raw,lastUpdateId:null},at,100),null);
});
test('joint context refuses stale and mismatched timing; no signal',()=>{
 const b=normalizeBook(raw,at,100),l={end:at-1000,buy:30,move:20};
 const q=jointBookContext(b,l,'LONG',at+1000);
 assert.equal(q.resting,'BUY');assert.equal(q.executed,'SELL');assert.equal(q.price,'UP');assert.equal(q.structure,'LONG');assert.equal(q.notTrade,true);
 assert.equal(jointBookContext(b,{...l,end:at-3100},'LONG',at),null);
 assert.equal(jointBookContext(b,l,'LONG',at+11000),null);
});
