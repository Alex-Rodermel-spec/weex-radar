// Offline-only connector. It creates a new file, never writes live settings,
// private Blob data or API orders. The plan is a research hypothesis, not proof.
import {readFile,writeFile} from 'node:fs/promises';
import {offlineOptunaPlan378} from '../lib/dynamic-candidates-378.mjs';
const [input,output]=process.argv.slice(2);
if(!input||!output)throw Error('Usage: node scripts/weex-optuna-candidate-plan-378.mjs nomination.json candidate-plan.json');
const report=JSON.parse(await readFile(input,'utf8'));
const plan=offlineOptunaPlan378(report,Date.now());
if(!plan){console.log(JSON.stringify({state:'NO_SUPPORTED_CANDIDATE',notTrade:true,ordersSent:0}));}
else{await writeFile(output,JSON.stringify(plan,null,2)+'\n',{flag:'wx',mode:0o600});console.log(JSON.stringify({state:'OFFLINE_PLAN_CREATED',ids:plan.ids,notTrade:true,ordersSent:0,automaticPromotion:false}));}
