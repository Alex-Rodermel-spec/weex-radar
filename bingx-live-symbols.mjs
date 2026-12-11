import {DESKTOP_TRADFI} from './bingx-desktop-markets.mjs';
export const BINGX_LIVE_SYMBOLS=Object.freeze('BTC ETH XRP ALGO SOL BNB DOGE HYPE 1000SHIB ZEC 1000PEPE ADA LINK SUI AVAX TRX XAUT'.split(' ').map(s=>s+'USDT'));
export const liveContract=s=>Object.hasOwn(DESKTOP_TRADFI,s)?DESKTOP_TRADFI[s]:BINGX_LIVE_SYMBOLS.includes(s)?s.replace(/USDT$/,'-USDT'):null;
export const supportsLive=s=>liveContract(s)!==null;
export function tradfiSessionActive(d,s,now){return d?.symbol===s&&d.contract===DESKTOP_TRADFI[s]&&d.marketState==='OPEN'&&d.session==='REGULAR'&&Number.isSafeInteger(d.sessionEnd)&&now<d.sessionEnd&&Number.isFinite(d.observedAt)&&now>=d.observedAt&&now-d.observedAt<=90000;}
