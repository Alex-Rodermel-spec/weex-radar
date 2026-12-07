import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const html=readFileSync(new URL('../desktop.html',import.meta.url),'utf8');
test('desktop module parses and all literal DOM IDs exist',()=>{
 const js=html.match(/<script type="module">([\s\S]*?)<\/script>/)?.[1];
 assert.ok(js);
 const result=spawnSync(process.execPath,['--input-type=module','--check'],{input:js,encoding:'utf8'});
 assert.equal(result.status,0,result.stderr);
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
 assert.equal(new Set(ids).size,ids.length);
 for(const m of js.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(m[1]),m[1]);
});
test('RADAR candidates above chart, auto scan opt-in every minute with freshness and concurrency guards',()=>{
 assert.ok(html.indexOf('id="topWatches"')<html.indexOf('id="chart"'));
 assert.match(html,/<input type="checkbox" id="autoMarket">/);
 assert.match(html,/OVERVIEW_MANUAL_MS=60000/);
 assert.match(html,/Автообзор · 60 сек/);
 assert.match(html,/overviewDue\(n,overviewLast\)/);
 assert.match(html,/freshWeexRow\(x,now\)/);
 assert.match(html,/automatic===true&&\(document.hidden\|\|busy\|\|!\$\('autoMarket'\).checked\)/);
 assert.match(html,/if\(overviewBusy\|\|\(automatic===true\?!overviewDue\(Date.now\(\),overviewLast\):Date.now\(\)-overviewLast<OVERVIEW_MANUAL_MS\)/);
 assert.doesNotMatch(html,/overviewAt=0;overviewData.clear\(\)/);
});

test('one compact decision card, observation first, research plan before diagnostics',()=>{assert.match(html,/<aside class="stack right"><section class="panel decision-panel compact-brain"/);assert.ok(html.indexOf('id="decisionTitle"')<html.indexOf('id="dynamicPlanPanel"'));assert.ok(html.indexOf('id="dynamicPlanPanel"')<html.indexOf('id="decisionEntry"'));assert.match(html,/renderDynamicPlan\(root,planData,Date.now\(\),\{compact:true\}\)/);assert.doesNotMatch(html,/id="radarFeed"/);assert.match(html,/<details class="panel"><summary>FORECAST/);assert.match(html,/<details class="panel"><summary>PRESSURE/);});

test('top strip uses actual RADAR candidate list without WATCH rank',()=>{assert.match(html,/RADAR · КАНДИДАТЫ/);assert.match(html,/const active=radarCandidates\(rows,now\)/);assert.match(html,/addPick\(top,x.symbol,x.label,x.side\)/);assert.doesNotMatch(html,/rankWatches\(rows,now\)/);});
