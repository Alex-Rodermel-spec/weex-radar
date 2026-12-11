import test from 'node:test';
import assert from 'node:assert/strict';
import {selectNews,dispatchNews} from '../lib/news-ntfy-transport.mjs';
const now=Date.parse('2026-12-03T07:30:00Z');
const annotation={eventId:'verified-example-001',primaryTimeVerified:true,material:true,publishedAt:'2026-12-03T07:00:00Z',sourceUrl:'https://www.sec.gov/example',summaryRu:'Проверенный пример для теста, не реальная новость.',assets:['BTC']};
const comment=(x={},extra={})=>({user:{login:'Alex-Rodermel-spec'},author_association:'OWNER',created_at:'2026-12-03T07:10:00Z',body:'NEWS_RADAR_NTFY_V1 '+JSON.stringify({...annotation,...x}),...extra});
test('only fresh material owner annotations qualify',()=>{
 assert.equal(selectNews([comment(),comment()],now).length,1);
 for(const c of [comment({primaryTimeVerified:false}),comment({material:false}),comment({publishedAt:'2026-12-02T07:00:00Z'}),comment({sourceUrl:'https://news.google.com/rss/abc'}),comment({}, {user:{login:'other'}})])assert.equal(selectNews([c],now).length,0);
});
test('empty news never contacts ntfy',async()=>{
 let calls=0;const r=await dispatchNews({topic:'private-test-topic-example',now,fetchImpl:async()=>{calls++;return {ok:true,text:async()=>'[]'}}});
 assert.equal(r.status,'NO_VERIFIED_NEWS');assert.equal(calls,1);
});
test('history failure blocks delivery and duplicates are not sent',async()=>{
 const c=comment(),sequence=selectNews([c],now)[0].sequenceId,topic='private-test-topic-example';
 let calls=0;
 const r=await dispatchNews({topic,now,fetchImpl:async()=>{calls++;return {ok:true,text:async()=>calls===1?JSON.stringify([c]):JSON.stringify({event:'message',topic,sequence_id:sequence})}}});
 assert.equal(r.sent,0);assert.equal(r.duplicates,1);assert.equal(calls,2);
 await assert.rejects(dispatchNews({topic,now,fetchImpl:async url=>url.includes('github')?{ok:true,text:async()=>JSON.stringify([c])}:{ok:false}}),/HISTORY_UNAVAILABLE/);
});

test('verified ALGO and other covered crypto assets can pass delivery validation',()=>{
 for(const asset of ['ALGO','ADA','LINK','SUI','AVAX','SHIB','PEPE'])assert.equal(selectNews([comment({assets:[asset]})],now).length,1,asset);
 assert.equal(selectNews([comment({assets:['UNKNOWN']})],now).length,0);
});

test('official publication is visibly distinct, sent at most once per relay history',async()=>{
 const topic='private-test-topic-example',official={sequenceId:'official-1234567890',url:'https://www.sec.gov/example',summary:'Официальная публикация. Влияние не подтверждено.',publishedAt:now-60000,assets:['BTC'],officialPublication:true};
 let sent=[];
 const r=await dispatchNews({topic,now,officialCandidates:[official,official],fetchImpl:async(url,options)=>{
  if(url.includes('github'))return {ok:true,text:async()=>'[]'};
  if(options.method==='POST'){sent.push(JSON.parse(options.body));return {ok:true}}
  return {ok:true,text:async()=>''};
 }});
 assert.equal(r.sent,1);assert.equal(sent.length,1);
 assert.match(sent[0].title,/ОФИЦИАЛЬНАЯ ПУБЛИКАЦИЯ/);
 assert.match(sent[0].message,/Не торговый сигнал/);
});
