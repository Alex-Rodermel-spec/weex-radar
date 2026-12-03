import test from 'node:test';
import assert from 'node:assert/strict';
import {parseDiscoveryFeed,collectNewsDiscovery,NEWS_DISCOVERY_SOURCES} from '../lib/v110-news-discovery.mjs';
const now=Date.parse('2026-12-03T03:20:00Z');
const xml='<rss><channel><item><title>Michael Saylor &amp; BTC</title><link>https://news.google.com/rss/articles/test</link><pubDate>Thu, 03 Dec 2026 03:15:00 GMT</pubDate></item><item><title>future</title><link>https://example.com/future</link><pubDate>Thu, 03 Dec 2026 03:30:00 GMT</pubDate></item></channel></rss>';
test('candidate timestamps are explicitly unverified, never future',()=>{
 const rows=parseDiscoveryFeed(xml,NEWS_DISCOVERY_SOURCES[2],now);
 assert.equal(rows.length,1);assert.equal(rows[0].title,'Michael Saylor & BTC');
 assert.equal(rows[0].feedAgeSeconds,300);
 assert.equal(rows[0].primaryTimeVerified,false);
 assert.equal(rows[0].marketImpact,'UNKNOWN');
 assert.deepEqual(rows[0].researchWindowsMinutes,[1,5,10,15,30]);
});
test('deduplicates and reports unavailable sources independently',async()=>{
 const sources=NEWS_DISCOVERY_SOURCES.slice(0,3);
 const data=await collectNewsDiscovery({sources,clock:()=>now,fetchImpl:async url=>{
  if(url===sources[1].url)throw Error('offline');
  return {ok:true,text:async()=>xml};
 }});
 assert.equal(data.status,'PARTIAL');assert.equal(data.candidates.length,1);
 assert.equal(data.primaryTimesVerified,0);assert.equal(data.automaticPolling,false);
 assert.equal(data.changesLiveSignals,false);assert.equal(data.ordersSent,0);
});
test('malformed feed is not a successful empty result',async()=>{
 const data=await collectNewsDiscovery({sources:NEWS_DISCOVERY_SOURCES.slice(0,1),clock:()=>now,fetchImpl:async()=>({ok:true,text:async()=>'<html>blocked</html>'})});
 assert.equal(data.status,'UNAVAILABLE');
});

test('all 16 crypto projects have named discovery coverage including ALGO and quantum',()=>{
 const coverage=new Set(NEWS_DISCOVERY_SOURCES.flatMap(x=>x.assets));
 for(const a of ['BTC','ETH','XRP','SOL','ALGO','SHIB','DOGE','ZEC','PEPE','HYPE','BNB','ADA','LINK','SUI','AVAX','TRX'])assert.ok(coverage.has(a),a);
 const algo=NEWS_DISCOVERY_SOURCES.find(x=>x.id==='ALGO');
 assert.ok(new URL(algo.url).searchParams.get('q').includes('Algorand'));
 assert.ok(NEWS_DISCOVERY_SOURCES.find(x=>x.id==='Quantum-security').assets.includes('ALGO'));
});
