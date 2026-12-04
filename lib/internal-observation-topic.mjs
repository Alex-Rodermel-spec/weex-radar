// Internal observation routing, independent of the subscribed phone channels.
import {createHmac} from 'node:crypto';
export function internalObservationTopic(kind,env=process.env){
 const topic=env?.NTFY_TOPIC;
 if(!['forecast','follower'].includes(kind)||typeof topic!=='string'||!/^[A-Za-z0-9_-]{16,64}$/.test(topic))return null;
 return 'wr-'+createHmac('sha256',topic).update('weex-radar-internal-'+kind+'-v1').digest('hex').slice(0,32);
}
