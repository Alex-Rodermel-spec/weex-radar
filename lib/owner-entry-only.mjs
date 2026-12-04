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
