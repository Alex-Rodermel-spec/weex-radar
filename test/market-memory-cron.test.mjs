import test from 'node:test';
import assert from 'node:assert/strict';
import {memoryAuthorized} from '../api/market-memory-cron.mjs';
test('collector requires exact strong bearer and fails closed if secret missing',()=>{
 const s='x'.repeat(40);
 assert.equal(memoryAuthorized('Bearer '+s,s),true);
 assert.equal(memoryAuthorized('Bearer '+s+'x',s),false);
 assert.equal(memoryAuthorized('Bearer '+s,undefined),false);
 assert.equal(memoryAuthorized('Bearer x','x'),false);
 assert.equal(memoryAuthorized(undefined,s),false);
});
