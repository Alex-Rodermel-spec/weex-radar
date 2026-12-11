import test from 'node:test';
import assert from 'node:assert/strict';
import {officialPublicationCandidates,collectScheduledNews} from '../lib/news-scheduled-collector.mjs';
const now=Date.parse('2026-12-04T03:30:00Z');
const row={sourceId:'FED',sourceKind:'OFFICIAL_FEED',title:'Federal Open Market Committee statement',url:'https://www.federalreserve.gov/newsevents/example.htm',feedPublishedAt:'2026-12-04T03:00:00Z',observedAt:'2026-12-04T03:20:00Z',possibleAssets:['BTC']};
test('only allowlisted timely relevant official publications get notices',()=>{
 const r=officialPublicationCandidates([row,row],now);
 assert.equal(r.length,1);assert.equal(r[0].officialPublication,true);
 assert.match(r[0].summary,/не подтверждены/);
 for(const x of [{sourceKind:'MEDIA_DISCOVERY'},{url:'https://www.federalreserve.gov.evil.test/a'},{title:'Routine employee notice'},{feedPublishedAt:'2026-12-03T03:00:00Z'},{observedAt:'2026-12-04T04:00:00Z'}])
  assert.equal(officialPublicationCandidates([{...row,...x}],now).length,0);
});
test('collector reports GTA discovery but does not treat it as verified',async()=>{
 const r=await collectScheduledNews({clock:()=>now,discover:async()=>({status:'PARTIAL',sources:[{id:'FED',status:'FETCHED',count:1}],candidates:[row,{...row,sourceId:'GTA6',sourceKind:'MEDIA_DISCOVERY',possibleAssets:['GTA6']}]})});
 assert.equal(r.diagnostics.gtaCandidates,1);
 assert.equal(r.diagnostics.originalEventsVerified,0);
 assert.equal(r.official.length,1);
 assert.equal(r.diagnostics.changesLiveSignals,false);
});
