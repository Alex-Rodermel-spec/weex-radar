import test from 'node:test';
import assert from 'node:assert/strict';
import {cockpitView,tradeNetPct,signedPct,renderCockpit} from '../mobile-cockpit-369.mjs';
import {livePaperView,paintPaperLive} from '../paper-live-view.mjs';
const now=1800000000000;
const make=()=>({state:'FRESH',completedAt:now-1000,commit:'abcdef0',unifiedPilot:{policy:'weex-unified-paper-347-v1',notTrade:true,ordersSent:0,initial:250,balanceBeforeFunding:249,trades:2,wins:1,losses:1,cycles:12,missingCycles:0,history:[{symbol:'BTCUSDT',direction:'LONG',netBeforeFunding:2,costBps:20,notional:100},{symbol:'XAUUSDT',direction:'SHORT',netBeforeFunding:-3,costBps:40,notional:100}],positions:[],pending:[]},marketProfiles:{state:'SHADOW',phase:'TRAIN',cycles:5,cohorts:{TRAIN:{'CRYPTO/LONG':{BASE_30:{measured:2},ATR_COST:{measured:1,expected:3,paired:2,pairedNet:8}}}},candidates:{}},profileReplay:{state:'EXACT_STATE_MATCH',slot:now-60000},ledgerEvidence:{archive:{state:'READBACK_VERIFIED',rotationRequired:true,independentBackup:false,verifiedCount:2}},astra:{state:'REVIEW_RECEIVED',lastReview:{state:'REVIEW_RECEIVED',at:now-60000,review:{finding:'Test',limitation:'Limit',nextTest:'Next'}}}});
test('cockpit separates USD history, eight research cohorts and evidence',()=>{
 const x=cockpitView(make(),now);assert.equal(x.fresh,true);assert.equal(x.groups.length,4);assert.equal(x.groups.flatMap(g=>g.directions).length,8);
 assert.equal(x.groups[0].directions[0].net,2);assert.equal(x.groups[0].directions[0].pairedLift,4);
 assert.equal(x.groups.find(g=>g.group==='METALS').directions[1].net,-3);
 assert.equal(x.groups.find(g=>g.group==='FX').directions[0].net,null);
 assert.equal(x.pilot.winRate,50);assert.equal(x.pilot.returnPct,-.4);assert.equal(x.pilot.net,-1);
 assert.ok(Math.abs(x.pilot.cost-.6)<1e-8);assert.ok(Math.abs(x.pilot.gross+.4)<1e-8);
 assert.equal(x.measured,null);assert.equal(x.replay.state,'EXACT_STATE_MATCH');
 assert.equal(x.active,0);assert.equal(x.archive.backup,false);assert.equal(x.astra.currentReview,true);
});
test('stale or absent evidence never becomes current proof',()=>{
 const x=cockpitView(make(),now+5*60000);assert.equal(x.fresh,false);assert.equal(x.replay.state,'STALE');assert.equal(x.astra.currentReview,false);
 assert.equal(cockpitView(null,now).available,false);assert.equal(cockpitView(null,now).pilot,null);
 const d=make();d.unifiedPilot.history.pop();assert.equal(cockpitView(d,now).pilot.gross,null);
 delete d.profileReplay;assert.equal(cockpitView(d,now).replay.state,'NOT_CHECKED');
});
test('trade return uses notional, not leveraged margin',()=>{
 assert.equal(tradeNetPct(2,100),2);assert.equal(tradeNetPct(-1,200),-.5);assert.equal(tradeNetPct(2,0),null);assert.equal(signedPct(null),'—');
 const d=make();d.unifiedPilot.positions=[{id:'p',symbol:'BTCUSDT',d:1,entryAt:now-10000,entryPrice:100,notional:100,cost:20,mark:101,markNetBeforeFunding:.8}];
 const q=new Map([['BTCUSDT',{symbol:'BTCUSDT',source:'WS',price:102,at:now}]]);
 const v=livePaperView(d,q,now);assert.ok(Math.abs(v.positions[0].netPct-1.8)<1e-9);
 const node={dataset:{paperLiveRole:'return'},closest:()=>({dataset:{paperLiveId:'p'}}),classList:{remove(){},add(){}},textContent:''};
 paintPaperLive({querySelectorAll:()=>[node]},v);assert.equal(node.textContent,'+1.80%');
});
test('render cockpit safely as text with refresh control and legacy status not faked',()=>{
 const old=globalThis.document;class Node{constructor(tag){this.tag=tag;this.children=[];this.textContent='';}append(...ns){this.children.push(...ns);}}
 const flatten=n=>[n,...n.children.flatMap(flatten)];globalThis.document={createElement:t=>new Node(t)};
 try{let clicks=0;const root=new Node('root');renderCockpit(root,make(),now,{refresh:()=>clicks++});const all=flatten(root);
 assert.ok(all.some(n=>n.textContent==='Прогон не подтверждён'));assert.ok(all.some(n=>n.textContent==='8 ГРУПП · РЕЗУЛЬТАТ #347 / TRAIN'));
 all.find(n=>n.tag==='button').onclick();assert.equal(clicks,1);
 }finally{if(old===undefined)delete globalThis.document;else globalThis.document=old;}
});
