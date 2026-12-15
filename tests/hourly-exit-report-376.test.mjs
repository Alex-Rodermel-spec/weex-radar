import test from 'node:test';
import assert from 'node:assert/strict';
import {saveHourlyExit376,hourlyExitStatus376,scheduledHour376} from '../lib/hourly-exit-report-376.mjs';
const T=Date.UTC(2026,11,15,15,55),M=60000;
function store(){const m=new Map();return {m,read:async k=>m.has(k)?{stream:new Response(m.get(k)).body}:null,write:async(k,v)=>{if(m.has(k))throw Error('already exists');m.set(k,v);}};}
const report={state:'COMPLETE_DIAGNOSTIC',matched:2,notTrade:true,ordersSent:0,automaticPromotion:false};
test('hourly exit result survives log absence and duplicate execution',async()=>{const s=store();assert.equal(scheduledHour376(T+M),T);assert.equal((await saveHourlyExit376(report,T+M,s)).state,'READBACK_VERIFIED');assert.equal((await saveHourlyExit376({...report,matched:7},T+2*M,s)).state,'READBACK_VERIFIED');const a=await hourlyExitStatus376(T+2*M,s);assert.equal(a.state,'OBSERVED');assert.equal(a.report.matched,2);const b=await hourlyExitStatus376(T+61*M,s);assert.equal(b.state,'CURRENT_REPORT_NOT_OBSERVED');assert.equal(b.lastReport.report.matched,2);});
test('hourly exit report rejects unexpected trade actions, time and tampering',async()=>{const s=store();assert.equal((await saveHourlyExit376({...report,ordersSent:1},T,s)).state,'NOT_SCHEDULED');assert.equal((await saveHourlyExit376(report,T+15*M,s)).state,'NOT_SCHEDULED');await saveHourlyExit376(report,T,s);const k=[...s.m.keys()][0];s.m.set(k,s.m.get(k).replace('"matched":2','"matched":7'));assert.equal((await hourlyExitStatus376(T,s)).state,'CURRENT_REPORT_NOT_OBSERVED');});
