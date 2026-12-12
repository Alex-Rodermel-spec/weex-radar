// Sanitized owner-session read-only commission rate; never public.
const rate=x=>{if(typeof x!=='number'&&(typeof x!=='string'||!x.trim()))return null;const n=Number(x);return Number.isFinite(n)&&n>=0&&n<=.05?n*10000:null;};
export function commissionView(raw,symbol,now){
 const x=raw?.data??raw;if(x?.symbol!==symbol||!Number.isSafeInteger(now))return null;
 const manualMakerBps=rate(x.makerCommissionRate),manualTakerBps=rate(x.takerCommissionRate),apiMakerBps=rate(x.apiMakerCommissionRate),apiTakerBps=rate(x.apiTakerCommissionRate);
 if(manualMakerBps===null||manualTakerBps===null)return null;
 return {ok:true,symbol,checkedAt:now,manualMakerBps,manualTakerBps,apiMakerBps,apiTakerBps,accountRates:true,notActualFills:true,ordersSent:0};
}
