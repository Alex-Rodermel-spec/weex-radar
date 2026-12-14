// Research only. Streaming ATR ZigZag with causal volume/wick observations.
const finite=Number.isFinite;
export class ATRZigZagClimax {
 constructor({tf=15,atrPeriod=14,volWindow=50,minImpulse=3,reversal=1,maxBars=40,zMin=2.2,wickRange=.45,wickBody=1.2,wickATR=.6}={}){
  if(![5,15].includes(tf)||!Number.isInteger(atrPeriod)||atrPeriod<2||!Number.isInteger(volWindow)||volWindow<5||!Number.isInteger(maxBars)||maxBars<2||![minImpulse,reversal,zMin,wickRange,wickBody,wickATR].every(x=>finite(x)&&x>0))throw Error('INVALID_CONFIG');
  Object.assign(this,{tf,dt:tf*60000,atrPeriod,volWindow,minImpulse,reversal,maxBars,zMin,wickRange,wickBody,wickATR});this.reset();
 }
 reset(){this.last=null;this.prev=null;this.atr=null;this.tr=[];this.vol=[];this.recent=[];this.d=0;this.pivot=null;this.ext=null;this.internal=0;this.seeded=false;}
 update(b){
  if(!b||!Number.isSafeInteger(b.t)||b.t%this.dt||![b.o,b.h,b.l,b.c,b.v].every(finite)||Math.min(b.o,b.h,b.l,b.c)<=0||b.v<0||b.h<Math.max(b.o,b.c,b.l)||b.l>Math.min(b.o,b.c))throw Error('INVALID_BAR');
  if(this.last!==null&&b.t<=this.last)throw Error('OUT_OF_ORDER');
  if(this.last!==null&&b.t!==this.last+this.dt)this.reset();
  const priorATR=this.atr;
  const tr=this.prev===null?b.h-b.l:Math.max(b.h-b.l,Math.abs(b.h-this.prev),Math.abs(b.l-this.prev));
  if(this.atr===null){this.tr.push(tr);if(this.tr.length===this.atrPeriod)this.atr=this.tr.reduce((s,v)=>s+v,0)/this.atrPeriod;}
  else this.atr+=(tr-this.atr)/this.atrPeriod;
  let z=null;
  if(this.vol.length===this.volWindow){const mean=this.vol.reduce((s,v)=>s+v,0)/this.volWindow,sd=Math.sqrt(this.vol.reduce((s,v)=>s+(v-mean)**2,0)/this.volWindow);if(sd>0)z=(b.v-mean)/sd;}
  this.vol.push(b.v);if(this.vol.length>this.volWindow)this.vol.shift();
  this.prev=b.c;this.last=b.t;
  const q={...b,atr:priorATR,z,knownAt:b.t+this.dt};
  this.recent.push(q);if(this.recent.length>this.maxBars+4)this.recent.shift();
  if(!(priorATR>0)||this.vol.length<this.volWindow)return null;
  if(!this.d){this.d=b.c>=b.o?1:-1;this.pivot={price:b.c,t:b.t};this.ext={price:b.c,t:b.t};return null;}
  const d=this.d,extreme=d===1?b.h:b.l;
  // Extrema are observed at close; reversal must be supported by the closing price.
  const old=this.ext;
  if(d*(extreme-old.price)>0)this.ext={price:extreme,t:b.t};
  const span=d*(this.ext.price-this.pivot.price),duration=(this.ext.t-this.pivot.t)/this.dt;
  const reversed=d*(this.ext.price-b.c)>=this.reversal*priorATR;
  if(!reversed){
   if(span>0)this.internal=Math.max(this.internal,d*(this.ext.price-b.c)/span);
   return null;
  }
  let out=null;
  if(this.seeded&&span>=this.minImpulse*priorATR&&duration>=1&&duration<=this.maxBars){
   const rows=this.recent.filter(x=>Math.abs(x.t-this.ext.t)<=this.dt&&x.t>=this.pivot.t&&x.knownAt<=q.knownAt).map(x=>{
    const range=x.h-x.l,wick=d===1?x.h-Math.max(x.o,x.c):Math.min(x.o,x.c)-x.l,body=Math.abs(x.c-x.o);
    const wr=range>0?wick/range:null;
    return {t:x.t,z:x.z,wickRatio:wr,volumeOK:x.z===null?null:x.z>=this.zMin,wickOK:range>0&&x.atr>0&&wr>=this.wickRange&&wick>=this.wickBody*body&&wick>=this.wickATR*x.atr};
   });
   const volume=rows.some(x=>x.volumeOK===true)?true:rows.some(x=>x.volumeOK===null)?null:false;
   const wick=rows.some(x=>x.wickOK);
   const paired=rows.filter(x=>x.volumeOK===true&&x.wickOK).sort((a,b)=>b.z-a.z)[0]??null;
   const same=paired?true:rows.some(x=>x.volumeOK===null&&x.wickOK)?null:false;
   const split=volume===null&&wick?null:volume===true&&wick;
   out={d,origin:this.pivot.price,extreme:this.ext.price,span,startAt:this.pivot.t,extremeAt:this.ext.t,confirmedAt:q.knownAt,atr:priorATR,internalPullback:this.internal,volume,wick,same,split,paired,rows};
  }
  // Opposite leg starts from confirmed pivot. Do not reuse current bar's opposite wick (unknown ordering).
  this.seeded=true;this.pivot=this.ext;this.ext={price:b.c,t:b.t};this.d=-d;this.internal=0;
  return out;
 }
}
