import test from 'node:test';import assert from 'node:assert/strict';
import {MEMORY_SYMBOLS,MEMORY_GROUPS,contiguousTail,newsMatchesAsset} from '../memory-universe.mjs';
import {marketClass} from '../lib/mega-market-entry.mjs';
test('one 30-symbol universe matches market profiles, no CAD',()=>{assert.equal(MEMORY_SYMBOLS.length,30);assert.equal(new Set(MEMORY_SYMBOLS).size,30);assert.ok(!MEMORY_SYMBOLS.includes('CADUSDT'));assert.ok(!MEMORY_SYMBOLS.includes('JPYUSDT'));for(const [g,syms] of Object.entries(MEMORY_GROUPS))for(const s of syms)assert.equal(marketClass(s),g);});
test('do not bridge session gaps or apply crypto news to other groups',()=>{assert.deepEqual(contiguousTail([{t:1},{t:2},{t:10},{t:11}],1),[{t:10},{t:11}]);assert.equal(newsMatchesAsset('CRYPTO','ALGOUSDT'),true);assert.equal(newsMatchesAsset('CRYPTO','NVDAUSDT'),false);assert.equal(newsMatchesAsset('GOLD','XAUTUSDT'),true);assert.equal(newsMatchesAsset('GOLD','XAGUSDT'),false);});

