// Run only in the trusted offline environment that performed exact private replay.
// Uses an already-authorized private Blob token, never prints or exports it.
import {readFile} from 'node:fs/promises';
import {put,get} from '@vercel/blob';
import {optunaEnvelope380,optunaPath380} from '../lib/optuna-intake-380.mjs';
const [trainPath,nominationPath]=process.argv.slice(2);
if(!trainPath||!nominationPath)throw Error('Usage: node scripts/weex-publish-optuna-380.mjs train.json nomination.json');
const parse=async p=>{const b=await readFile(p);if(b.length>5000000)throw Error('REPORT_SIZE');return JSON.parse(b);};
const train=await parse(trainPath),nomination=await parse(nominationPath),envelope=optunaEnvelope380(train,nomination,Date.now());
if(!envelope)throw Error('INCOMPLETE_OR_UNSUPPORTED_TRAIN_REPORT');
const path=optunaPath380(train.first),body=JSON.stringify(envelope);
await put(path,body,{access:'private',allowOverwrite:false,addRandomSuffix:false,contentType:'application/json'});
const saved=await get(path,{access:'private',useCache:false});if(!saved?.stream||await new Response(saved.stream).text()!==body)throw Error('READBACK_FAILED');
console.log(JSON.stringify({state:'PRIVATE_REPORT_VERIFIED',sourceStart:train.first,sourceEnd:train.last,ordersSent:0,automaticPromotion:false}));
