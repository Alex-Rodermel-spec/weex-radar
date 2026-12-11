import test from 'node:test';
import assert from 'node:assert/strict';
import {acceptsRestartSlot,restartWindow,RADAR_SLOT,ORIGINAL_PILOT_END} from '../lib/bingx-radar-window.mjs';
import {pcStatus} from '../lib/bingx-pc-retest-journal.mjs';
import preview from '../api/bingx-market-preview.mjs';
const from=Date.parse('2026-12-10T18:00:00Z'),until=from+12*RADAR_SLOT;
const env={BINGX_RADAR_LIVE_FROM:'2026-12-10T18:00:00Z',BINGX_RADAR_LIVE_UNTIL:'2026-12-10T19:00:00Z'};
test('one hour at most, start and stop aligned, fail closed without configuration',()=>{
 const w=restartWindow(env);
 assert.deepEqual(w,{from,until});
 assert.equal(restartWindow({}),null);
 assert.equal(restartWindow({...env,BINGX_RADAR_LIVE_UNTIL:'2026-12-10T19:05:00Z'}),null);
 assert.equal(restartWindow({...env,BINGX_RADAR_LIVE_FROM:'2026-12-10T18:01:00Z'}),null);
 assert.equal(acceptsRestartSlot(from,from-1,w),false);
 for(let i=0;i<12;i++){const slot=from+i*RADAR_SLOT;assert.equal(acceptsRestartSlot(slot,slot+6000,w),true);}
 assert.equal(acceptsRestartSlot(until,until,w),false);
 assert.equal(acceptsRestartSlot(from,from+RADAR_SLOT,w),false);
});
test('terminal reads a new cycle, preserves archive and rejects gaps/future',async()=>{
 const paths=[],reader=async path=>{paths.push(path);return null;};
 assert.equal((await pcStatus({now:from-1,reader,env})).slot,ORIGINAL_PILOT_END-RADAR_SLOT);
 paths.length=0;
 const r=await pcStatus({now:from+6000,reader,env});
 assert.equal(r.slot,from);assert.equal(r.archived,false);assert.equal(r.pending,true);
 assert.ok(paths.some(p=>p.endsWith('/scheduled/'+from+'/0.json')));
 assert.equal(paths.some(p=>p.includes('/scheduled/'+(from-RADAR_SLOT)+'/')),false);
 await assert.rejects(pcStatus({slot:from-RADAR_SLOT,now:from+6000,reader,env}),/INVALID_SLOT/);
 const old=await pcStatus({slot:ORIGINAL_PILOT_END-RADAR_SLOT,now:from+1,reader,env});
 assert.equal(old.archived,true);
 const stop=await pcStatus({now:until,reader,env});
 assert.equal(stop.slot,until-RADAR_SLOT);assert.equal(stop.archived,true);assert.equal(stop.pending,false);
});
test('actual scheduled API refuses a fresh slot if restart not configured',async()=>{
 const now=Date.now();
 const s=Math.floor(now/RADAR_SLOT)*RADAR_SLOT;
 const res={code:0,body:null,setHeader(){},status(code){this.code=code;return this;},json(body){this.body=body;return this;}};
 await preview({method:'POST',headers:{},query:{mode:'cycle',slot:String(Math.max(s,ORIGINAL_PILOT_END)),shard:'0'}},res);
 assert.equal(res.code,403);assert.equal(res.body.state,'RADAR_WINDOW_CLOSED');
});
test('continuous mode is explicit, never resumes an old slot, and keeps reading after an hour',async()=>{
 const persistent={...env,BINGX_RADAR_CONTINUOUS:'1',BINGX_RADAR_CONTINUOUS_FROM:'2026-12-10T18:00:00Z'};
 const w=restartWindow(persistent);
 assert.equal(w.from,from);assert.equal(w.until,Infinity);
 assert.equal(acceptsRestartSlot(from-RADAR_SLOT,from-RADAR_SLOT,w),false);
 assert.equal(acceptsRestartSlot(until+RADAR_SLOT,until+RADAR_SLOT+1000,w),true);
 assert.equal(restartWindow({...persistent,BINGX_RADAR_CONTINUOUS_FROM:'invalid'}),null);
 assert.notEqual(restartWindow({...persistent,BINGX_RADAR_CONTINUOUS:'0'}).until,Infinity);
 const pc=await pcStatus({now:until+RADAR_SLOT+1000,reader:async()=>null,env:persistent});
 assert.equal(pc.slot,until+RADAR_SLOT);assert.equal(pc.archived,false);assert.equal(pc.continuous,true);assert.equal(pc.pilotEndExclusive,null);
});
