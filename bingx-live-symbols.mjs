// Same 17 core instruments as the existing BingX desktop; no TradFi.
export const BINGX_LIVE_SYMBOLS=Object.freeze('BTC ETH XRP ALGO SOL BNB DOGE HYPE 1000SHIB ZEC 1000PEPE ADA LINK SUI AVAX TRX XAUT'.split(' ').map(s=>s+'USDT'));
export const supportsLive=s=>BINGX_LIVE_SYMBOLS.includes(s);
