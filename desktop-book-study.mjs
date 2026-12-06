// Public book snapshot research. Resting orders are NOT executed pressure.
const n=x=>typeof x==='number'||typeof x==='string'&&x.trim()!==''?Number(x):NaN;
const pos=x=>Number.isFinite(x)&&x>0;
function levels(raw,descending){
 if(!Array.isArray(raw)||!raw.length||raw.length>200)return null;
 const a=raw.map(x=>Array.isArray(x)&&x.length===2?[n(x[0]),n(x[1])]:[]);
 if(a.some(x=>!pos(x[0])||!pos(x[1]))||new Set(a.map(x=>x[0])).size!==a.length)return null;
 return a.sort((a,b)=>descending?b[0]-a[0]:a[0]-b[0]);
}
export function normalizeBook(raw,receivedAt,requestMs){
 const bids=levels(raw?.bids,true),asks=levels(raw?.asks,false),id=n(raw?.lastUpdateId);
 if(!bids||!asks||bids[0][0]>=asks[0][0]||!Number.isSafeInteger(id)||id<0||!Number.isSafeInteger(receivedAt)||!Number.isFinite(requestMs)||requestMs<0||requestMs>2500)return null;
 const mid=(bids[0][0]+asks[0][0])/2,spreadBps=10000*(asks[0][0]-bids[0][0])/mid;
 // Same price band and equal coverage on both sides; no extrapolation beyond returned levels.
 const band=10,lo=mid*(1-band/10000),hi=mid*(1+band/10000);
 const covered=bids.at(-1)[0]<=lo&&asks.at(-1)[0]>=hi;
 const b=bids.filter(x=>x[0]>=lo),a=asks.filter(x=>x[0]<=hi),sum=x=>x.reduce((s,[p,q])=>s+p*q,0);
 const bid=sum(b),ask=sum(a),share=covered&&bid+ask>0?100*bid/(bid+ask):null;
 const wall=x=>{if(x.length<5)return null;const sizes=x.map(([p,q])=>p*q).sort((a,b)=>a-b),med=sizes[Math.floor(sizes.length/2)];const max=x.reduce((s,z)=>z[0]*z[1]>s[0]*s[1]?z:s);return med>0&&max[0]*max[1]>=5*med?{price:max[0],size:max[1],multiple:max[0]*max[1]/med}:null};
 return {receivedAt,requestMs,lastUpdateId:id,mid,spreadBps,bandBps:band,covered,bidShare:share,bidWall:covered?wall(b):null,askWall:covered?wall(a):null,notTrade:true};
}
export function jointBookContext(book,live,structure,now){
 if(!book||book.notTrade!==true||!Number.isSafeInteger(book.receivedAt)||now-book.receivedAt>10000||book.receivedAt>now+1000||!Number.isFinite(book.bidShare)||book.bidShare<0||book.bidShare>100||!live||!Number.isSafeInteger(live.end)||Math.abs(book.receivedAt-live.end)>3000||now-live.end>15000||live.end>now+1000)return null;
 const resting=book.bidShare>=60?'BUY':book.bidShare<=40?'SELL':'BALANCED';
 const executed=live.buy>=55?'BUY':live.buy<=45?'SELL':'BALANCED';
 const price=live.move>=10?'UP':live.move<=-10?'DOWN':'FLAT';
 return {resting,executed,price,structure:['LONG','SHORT','NEUTRAL'].includes(structure)?structure:'UNKNOWN',skewMs:Math.abs(book.receivedAt-live.end),notTrade:true};
}
