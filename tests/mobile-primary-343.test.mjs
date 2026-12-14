import test from 'node:test';
import assert from 'node:assert/strict';
import {primaryPaperView,usd} from '../mobile-brain-view.mjs';
const legacy={allSignals:{balance:234.29,initialEur:250}};
const p={policy:'weex-mega-paper-341-v1',state:'RUNNING',notTrade:true,ordersSent:0,initial:250,balanceBeforeFunding:250,equityBeforeFunding:250,cycles:66,missingCycles:0,trades:0,history:[]};
test('primary USD never substitutes EUR legacy',()=>{assert.equal(primaryPaperView(legacy),null);const r=primaryPaperView({...legacy,megaPaper:p});assert.equal(r.balance,250);assert.equal(r.net,0);assert.equal(r.cycles,66);assert.match(usd(r.balance),/USD|\$/);assert.doesNotMatch(usd(r.balance),/€/);});
test('checkpoint missing remains missing',()=>{const r=primaryPaperView({megaPaper:{...p,state:'CHECKPOINT_LOST',balanceBeforeFunding:null}});assert.equal(r.balance,null);assert.equal(r.net,null);assert.equal(usd(r.balance),'—');});
test('only explicit paper ledger accepted',()=>{assert.equal(primaryPaperView({megaPaper:{...p,ordersSent:1}}),null);assert.equal(primaryPaperView({megaPaper:{...p,notTrade:false}}),null);});
