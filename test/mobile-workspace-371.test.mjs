import test from 'node:test';
import assert from 'node:assert/strict';
import {ARM_NAMES,GROUP_KEYS,study371,coverage371,tradeHistory371,decisionScope371,renderStudy371} from '../mobile-workspace-371.mjs';
import {MEMORY_SYMBOLS} from '../memory-universe.mjs';
const now=1800000000000;
const metric=(n=0,net=0)=>({expected:3,measured:n,skipped:3-n,missing:0,paired:3,wins:n,net,stress:net-10*n,pairedNet:net,pairedStress:net-10*n});
const make=()=>({state:'FRESH',completedAt:now-1000,marketDesk:{state:'OBSERVED',slot:now-60000,items:MEMORY_SYMBOLS.map(symbol=>({symbol,coverage:symbol==='EURUSDT'?'PRICE_ONLY':'FULL',state:symbol==='EURUSDT'?'PRICE_ONLY':'NO_ENTRY',direction:'SHORT',price:100,reason:symbol==='EURUSDT'?'BOOK_NO_VOLUME_IN_BAND':'NO_COMMON_RECEIPT',lastRejection:{reason:'LOW_FILL_NET_RR'}}))},unifiedPilot:{policy:'weex-unified-paper-347-v1',slot:now-60000,initial:250,balanceBeforeFunding:244,notTrade:true,ordersSent:0,positions:[],pending:[{symbol:'ALGOUSDT',d:-1}],history:[]},entryExit370:{policy:'entry-exit-370-v1',state:'SHADOW',phase:'TRAIN',slot:now-60000,notTrade:true,ordersSent:0,changesPortfolio:false,cycles:20,resolved:1,pending:1,missingCycles:0,candidates:Object.fromEntries(GROUP_KEYS.map(k=>[k,{arm:null,holdoutPassed:false,forwardPassed:false,paperActivation:false}])),cohorts:Object.fromEntries(['TRAIN','HOLDOUT','FORWARD'].map(p=>[p,Object.fromEntries(GROUP_KEYS.map(k=>[k,Object.fromEntries(ARM_NAMES.map(a=>[a,metric()]))]))]))}});
test('ten actual #370 arms, eight independent groups; no trades never fabricate returns',()=>{
 const d=make(),x=study371(d,now);assert.equal(x.fresh,true);assert.equal(x.rows.length,10);assert.equal(x.active,0);assert.equal(x.rows[0].n,0);assert.equal(x.rows[0].net,null);assert.equal(x.rows[0].expected,24);
 d.entryExit370.cohorts.TRAIN['CRYPTO/LONG'].BASE_30=metric(2,20);
 d.entryExit370.cohorts.TRAIN['FX/SHORT'].BASE_30=metric(1,-5);
 const y=study371(d,now);assert.equal(y.rows[0].net,5);assert.equal(y.rows[0].stress,-5);assert.equal(y.rows[0].perOpportunity,15/24);
 assert.equal(study371(d,now,'CRYPTO/LONG').rows[0].net,10);assert.equal(study371(d,now,'ALL','HOLDOUT').rows[0].net,null);
});
test('unknown, stale or inconsistent study data not presented as success',()=>{
 const d=make();assert.equal(study371(d,now+180000).fresh,false);delete d.entryExit370.cohorts.TRAIN['CRYPTO/LONG'].BASE_30;assert.equal(study371(d,now).rows[0].n,null);
 delete d.entryExit370.candidates['FX/LONG'];assert.equal(study371(d,now).active,null);d.entryExit370.state='INCOMPLETE';assert.equal(study371(d,now).available,false);assert.equal(study371(null,now).rows[0].net,null);
});
test('market list retains 30 configured instruments and explicitly marks stale and price only',()=>{
 const d=make(),x=coverage371(d,now);assert.equal(x.rows.length,30);assert.equal(x.full,29);assert.equal(x.exceptions[0].symbol,'EURUSDT');
 const y=coverage371(d,now+180000);assert.equal(y.full,null);assert.equal(y.rows[0].direction,null);assert.equal(y.rows[0].coverage,'STALE');
 assert.equal(coverage371(null,now).total,30);
});
test('portfolio admission differs from independent SMART model, including stale data',()=>{
 const d=make();assert.equal(decisionScope371(d,now,'ETHUSDT').status,'Портфель #347: нет открытой позиции');
 assert.equal(decisionScope371(d,now,'ETHUSDT').rejection,'Недостаточный Net RR');assert.equal(decisionScope371(d,now,'ALGOUSDT').status,'Портфель #347: ожидает проверки');
 d.unifiedPilot.positions=[{symbol:'ETHUSDT',d:-1}];assert.equal(decisionScope371(d,now,'ETHUSDT').status,'Портфель #347: позиция SHORT');
 assert.equal(decisionScope371(d,now+180000,'ETHUSDT').status,'Нет свежей сверки #347');
});
test('trade filters preserve source records and separate currency groups',()=>{
 const h=[{symbol:'BTCUSDT',direction:'SHORT',netBeforeFunding:-1},{symbol:'XAUUSDT',direction:'LONG',netBeforeFunding:2},{symbol:'ALGOUSDT',direction:'LONG',netBeforeFunding:0},{symbol:'ETHUSDT',direction:'LONG',netBeforeFunding:null}];
 assert.deepEqual(tradeHistory371(h,{group:'CRYPTO',direction:'SHORT',result:'LOSS'}),[h[0]]);
 assert.deepEqual(tradeHistory371(h,{result:'WIN'}),[h[1]]);assert.deepEqual(tradeHistory371(h,{result:'FLAT'}),[h[2]]);assert.equal(h.length,4);
});
test('strategy cards render ten actual rows and functional phase/group filters',()=>{
 const old=globalThis.document;class Node{constructor(tag){this.tag=tag;this.children=[];this.textContent='';}append(...ns){this.children.push(...ns);}setAttribute(k,v){this[k]=v;}}
 globalThis.document={createElement:t=>new Node(t)};
 const flatten=n=>[n,...n.children.flatMap(flatten)];
 try{let g=null,p=null;const root=new Node('root');renderStudy371(root,make(),now,{onGroup:x=>g=x,onPhase:x=>p=x});const all=flatten(root);
 assert.equal(all.filter(n=>n.className==='mb371-strategy').length,10);assert.ok(all.some(n=>n.textContent==='MAKER · не допущен'));assert.ok(all.some(n=>n.textContent==='—'));
 const selects=all.filter(n=>n.tag==='select');selects[0].value='FX/LONG';selects[0].onchange();selects[1].value='HOLDOUT';selects[1].onchange();assert.equal(g,'FX/LONG');assert.equal(p,'HOLDOUT');
 }finally{if(old===undefined)delete globalThis.document;else globalThis.document=old;}
});

