// UI only. Experimental technical score, not a probability or permission to trade.
const positive=x=>Number.isFinite(x)&&x>0;
const clip=x=>Math.max(-1,Math.min(1,x));
export function scoreFrame(f){
 if(!f||![f.price,f.ema20,f.ema50,f.atr14].every(positive)||!Number.isFinite(f.rsi14)||f.rsi14<0||f.rsi14>100)return null;
 return Math.round(100*(.4*clip((f.ema20-f.ema50)/f.atr14)+.3*clip((f.rsi14-50)/20)+.3*clip((f.price-f.ema20)/f.atr14)));
}
export function makeProView(d,symbol,now){
 if(d?.available!==true||d.exchange!=='WEEX'||d.symbol!==symbol||d.notTrade!==true||!Number.isFinite(now)||!Array.isArray(d.timeframes)||d.timeframes.length!==3)return null;
 const fs=d.timeframes,expected=[1,5,10];
 if(fs.some((f,i)=>f.intervalMinutes!==expected[i]||!Number.isSafeInteger(f.closedAt)||f.closedAt>now+1000||now-f.closedAt>(i===0?92000:660000)))return null;
 const scores=fs.map(scoreFrame);if(scores.some(x=>x===null))return null;
 // Match the fixed research score, not a fitted model.
 const score=Math.round(.4*scores[0]+.6*scores[1]),side=score>=55?'LONG':score<=-55?'SHORT':'NEUTRAL',sign=Math.sign(score);
 const price=fs[0].price,atr=fs[0].atr14;
 const offset=Math.max(4,Math.min(30,atr/price*4000));
 return {at:fs[0].closedAt,price,score,side,frames:fs.map((f,i)=>({minutes:expected[i],score:scores[i]})),
  agree:scores.filter(x=>sign!==0&&Math.sign(x)===sign).length,
  entry:side==='NEUTRAL'?null:price*(1-sign*offset/10000),notTrade:true,readyForPromotion:false};
}
export function appendHistory(previous,v){
 const rows=previous.filter(p=>Number.isFinite(p.at)&&Number.isFinite(p.score)&&p.at<v.at&&p.at>=v.at-3600000);
 return [...rows,{at:v.at,score:v.score}].slice(-60);
}
