import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {MEMORY_SYMBOLS,MEMORY_GROUPS,HISTORICAL_MEMORY_SYMBOLS} from '../memory-universe.mjs';
test('desktop active selector is generated from shared universe; retired symbol lives only in historical finance roster',()=>{
 const html=readFileSync(new URL('../desktop.html',import.meta.url),'utf8'),finance=readFileSync(new URL('../financial-reporting-372-view.mjs',import.meta.url),'utf8');
 assert.match(html,/const symbols=MEMORY_SYMBOLS;/);
 assert.match(html,/Object\.entries\(MEMORY_GROUPS\)\.map/);
 assert.doesNotMatch(html,/'JPY'|'JPYUSDT'|FOREX · 5/);
 assert.equal(MEMORY_GROUPS.FX.length,4);assert.equal(MEMORY_SYMBOLS.length,30);
 assert.equal(MEMORY_SYMBOLS.includes('JPYUSDT'),false);assert.equal(HISTORICAL_MEMORY_SYMBOLS.includes('JPYUSDT'),true);
 assert.match(finance,/История по инструментам \(включая архивные\)/);
});

test('mobile active labels derive from the same active universe, not historical roster',()=>{
 const mobile=readFileSync(new URL('../mobile-brain.mjs',import.meta.url),'utf8');
 assert.match(mobile,/'Все '\+MEMORY_SYMBOLS\.length/);
 assert.match(mobile,/MEMORY_SYMBOLS\.length\+' инструментов/);
 assert.doesNotMatch(mobile,/Все 31|31 инструмент/);
});
