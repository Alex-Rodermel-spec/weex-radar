// Dedicated owner-private OBSERVATION channel. Never the trade channel.
import {createHmac,createHash} from 'node:crypto';
import {pressureSequence} from './pressure-forward-journal.mjs';
const safe=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{16,64}$/.test(s);
const setupId=createHash('sha256').update('weex-pressure-pro-setup-v1').digest('hex').slice(0,32);
export function pressureTopic(env=process.env){
 if(!safe(env.NTFY_TOPIC))return null;
 return 'wr-'+createHmac('sha256',env.NTFY_TOPIC).update('weex-pressure-pro-observation-v1').digest('hex').slice(0,32);
}
async function recent(topic,fetchImpl){
 const r=await fetchImpl('https://ntfy.sh/'+encodeURIComponent(topic)+'/json?poll=1&since=24h',{cache:'no-store',signal:AbortSignal.timeout(1500)});
 if(!r.ok)throw Error('PRESSURE_HISTORY');
 const body=await r.text();if(body.length>250000)throw Error('PRESSURE_HISTORY_LIMIT');
 const ids=new Set();
 for(const l of body.split(/\r?\n/)){try{const x=JSON.parse(l);if(x.event==='message'&&x.topic===topic&&typeof x.sequence_id==='string')ids.add(x.sequence_id)}catch{}}
 return ids;
}
export function pressureObservation(rows,now){
 // One explanatory sample, not a highest-probability trade; no threshold tuning.
 const candidate=rows.filter(r=>r.sign&&r.accelerating&&now>=r.frozenAt&&now-r.frozenAt<=90000&&now-r.at<=120000)
  .sort((a,b)=>Math.abs(b.deltaPp)-Math.abs(a.deltaPp)||a.symbol.localeCompare(b.symbol))[0];
 if(!candidate)return null;
 const r=candidate,fmt=x=>x.toFixed(2),side=r.sign===1?'Покупки':'Продажи';
 const reaction={PRICE_RESPONDS:'цена движется по давлению',PRICE_OPPOSES:'цена движется против давления',WEAK_PRICE_RESPONSE:'слабая реакция цены',BALANCED:'баланс'}[r.state];
 const oi=r.oiChangePct===null?'изменение OI неизвестно':'OI '+(r.oiChangePct>=0?'+':'')+fmt(r.oiChangePct)+'% за '+fmt(r.oiElapsedMinutes)+' мин';
 return {title:'🧪 PRESSURE · '+r.symbol+' · '+side,message:'НАБЛЮДЕНИЕ · НЕ ВХОДИТЬ ПО ЭТОМУ СООБЩЕНИЮ\nПокупки '+fmt(r.buy5)+'% / продажи '+fmt(100-r.buy5)+'% (5М)\nИзменение доли покупок '+fmt(r.deltaPp)+' п.п.\n'+reaction+' · '+fmt(r.priceMove5Bps/100)+'% за 5М\n'+oi+'\nЖурнал проверит 1 / 5 / 10 / 15М; точка входа не установлена.',
  priority:3,click:'https://weex-radar.vercel.app/mega-pro.html',sequenceId:pressureSequence(r)};
}
export async function publishPressureObservations({rows,setup=false,env=process.env,now=Date.now(),fetchImpl=fetch,publish}){
 const result={setup,sent:0,failed:0,ordersSent:0};
 const topic=pressureTopic(env);
 if(env.VERCEL_ENV!=='production'||!topic||typeof publish!=='function')return result;
 try{
  if(!setup){
   const ids=await recent(env.NTFY_TOPIC,fetchImpl);
   if(!ids.has(setupId)){
    await publish(env.NTFY_TOPIC,{title:'🧪 WEEX PRESSURE PRO · ПОДКЛЮЧИТЬ КАНАЛ',message:'Нажми для подписки на отдельный канал наблюдений PRESSURE. Это не торговые сигналы. Старые каналы не изменены.',priority:3,click:'ntfy://ntfy.sh/'+topic+'?display=WEEX+PRESSURE+PRO',sequenceId:setupId});
   }
   result.setup=true;
  }
  const notice=pressureObservation(rows,now);
  if(!notice)return result;
  const ids=await recent(topic,fetchImpl);
  if(!ids.has(notice.sequenceId)){await publish(topic,notice);result.sent=1}
 }catch{result.failed++}
 return result;
}
