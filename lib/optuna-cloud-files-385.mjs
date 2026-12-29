// Explicit source-only packaging; no .env, private exports, data or node_modules.
import {readdir,readFile} from 'node:fs/promises';
import {join,relative} from 'node:path';
const scripts=['weex-optuna-worker-384.mjs','weex-entry-exit-370.mjs','weex-private-export-370.mjs','weex-profile-replay-367.mjs','weex-optuna-entry-exit-370.py','weex-optuna-smoke-384.py','weex-optuna-preliminary-397.py','weex-optuna-managed-426.py','weex-cloud-optuna-385.mjs'];
export async function cloudFiles385(root=process.cwd()){
 const files=[];let total=0;
 const add=async path=>{
  const content=await readFile(join(root,path));
  total+=content.byteLength;
  if(content.byteLength>1500000||total>10000000||files.length>=500)throw Error('SOURCE_PACKAGE_LIMIT');
  files.push({path,content,mode:0o600});
 };
 async function folder(path,recursive){
  for(const entry of await readdir(join(root,path),{withFileTypes:true})){
   const next=join(path,entry.name);
   if(recursive&&entry.isDirectory())await folder(next,true);
   else if(entry.isFile()&&entry.name.endsWith('.mjs'))await add(next);
  }
 }
 await folder('.',false);await folder('lib',true);
 for(const script of scripts)await add('scripts/'+script);
 await add('requirements-optuna-384.txt');
 // Only the Blob SDK is installed. No project lifecycle scripts or exchange SDK.
 files.push({path:'package.json',content:Buffer.from(JSON.stringify({name:'weex-private-optuna-worker',private:true,type:'module',dependencies:{'@vercel/blob':'2.3.0'}})),mode:0o600});
 if(!files.some(f=>f.path==='memory-universe.mjs')||!files.some(f=>f.path==='lib/private-memory-reader-385.mjs'))throw Error('SOURCE_PACKAGE_INCOMPLETE');
 return files;
}
