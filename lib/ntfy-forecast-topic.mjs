// Shared, owner-private ntfy topic derivation for the dedicated read-only
// FORECAST receipts now go to an internal topic in production. The owner's
// existing primary topic remains unchanged; legacy history stays readable.
import {createHmac} from 'node:crypto';
const safeTopic=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{16,64}$/.test(s);
export function forecastTopic(env=process.env,{legacy=false}={}){
 const original=env.NTFY_TOPIC;
 if(!safeTopic(original))return null;
 return 'wr-'+createHmac('sha256',original)
  .update(env.VERCEL_ENV==='production'&&!legacy?'weex-mega-internal-forecast-v2':'weex-radar-forecast-topic-v1').digest('hex').slice(0,32);
}
