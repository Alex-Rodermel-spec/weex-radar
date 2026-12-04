// Server-only derived observation relay; never expose or subscribe on Android.
import {createHmac} from 'node:crypto';
export function internalPrebreakTopic(env=process.env){
 const topic=env?.NTFY_TOPIC;
 if(typeof topic!=='string'||!/^[A-Za-z0-9_-]{16,64}$/.test(topic))return null;
 return 'wr-'+createHmac('sha256',topic).update('weex-radar-internal-prebreak-v1').digest('hex').slice(0,32);
}
