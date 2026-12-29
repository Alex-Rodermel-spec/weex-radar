// Local, explicit offline runner. Do not copy private frames to GitHub.
// train <train-frames.json> <predeclared-bounds.json> <manifest.json>
// holdout <manifest.json> <holdout-windows.json> <evidence.json>
import {readFile,writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {trainInput426,freezeStudy426,evaluateFrozenStudy426} from '../lib/managed-study-426.mjs';
const load=async path=>JSON.parse(await readFile(path,'utf8'));
const [mode,a,b,out]=process.argv.slice(2);
if(!['train','holdout'].includes(mode)||!a||!b||!out)throw Error('USAGE');
let result;
if(mode==='train'){
 const t=trainInput426(await load(a)),bounds=await load(b);
 const py=process.env.WEEX_OPTUNA_PYTHON??'python3';
 const r=spawnSync(py,[fileURLToPath(new URL('./weex-optuna-managed-426.py',import.meta.url))],{input:JSON.stringify(t),encoding:'utf8',timeout:120000,env:{PATH:process.env.PATH??'',HOME:process.env.HOME??''}});
 if(r.status!==0)throw Error('OPTUNA_TRAIN_FAILED');
 result=freezeStudy426(t,JSON.parse(r.stdout),bounds);
}else{
 const manifest=await load(a),windows=await load(b);
 // Consume this local manifest once even if output is interrupted. A future
 // production runner needs an independent immutable private-Blob claim.
 await writeFile(a+'.holdout-claim',JSON.stringify({manifestHash:manifest.manifestHash,ordersSent:0}),{flag:'wx',mode:0o600});
 result=evaluateFrozenStudy426(manifest,windows);
}
await writeFile(out,JSON.stringify(result,null,2),{flag:'wx',mode:0o600});
console.log(JSON.stringify({state:result.state??result.selection?.state,manifestHash:result.manifestHash,ordersSent:0,automaticPromotion:false}));
