// Single public research universe for server and browser. No exchange session claims.
export const MEMORY_GROUPS=Object.freeze({
 CRYPTO:Object.freeze('BTC ETH XRP ALGO SOL BNB DOGE HYPE 1000SHIB ZEC 1000PEPE ADA LINK SUI AVAX TRX'.split(' ').map(s=>s+'USDT')),
 METALS:Object.freeze('XAUT XAU XAG'.split(' ').map(s=>s+'USDT')),
 FX:Object.freeze('AUD JPY GBP CHF EUR'.split(' ').map(s=>s+'USDT')),
 EQUITY:Object.freeze('GOOGL MRNA NVDA AMD MSFT CSCO KO'.split(' ').map(s=>s+'USDT'))
});
export const MEMORY_SYMBOLS=Object.freeze(Object.values(MEMORY_GROUPS).flat());
export const memoryGroup=symbol=>Object.keys(MEMORY_GROUPS).find(g=>MEMORY_GROUPS[g].includes(symbol))??null;
export function contiguousTail(rows,step){
 if(!Array.isArray(rows)||!rows.length)return [];
 let i=rows.length-1;
 while(i>0&&rows[i].t===rows[i-1].t+step)i--;
 return rows.slice(i);
}
export function newsMatchesAsset(asset,symbol){
 const group=memoryGroup(symbol);
 return asset==='ALL'||asset===symbol.replace(/USDT$/,'')||asset==='CRYPTO'&&group==='CRYPTO'||asset==='GOLD'&&['XAUUSDT','XAUTUSDT'].includes(symbol);
}
