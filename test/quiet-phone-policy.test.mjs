import test from 'node:test';
import assert from 'node:assert/strict';
import {notificationFamily,isRelatedDuplicate,meaningfulOutcome,followerPhoneAmplitude} from '../lib/quiet-phone-policy.mjs';
test('only gold equivalents in same direction and phase share notification cooldown',()=>{
 const now=1000000,s={symbol:'XAUUSDT',direction:'SHORT'},p={symbol:'XAUTUSDT',direction:'SHORT',kind:'early',sentAt:now-60000};
 assert.equal(notificationFamily(s.symbol),notificationFamily(p.symbol));
 assert.equal(isRelatedDuplicate(s,[p],'early',now),true);
 assert.equal(isRelatedDuplicate(s,[p],'confirmed',now),false);
 assert.equal(isRelatedDuplicate({...s,direction:'LONG'},[p],'early',now),false);
 assert.equal(isRelatedDuplicate(s,[{...p,sentAt:now-600001}],'early',now),false);
 assert.equal(isRelatedDuplicate({...s,symbol:'XAGUSDT'},[p],'early',now),false);
});
test('only meaningful outcomes and adequate historical range are selected for phone',()=>{
 assert.equal(meaningfulOutcome({5:.04,10:.09,15:.09}),false);
 assert.equal(meaningfulOutcome({5:.5,10:0,15:0}),true);
 assert.equal(meaningfulOutcome({5:0,10:-.6,15:0}),true);
 assert.equal(meaningfulOutcome({5:null,10:null,15:null}),false);
 assert.equal(followerPhoneAmplitude({recent15mRangeBps:50}),true);
 assert.equal(followerPhoneAmplitude({recent15mRangeBps:49.9}),false);
 assert.equal(followerPhoneAmplitude({}),false);
});
