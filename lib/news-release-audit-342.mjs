// #342 publisher-time audit. Official publication != time of the underlying event.
import {officialLink} from './news-memory.mjs';
const DAY=86400000;
export function officialRelease(e,now){
 const url=officialLink(e);if(!url||!e.primaryPageVerified||!Number.isSafeInteger(e.primaryPagePublishedAt)||!Number.isSafeInteger(e.feedPublishedAt)||!Number.isSafeInteger(e.firstSeenAt))return null;
 const t=e.primaryPagePublishedAt;
 if(t>e.firstSeenAt||e.firstSeenAt>now||Math.abs(t-e.feedPublishedAt)>60000)return null;
 const p=new URL(url).pathname;
 // Limit to documented publisher paths. Speeches, summaries, calendars or
 // media reports do not establish the underlying event time.
 const ok=e.sourceId==='FED'&&/^\/newsevents\/pressreleases\/.+\.htm$/i.test(p)
  ||e.sourceId==='SEC'&&/^\/newsroom\/press-releases\/.+/i.test(p)
  ||['ECB-PRESS','ECB-STATS'].includes(e.sourceId)&&/^\/press\/pr\/date\/.+\.en\.html$/i.test(p)
  ||['BLS-CPI','BLS-JOBS'].includes(e.sourceId)&&/^\/news\.release\/(?:cpi|empsit)\.nr0\.htm$/i.test(p);
 if(!ok)return null;
 return {id:e.id,source:e.sourceId,publishedAt:t,firstSeenAt:e.firstSeenAt,latencySeconds:Math.floor((e.firstSeenAt-t)/1000),scope:'OFFICIAL_DOCUMENT_PUBLICATION',underlyingEventTime:null};
}
export function newsTimingView(memory,now){
 const events=(memory?.events??[]).filter(e=>Number.isSafeInteger(e.firstSeenAt)&&e.firstSeenAt<=now&&now-e.firstSeenAt<=DAY);
 const official=events.filter(officialLink),release=official.map(e=>officialRelease(e,now)).filter(Boolean);
 const latency=release.map(e=>e.latencySeconds).sort((a,b)=>a-b);
 return {policy:'news-timing-342-v1',state:release.length?'VERIFIED_PUBLICATIONS':'NO_MATCHED_RELEASES',discovered:events.length,officialCandidates:official.length,publicationMatches:official.filter(e=>e.primaryPageVerified===true).length,verifiedReleasePublications:release.length,verifiedUnderlyingEvents:0,medianLatencySeconds:latency.length?latency[Math.floor(latency.length/2)]:null,latest:release.sort((a,b)=>b.publishedAt-a.publishedAt).slice(0,20),polling:'One official source per five-minute cycle; six sources, nominal rotation 30 minutes. Not a real-time guarantee.',notTrade:true,automaticPromotion:false};
}
