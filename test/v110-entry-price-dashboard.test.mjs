import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const page=readFileSync(new URL('../entry-points.html',import.meta.url),'utf8');
const home=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const pro=readFileSync(new URL('../pro.html',import.meta.url),'utf8');

test('owner can find understandable research results from main radar and PRO panel',()=>{
 assert.match(home,/href="\/entry-points\.html"/);
 assert.match(pro,/href="\/entry-points\.html"/);
 assert.match(page,/href="\/"/);
 assert.match(page,/№110/);
 assert.match(page,/№108/);
 assert.match(page,/5 минут/);
 assert.match(page,/15 минут/);
});
test('study reads only aggregate frozen outcome figures, never decrypted entry prices or private topics',()=>{
 assert.match(page,/fetch\('\/api\/signals\?mode=journal'/);
 assert.match(page,/entryPrice5m15m/);
 assert.match(page,/futureEntry5m15m/);
 assert.match(page,/archivedPlans/);
 assert.match(page,/candidateCount/);
 assert.match(page,/targetPctOfResolved/);
 for(const forbidden of ["method:'POST'","api/trade-confirm","api/trade-prepare",
  "api/push-dispatch","NTFY_TOPIC","PUSH_CRON_KEY","localStorage","WEEX_API_KEY","private_key"])
  assert.equal(page.includes(forbidden),false,forbidden);
 assert.match(page,/Список конкретных монет и их расчётных цен пока остаётся в закрытом журнале/);
 assert.match(page,/не доказательство исполнения лимитного ордера/);
 assert.match(page,/не сигнал для открытия сделки/);
});
test('no fake results on missing observations, error is not called a no-trade',()=>{
 assert.match(page,/value===undefined\|\|value===null\?'—'/);
 assert.match(page,/samples===0/);
 assert.match(page,/Недостаточно/gi);
 assert.match(page,/new Intl\.NumberFormat\('ru-RU'\)/);
 assert.match(page,/не означает, что торговых сигналов нет/);
 assert.match(page,/set\('notice'/);
 assert.match(page,/textContent=/);
 assert.doesNotMatch(page,/innerHTML=/);
});
