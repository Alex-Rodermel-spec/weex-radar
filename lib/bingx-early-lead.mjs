// Fixed-window historical comparison; no order, notifications or policy changes.
export function matchEarlyRadar(early,radar,start,end,window=15*60000){
 const used=new Set(),matches=[],missed=[],unconfirmed=[],pending=[];
 for(const r of radar){const e=early.find((x,i)=>!used.has(i)&&x.direction===r.direction&&x.at>=r.at-window&&x.at<=r.at-60000);
  if(e){const i=early.indexOf(e);used.add(i);matches.push({earlyAt:e.at,radarAt:r.at,direction:r.direction,leadSeconds:(r.at-e.at)/1000})}else if(r.at>=start+window)missed.push(r);
 }
 for(const [i,e] of early.entries())if(!used.has(i)){if(e.at+window>end)pending.push(e);else unconfirmed.push(e)}
 return {early:early.length,radar:radar.length,matched60:matches.length,unconfirmed:unconfirmed.length,pending:pending.length,missed:missed.length,leftCensored:radar.length-matches.length-missed.length,matches,unconfirmedEvents:unconfirmed,pendingEvents:pending,missedEvents:missed};
}
