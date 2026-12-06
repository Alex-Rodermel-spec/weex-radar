// Local MEMORY archive: observed public market snapshots only. No account data.
// Fixed caps; store persists across reloads on same browser/origin.
import {jointBookContext} from './desktop-book-study.mjs';
import {pressureDelta} from './desktop-pressure-sync.mjs';
const DAY=86400000,MAX=10000,TTL=7*DAY;
const finite=Number.isFinite;
export function memoryRecord({symbol,interval,live,closed,book,structure,previous,now}){
 if(typeof symbol!=='string'||!/^[A-Z0-9]{2,20}USDT$/.test(symbol)||!live||!closed||!book||!Number.isSafeInteger(now))return null;
 const context=jointBookContext(book,live,structure?.bias,now);
 if(!context||closed.end!==live.start||structure?.at!==closed.end)return null;
 const wall=w=>w&&finite(w.price)&&finite(w.size)&&finite(w.multiple)?{price:w.price,size:w.size,multiple:w.multiple}:null;
 const b={at:book.receivedAt,id:book.lastUpdateId,mid:book.mid,spreadBps:book.spreadBps,bidShare:book.bidShare,bidWall:wall(book.bidWall),askWall:wall(book.askWall)};
 if(![b.mid,b.spreadBps,b.bidShare].every(finite))return null;
 const comparable=previous&&previous.symbol===symbol&&previous.interval===interval&&previous.book.at<b.at&&b.at-previous.book.at<=15000;
 const changes={};
 for(const k of ['bidWall','askWall']){
  const p=comparable?previous.book[k]:null,q=b[k];
  changes[k]=!comparable?'UNKNOWN':!p&&!q?'NONE':!p?'APPEARED':!q?'NO_LONGER_LARGEST':p.price!==q.price?'LARGEST_LEVEL_CHANGED':p.size!==q.size?'SIZE_CHANGED':'UNCHANGED';
 }
 // Delta is recorded only when caller supplies matched same-feed snapshots.
 const delta=comparable&&previous?.rawLive&&live.raw?pressureDelta(previous.rawLive,live.raw,interval,now):null;
 return {id:symbol+':'+interval+':'+b.at,at:b.at,symbol,interval,live:{start:live.start,end:live.end,buy:live.buy,move:live.move,state:live.state},closed:{start:closed.start,end:closed.end,buy:closed.buy,move:closed.move,state:closed.state},book:b,structure:{at:structure.at,bias:structure.bias},context,changes,delta,rawLive:live.raw??null,notTrade:true};
}
export function openMemory(indexedDBImpl=globalThis.indexedDB){
 return new Promise((resolve,reject)=>{
  if(!indexedDBImpl)return reject(Error('INDEXED_DB_UNAVAILABLE'));
  const r=indexedDBImpl.open('weex-public-memory-v1',1);
  r.onupgradeneeded=()=>{const store=r.result.createObjectStore('snapshots',{keyPath:'id'});store.createIndex('at','at');};
  r.onerror=()=>reject(r.error);r.onsuccess=()=>resolve(r.result);
 });
}
export async function saveMemory(db,row,now=Date.now()){
 if(!row||row.notTrade!==true||!Number.isSafeInteger(row.at)||row.at>now+1000||now-row.at>15000)throw Error('INVALID_MEMORY_ROW');
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('snapshots','readwrite'),s=tx.objectStore('snapshots'),idx=s.index('at');
  let remaining=0;s.put(row);
  const c=s.count();c.onsuccess=()=>{remaining=c.result;const cursor=idx.openCursor();cursor.onsuccess=()=>{const x=cursor.result;if(!x)return;if(x.value.at<now-TTL||remaining>MAX){x.delete();remaining--;x.continue()}}};
  tx.oncomplete=()=>resolve(remaining);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
 });
}
export function readMemory(db,now=Date.now()){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('snapshots','readonly'),r=tx.objectStore('snapshots').index('at').getAll();
  r.onsuccess=()=>resolve(r.result.filter(x=>x.at>=now-TTL).slice(-MAX));r.onerror=()=>reject(r.error);
 });
}
