import test from 'node:test';
import assert from 'node:assert/strict';
import {calendar372,ledger372,stepFinance372,financialView372,archiveFinance372,preStudyFinance372,FINANCE372} from '../lib/financial-reporting-372.mjs';
import {financeView372,financeCSV372,renderFinance372} from '../financial-reporting-372-view.mjs';
const ms=s=>Date.parse(s),start=ms('2026-12-14T12:15:00+01:00'),slot=ms('2026-12-15T12:40:00+01:00'),C='a'.repeat(40),D='b'.repeat(40);
const trade=(id,exitAt,net,symbol='BTCUSDT',direction='LONG')=>({id,symbol,direction,entryAt:exitAt-60000,exitAt,netBeforeFunding:net,notional:100,costBps:20,stressBeforeFunding:net-.1,arm:'DELAY_0',leverage:20});
const h=[trade('a',ms('2026-12-14T13:00:00+01:00'),-5),trade('b',ms('2026-12-14T23:59:00+01:00'),2,'XAUUSDT','SHORT'),trade('c',ms('2026-12-15T00:00:00+01:00'),1),trade('d',ms('2026-12-15T10:00:00+01:00'),-2,'ETHUSDT','SHORT')];
const pilot=(history=h,at=slot)=>({pilot:'weex-unified-paper-347-v1',state:'MODEL_RUNNING',notTrade:true,ordersSent:0,initial:250,balance:250+history.reduce((s,x)=>s+x.netBeforeFunding,0),startAt:start,slot:at,history,missingCycles:0});
test('Berlin calendar uses Monday, exact midnight and DST 23/25 hour days',()=>{
 const b=calendar372(slot);assert.equal(b.DAY[0],ms('2026-12-15T00:00:00+01:00'));assert.equal(b.WEEK[0],ms('2026-12-14T00:00:00+01:00'));
 assert.equal(b.MONTH[0],ms('2026-12-01T00:00:00+01:00'));assert.equal(b.YEAR[0],ms('2026-01-01T00:00:00+01:00'));
 const spring=calendar372(ms('2026-03-29T13:00:00+02:00')).DAY,fall=calendar372(ms('2026-10-25T13:00:00+01:00')).DAY;
 assert.equal(spring[1]-spring[0],23*3600000);assert.equal(fall[1]-fall[0],25*3600000);
});
test('period opening balance, net after modeled costs, PF, drawdown and full group coverage reconcile',()=>{
 const p=pilot(),s=stepFinance372(null,p,slot,C),v=financialView372(p,s,slot+1000),d=v.current.DAY;
 assert.equal(s.state,'SAVED');assert.equal(v.persisted,true);assert.equal(d.open,247);assert.equal(d.close,246);assert.equal(d.net,-1);assert.equal(d.trades,2);assert.equal(d.wins,1);assert.equal(d.profitFactor,.5);assert.equal(d.drawdown,2);assert.equal(d.returnPct,-100/247);
 assert.ok(Math.abs(d.cost-.4)<1e-10);assert.ok(Math.abs(d.gross+.6)<1e-10);assert.equal(d.symbols.ETHUSDT.net,-2);assert.equal(Object.keys(d.symbols).length,31);
 assert.equal(v.current.WEEK.partialStart,true);assert.equal(v.current.ALL.close,p.balance);assert.equal(v.previous.DAY.net,-3);assert.equal(v.previous.WEEK,null);assert.equal(v.days.length,2);assert.equal(v.versions[0].commit,null);assert.ok(d.curve.length>=3);
});
test('duplicate, missing or unreconciled ledger fail closed; stale never claimed fresh',()=>{
 const p=pilot();assert.equal(ledger372({...p,balance:249}),null);assert.equal(ledger372({...p,history:[...h,h[0]]}),null);assert.equal(ledger372({...p,ordersSent:1}),null);
 assert.equal(financialView372({...p,balance:0},null,slot).state,'SOURCE_UNAVAILABLE');assert.equal(financialView372(p,null,slot+180000).state,'STALE');
 const q=pilot([],slot);assert.equal(financialView372(q,null,slot).current.DAY.profitFactor,null);assert.equal(financialView372(q,null,slot).current.DAY.winRate,null);
});
test('version attribution is observed at adjacent checkpoint; gap and old history unknown',()=>{
 const p=pilot(),a=stepFinance372(null,p,slot,C),t=slot+60000,q=pilot([...h,trade('e',t,3)],t),b=stepFinance372(a,q,t,C);
 assert.deepEqual(financialView372(q,b,t).versions.map(x=>[x.commit,x.net]),[[null,-4],[C,3]]);
 const t2=t+120000,r=pilot([...q.history,trade('f',t2,2)],t2),c=stepFinance372(b,r,t2,D);
 assert.deepEqual(financialView372(r,c,t2).versions.map(x=>[x.commit,x.net]),[[null,-2],[C,3]]);
});
test('immutable daily archive readback, duplicate skip and late-arriving revision',async()=>{
 const store=new Map();let writes=0;const io={write:async(path,raw,options)=>{assert.equal(options.access,'private');assert.equal(options.allowOverwrite,false);writes++;if(store.has(path))throw Error('already exists');store.set(path,raw);},read:async path=>({stream:store.has(path)?new Response(store.get(path)).body:null})};
 const p=pilot(),s=stepFinance372(null,p,slot,C),a=await archiveFinance372(s,p,io);
 assert.equal(a.archiveAttempt.state,'READBACK_VERIFIED');assert.equal(Object.keys(a.archiveIndex).length,1);assert.equal(writes,1);
 await archiveFinance372(a,p,io);assert.equal(writes,1);
 const t=slot+60000,q=pilot([...h,trade('late',ms('2026-12-14T23:58:00+01:00'),.5)],t),b=stepFinance372(a,q,t,C),rev=await archiveFinance372(b,q,io);assert.equal(rev.archiveAttempt.state,'READBACK_VERIFIED');assert.notEqual(rev.archiveIndex['2026-12-14'].sha256,a.archiveIndex['2026-12-14'].sha256);assert.equal(writes,2);
 const bad=await archiveFinance372(s,p,{...io,read:async()=>({stream:new Response('wrong').body})});assert.equal(bad.archiveAttempt.state,'READBACK_MISMATCH');assert.equal(Object.keys(bad.archiveIndex).length,0);
});
test('ASTRA / Optuna retrospective diagnostic excludes all trades at and after study seed',()=>{
 const cutoff=ms('2026-12-15T00:00:00+01:00'),x=preStudyFinance372({unifiedPilot:pilot(),entryExit370:{since:cutoff}});
 assert.equal(x.n,2);assert.equal(x.netUSD,-3);assert.equal(x.cutoff,cutoff);assert.equal(x.purpose,'RETROSPECTIVE_BEFORE_370_NOT_HOLDOUT');
});
test('UI uses reconciled server report only; CSV contains all periods, symbols, and daily history',()=>{
 const p=pilot(),r=financialView372(p,stepFinance372(null,p,slot,C),slot+1000),data={state:'FRESH',completedAt:slot+1000,unifiedPilot:{...p,policy:'weex-unified-paper-347-v1',balanceBeforeFunding:p.balance,trades:p.history.length},financial372:r};
 assert.equal(financeView372(data,slot+2000).fresh,true);assert.equal(financeView372({...data,financial372:{...r,count:9}},slot),null);
 const csv=financeCSV372(r);assert.ok(csv.startsWith('\ufeff'));assert.ok(csv.includes('"DAY"'));assert.ok(csv.includes('"JPYUSDT"'));assert.ok(csv.includes('"2026-12-14"'));assert.ok(csv.includes('"UNKNOWN"'));assert.ok(csv.includes('source_sha256'));
 const old=globalThis.document;class N{constructor(tag){this.tag=tag;this.children=[];this.classList={add(){}};this.textContent='';}append(...xs){this.children.push(...xs);}replaceChildren(){this.children=[];}setAttribute(k,v){this[k]=v;}}
 globalThis.document={createElement:t=>new N(t),createElementNS:(_,t)=>new N(t)};
 try{let opens=0;const state={period:'DAY'},root=new N('root');renderFinance372(root,data,slot+1000,{compact:true,state,onOpen:()=>opens++});const all=n=>[n,...n.children.flatMap(all)];const buttons=all(root).filter(x=>x.tag==='button');assert.equal(buttons.length,5);buttons[1].onclick();assert.equal(state.period,'WEEK');assert.equal(opens,1);renderFinance372(root,data,slot+1000,{state});assert.ok(all(root).some(x=>x.tag==='svg'));assert.ok(all(root).some(x=>x.textContent==='Скачать финансовый отчёт CSV'));}
 finally{if(old===undefined)delete globalThis.document;else globalThis.document=old;}
});
