import test from 'node:test';
import assert from 'node:assert/strict';
import {cycle,confirmedPhoneText} from '../lib/bingx-cycle-preview.mjs';
const at=Date.parse('2026-12-10T16:00:00Z'),now=at+30000,token='t'.repeat(40),topic='wr-'+'f'.repeat(32);
const make=(direction='LONG')=>({symbol:'BTCUSDT',status:'OK',observedAt:now,confirmation:{gate:'PHONE_LONG_SHORT',direction},evidence:{closedOnly:true,sameExchangeTimeframeCloseMatched:true,five:{time:at-300000,closeTime:at,open:100,high:101,low:99,close:100,volume:12}},radar:{entrySnapshot:{direction,candleCloseTime:at,entry:100,stop:direction==='LONG'?98:102,target:direction==='LONG'?104:96,bid:99.98,ask:100.02,quoteAt:now}}});
const quote=(row,price=100)=>({...row,quoteFresh:true,book:{bid:price-0.01,ask:price+0.01,exchangeTime:now}});
async function exercise({direction='LONG',price=100,omit=false,stale=false,enabled=true}={}){
 const row=make(direction),q=quote(row,price),sent=[];if(omit)delete row.radar.entrySnapshot;if(stale)q.book.exchangeTime=now-11000;
 const saved=new Map([['bingx/research/e2e/20261208-btc-phone-01/receipt.json',JSON.stringify({relayAccepted:true,configuredPhoneTopicUsed:true,ntfyId:'mock-ack'})]]);
 const write=async(p,v)=>{if(saved.has(p))throw Error('conflict');saved.set(p,v);};
 const read=async p=>saved.has(p)?{stream:new Response(saved.get(p)).body}:null;
 const fetchImpl=async(url,o)=>{const b=JSON.parse(o.body);sent.push(b);return new Response(JSON.stringify({...b,event:'message',id:'mock-post'}));};
 const args={calculate:async()=>[row],verifyBeforePush:async()=>q,env:{VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'research/bingx-market-adapter-20261208',BINGX_PHONE_TEST_TOKEN:token,BINGX_NTFY_TEST_TOPIC:topic,BINGX_SHADOW_MARKET_ENABLED:enabled?'1':'0',BINGX_PHONE_ACK_ID:'mock-ack'},clock:()=>now,write,read,fetchImpl,authorization:'Bearer '+token,scheduledAt:at,shard:0,fullCardOnly:true};
 const first=await cycle(args),repeat=await cycle(args);
 return {result:first.results[0],repeat,sent,q};
}
for(const direction of ['LONG','SHORT'])test(direction+' sends one card with same ID, no duplicate',async()=>{
 const {result,repeat,sent,q}=await exercise({direction});
 assert.equal(result.delivery,'RELAY_ACCEPTED');assert.equal(repeat.reused,true);assert.equal(sent.length,1);
 assert.ok(sent[0].message.includes('ID: '+result.id));
 assert.match(sent[0].message,/Зона:/);assert.match(sent[0].message,/SL \/ отмена:/);assert.match(sent[0].message,/Действует до:/);
 assert.doesNotMatch(sent[0].message,/НЕ ОТПРАВЛЕНО/);
 assert.equal(confirmedPhoneText(result,q,now),sent[0].message);
});
for(const f of [{price:101},{omit:true},{stale:true},{enabled:false}])test('no send if '+JSON.stringify(f),async()=>{
 const {sent,result}=await exercise(f);assert.equal(sent.length,0);
 assert.equal(result.delivery,f.enabled===false?'NOT_ENABLED':'ENTRY_CARD_OR_ZONE_UNVERIFIED');
});
