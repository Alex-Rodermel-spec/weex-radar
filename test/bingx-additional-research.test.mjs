import test from 'node:test';
import assert from 'node:assert/strict';
import {authorizedResearch,historicalTest,historyRead,tradfiSave,tradfiRead} from '../lib/bingx-additional-research.mjs';
const at=1796740200000,now=1796760600000+120000,token='t'.repeat(40);
const env={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'research/bingx-market-adapter-20261208',BINGX_PHONE_TEST_TOKEN:token,BINGX_NTFY_TEST_TOPIC:'wr-'+'f'.repeat(32)};
const candidate={symbol:'ALGOUSDT',direction:'SHORT',candleCloseTime:at,gate:'PHONE_LONG_SHORT',actualHistoricalBookVerified:false,counts:{five:124,fifteen:124},quoteModel:'HISTORICAL_CLOSE_AND_ASSUMED_4BPS_SPREAD'};
function memory(){const rows=new Map();const writer=async(p,v)=>{if(rows.has(p))throw Error('conflict');rows.set(p,v);};const reader=async p=>rows.has(p)?{stream:new Response(rows.get(p)).body}:null;return {rows,writer,reader};}
test('Historical test uses actual qualifying replay only, explicitly non-market, and repeats return same receipt',async()=>{
 const m=memory();let sends=0;
 const fetchImpl=async(url,o)=>{sends++;const b=JSON.parse(o.body);assert.match(b.title,/ИСТОРИЧЕСКИЙ ТЕСТ/);assert.match(b.message,/НЕ ВХОД/);assert.match(b.message,/ALGOUSDT SHORT/);return new Response(JSON.stringify({...b,event:'message',id:'history-id',time:Math.floor(now/1000)}));};
 assert.equal(authorizedResearch('Bearer '+token,env),true);assert.equal(authorizedResearch('Bearer wrong',env),false);assert.equal(authorizedResearch('Bearer '+token,{...env,VERCEL_ENV:'production'}),false);
 const args={calculate:async()=>({candidate}),env,...m,fetchImpl,clock:()=>now};
 const no=await historicalTest({...args,calculate:async()=>({candidate:{...candidate,gate:'NO_SIGNAL'}})});assert.equal(no.state,'NO_QUALIFYING_HISTORICAL_SCENARIO');assert.equal(sends,0);assert.equal(m.rows.size,0);
 const a=await historicalTest(args);assert.equal(a.state,'RELAY_ACCEPTED');assert.equal(a.marketAlert,false);assert.equal(a.receiptVerified,true);assert.match(a.id,/^HIST-/);
 const b=await historicalTest({...args,calculate:async()=>{throw Error('Must not re-run');}});assert.equal(b.reused,true);assert.equal(b.id,a.id);assert.equal(b.ntfyId,a.ntfyId);assert.equal(sends,1);
 const r=await historyRead(m);assert.equal(r.identityMatches,true);assert.equal(r.journal.signalPermission,false);assert.equal(r.phoneVerified,false);assert.ok([...m.rows.keys()].every(p=>p.startsWith('bingx/research/historical-test/')));
});
test('TradFi journal isolated, stable observation ID and duplicate readback',async()=>{
 const m=memory(),slot=Math.floor(now/300000)*300000;
 const a=await tradfiSave({shard:0,slot,calculate:async()=>[{key:'XAU',symbol:'NCCOGOLD2USD-USDT',status:'OBSERVATION',latestClose:slot},{key:'XAG',symbol:'NCCOXAG2USD-USDT',status:'MARKET_CLOSED',latestClose:slot-300000}],...m,clock:()=>now});
 assert.equal(a.journalVerified,true);assert.match(a.rows[0].id,/^TF-/);assert.equal(a.rows[0].signalPermission,false);assert.equal(a.rows[0].marketPush,false);
 const b=await tradfiSave({shard:0,slot,calculate:async()=>{throw Error('no re-scan');},...m,clock:()=>now});assert.equal(b.reused,true);assert.equal(b.rows[0].id,a.rows[0].id);
 const r=await tradfiRead(now,m);assert.equal(r.latest.freshCount,1);assert.equal(r.latest.shards,1);assert.equal(r.latest.rows[1].status,'MARKET_CLOSED');assert.ok([...m.rows.keys()].every(p=>p.startsWith('bingx/research/tradfi/')));
});
