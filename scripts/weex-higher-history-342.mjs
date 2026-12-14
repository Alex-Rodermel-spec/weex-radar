// Public historical archive, native closed H4 and D1, derived complete UTC Monday W1.
import fs from 'node:fs/promises';
const DAY=86400000,H4=DAY/6,END=Date.parse('2026-12-14T00:00:00Z'),HOST='https://api-contract.weex.com/capi/v3/market/historyKlines?';
const SYMBOLS=['BTC','ETH','SOL','BNB','XAU','DOGE','ALGO','ZEC','ADA','HYPE','TRX','1000SHIB'].map(x=>x+'USDT');
const out=process.argv[2]??'history342';await fs.mkdir(out,{recursive:true});
let next=0,requests=0;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function get(params){let error;for(let i=0;i<2;i++){const at=Math.max(Date.now(),next);next=at+300;await sleep(Math.max(0,at-Date.now()));requests++;try{const r=await fetch(HOST+new URLSearchParams(params),{signal:AbortSignal.timeout(10000),redirect:'error'});if(!r.ok)throw Error('HTTP '+r.status);const j=await r.json(),rows=Array.isArray(j)?j:j.data;if(!Array.isArray(rows))throw Error('FORMAT');return rows;}catch(e){error=e;}}throw error;}
const num=x=>(typeof x==='number'||typeof x==='string'&&x.trim()!=='')&&Number.isFinite(Number(x));
function parse(raw,from,to,dt){
 if(!Array.isArray(raw)||raw.length<7||!raw.slice(0,7).every(num))return null;
 const [t,o,h,l,c,v,e]=raw.slice(0,7).map(Number);
 if(!Number.isSafeInteger(t)||t%dt||t<from||t+dt>to||![t+dt,t+dt-1].includes(e)||Math.min(o,h,l,c)<=0||h<Math.max(o,c,l)||l>Math.min(o,c,h)||v<0)return null;
 return {t,o,h,l,c,v};
}
async function collect(symbol,interval,dt,days){
 const from=END-days*DAY,map=new Map(),failures=[],invalid=0;let bad=invalid;
 const chunk=Math.min(100*dt,25*DAY);
 for(let a=from;a<END;a+=chunk){
  const b=Math.min(END,a+chunk);
  try{const rows=await get({symbol,interval,startTime:a,endTime:b-1,limit:100,priceType:'LAST'});
   for(const raw of rows){const x=parse(raw,a,b,dt);if(!x){bad++;continue;}if(map.has(x.t)&&JSON.stringify(map.get(x.t))!==JSON.stringify(x))map.set(x.t,null);else if(!map.has(x.t))map.set(x.t,x);}
  }catch(e){failures.push({from:a,to:b,error:String(e)});}
 }
 const bars=[...map.values()].filter(Boolean).sort((a,b)=>a.t-b.t);
 let longest=0,tail=0,prev=null;for(const b of bars){tail=prev===b.t-dt?tail+1:1;longest=Math.max(longest,tail);prev=b.t;}
 return {symbol,interval,from,to:END,bars,failures,invalid:bad,expected:(END-from)/dt,missing:(END-from)/dt-bars.length,longest,tail:prev===END-dt?tail:0,notTrade:true};
}
function weekly(d){const m=new Map(d.bars.map(b=>[b.t,b])),bars=[];const offset=4*DAY,step=7*DAY;
 for(let t=Math.ceil((d.from-offset)/step)*step+offset;t+step<=END;t+=step){const a=Array.from({length:7},(_,i)=>m.get(t+i*DAY));if(a.some(b=>!b))continue;bars.push({t,o:a[0].o,h:Math.max(...a.map(b=>b.h)),l:Math.min(...a.map(b=>b.l)),c:a[6].c,v:a.reduce((s,b)=>s+b.v,0)});}
 return bars;
}
const summaries=[];let cursor=0;
await Promise.all(Array.from({length:5},async()=>{while(cursor<SYMBOLS.length){const symbol=SYMBOLS[cursor++];const h=await collect(symbol,'4h',H4,365),d=await collect(symbol,'1d',DAY,730),w=weekly(d);
 await fs.writeFile(out+'/'+symbol+'.json',JSON.stringify({symbol,h4:h,d1:d,w1:w,notTrade:true}));
 const row={symbol,h4:h.bars.length,h4Expected:h.expected,h4Tail:h.tail,h4Missing:h.missing,d1:d.bars.length,d1Expected:d.expected,d1Tail:d.tail,w1:w.length,failed:h.failures.length+d.failures.length,exampleFailure:[...h.failures,...d.failures][0]?.error??null,invalid:h.invalid+d.invalid};summaries.push(row);console.log('HISTORY342_SYMBOL '+JSON.stringify(row));}}));
const summary={symbols:summaries.sort((a,b)=>a.symbol.localeCompare(b.symbol)),requests,notTrade:true,notes:'Missing bars not filled; noncrypto holidays not inferred. No actual fills, orderbook or historical funding included. Weekly derived from complete 7 daily bars only.'};
await fs.writeFile(out+'/manifest.json',JSON.stringify(summary,null,2));console.log('HISTORY342_SUMMARY '+JSON.stringify(summary));
if(!summaries.some(s=>s.h4>0&&s.d1>0))process.exitCode=2;
