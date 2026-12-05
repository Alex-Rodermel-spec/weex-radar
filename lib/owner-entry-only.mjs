// Owner's primary topic is for confirmed entries only. PRE_BREAK receipts
// remain in a private HMAC-derived internal topic for research and strength.
import {createHmac} from 'node:crypto';
export function internalRadarEarlyTopic(env=process.env){
 const topic=env.NTFY_TOPIC;
 if(typeof topic!=='string'||!/^[A-Za-z0-9_-]{16,64}$/.test(topic))return null;
 return env.VERCEL_ENV==='production'?'wr-'+createHmac('sha256',topic).update('weex-mega-internal-radar-early-v1').digest('hex').slice(0,32):topic;
}
export function primaryTradeObservation(title){
 return typeof title==='string'&&(
 /^🧠 MEGA BRAIN · (?:ОЖИДАНИЕ|НАБЛЮДЕНИЕ|ПРОВЕРКА|НЕ ВХОДИТЬ) · /u.test(title)||
 /^(?:🔮 ПРОГНОЗ|🟡 ЖДАТЬ|🔴 НЕ ВХОДИ|❌ НЕ ВХОДИТЬ|⚪ НЕ ВХОДИТЬ|🟡 УРОВЕНЬ ПРОЙДЕН|✅ ПРОБОЙ|📊 ИТОГ 15М) · /u.test(title));
}

// Restore the previously subscribed private FORECAST/FOLLOWER channels
// without migrating the canonical archive topics, changing deduplication,
// or letting observations reach the main trade channel. Only mirror known
// non-entry messages that originated from the corresponding internal topic.
export function legacyObservationDestination(topic,title,env=process.env){
 const primary=env.NTFY_TOPIC;
 if(env.VERCEL_ENV!=='production'||typeof primary!=='string'||
  !/^[A-Za-z0-9_-]{16,64}$/.test(primary)||typeof title!=='string')return null;
 const derive=domain=>'wr-'+createHmac('sha256',primary).update(domain).digest('hex').slice(0,32);
 const outcome=/^📊 ИТОГ 15М · [A-Z0-9]+ (?:LONG|SHORT)$/u.test(title);
 if(topic===derive('weex-mega-internal-forecast-v2')&&
  (outcome||/^🔮 ПРОГНОЗ · [A-Z0-9]+ (?:🟩 ⬆️ LONG|🟥 ⬇️ SHORT)$/u.test(title)))
  return {source:'FORECAST',topic:derive('weex-radar-forecast-topic-v1')};
 if(topic===derive('weex-mega-internal-follower-v2')&&
  (outcome||/^👣 №110 · ВОЗМОЖНАЯ ДОГОНЯЮЩАЯ · [A-Z0-9]+ (?:🟩 LONG|🟥 SHORT)\?$/u.test(title)))
  return {source:'FOLLOWER',topic:derive('weex-radar-follower-topic-v1')};
 return null;
}
