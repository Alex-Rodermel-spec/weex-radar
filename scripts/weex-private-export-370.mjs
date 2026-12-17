// Authorized local export. Never send these private batches to GitHub or ASTRA.
import {open,unlink,readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {createHash,randomBytes,scryptSync,createCipheriv,createDecipheriv} from 'node:crypto';
import {get} from '@vercel/blob';
import {readBatch} from '../lib/private-memory-reader-385.mjs';
import {ENTRY_EXIT_370} from '../lib/entry-exit-370.mjs';
const M=60000,sha=b=>createHash('sha256').update(b).digest('hex');
export function compact370(b){
 if(b?.policy!=='market-memory-v1'||!Number.isSafeInteger(b.slot)||b.slot%M||!Array.isArray(b.rows)||b.entryExit370?.policy!==ENTRY_EXIT_370||!b.unifiedPilot||!b.canonicalDecision||!b.canonicalTiming||!b.canonicalLifecycle)throw Error('REPLAY_INPUT_UNAVAILABLE');
 return {policy:b.policy,slot:b.slot,entryExit370:b.entryExit370,unifiedPilot:b.unifiedPilot,
 canonicalDecision:{slot:b.canonicalDecision.slot,observedAt:b.canonicalDecision.observedAt},
 canonicalTiming:{slot:b.canonicalTiming.slot,pending:b.canonicalTiming.pending},
 canonicalLifecycle:{slot:b.canonicalLifecycle.slot,observedAt:b.canonicalLifecycle.observedAt,records:b.canonicalLifecycle.records},
 decisionDesk:b.decisionDesk??null,dynamicDesk:b.dynamicDesk??null,
 rows:b.rows.map(r=>({symbol:r.symbol,at:r.at,closedBars:r.closedBars,fifteen:r.fifteen,book:r.book?{spreadBps:r.book.spreadBps}:null}))};
}
export async function export370(start,end,path,{read=readBatch}={}){
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start%M||end%M||end<=start||end-start>120*M||end>Date.now()||!path)throw Error('EXPLICIT_CLOSED_RANGE_MAX_120_MINUTES_REQUIRED');
 const fh=await open(path,'wx',0o600);let ok=false,n=0;
 try{for(let t=start;t<end;t+=M){const b=await read(t);if(!b||b.slot!==t)throw Error('MISSING_BATCH '+t);await fh.writeFile(JSON.stringify(compact370(b))+'\n');n++;}await fh.sync();ok=true;return {state:'PRIVATE_LOCAL_EXPORT',count:n,start,end};}
 finally{await fh.close();if(!ok)await unlink(path);}
}
// Independent encrypted local copy of the exact archived ledger; does not
// claim offsite storage until the owner runs it on an independent device.
export async function backup370(slot,path,passphrase,{read=readBatch,readBlob=get}={}){
 if(!Number.isSafeInteger(slot)||slot%M||!path||typeof passphrase!=='string'||passphrase.length<16)throw Error('EXPLICIT_SLOT_PATH_AND_BACKUP_PASSPHRASE_REQUIRED');
 const b=await read(slot),a=b?.pilotArchive;
 if(b?.slot!==slot||a?.state!=='READBACK_VERIFIED'||!Number.isSafeInteger(a.slot)||!Number.isSafeInteger(a.verifiedCount)||! /^[a-f0-9]{64}$/.test(a.sha256))throw Error('VERIFIED_ARCHIVE_REQUIRED');
 const raw=await readBlob('market-memory/ledger-360/'+a.slot+'.json',{access:'private'});
 if(!raw?.stream)throw Error('ARCHIVE_UNAVAILABLE');
 const bytes=Buffer.from(await new Response(raw.stream).arrayBuffer());
 if(bytes.length>10000000||sha(bytes)!==a.sha256)throw Error('ARCHIVE_HASH_MISMATCH');
 const ledger=JSON.parse(bytes.toString('utf8'));
 if(ledger.slot!==a.slot||ledger.history?.length!==a.verifiedCount)throw Error('ARCHIVE_COUNT_MISMATCH');
 const salt=randomBytes(16),iv=randomBytes(12),key=scryptSync(passphrase,salt,32);
 const cipher=createCipheriv('aes-256-gcm',key,iv);
 const encrypted=Buffer.concat([cipher.update(bytes),cipher.final()]);
 const doc={policy:'encrypted-ledger-backup-370-v1',slot:a.slot,count:a.verifiedCount,sha256:a.sha256,kdf:'scrypt',cipher:'aes-256-gcm',salt:salt.toString('base64'),iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),data:encrypted.toString('base64')};
 const file=await open(path,'wx',0o600);let ok=false;
 try{
  await file.writeFile(JSON.stringify(doc));await file.sync();await file.close();
  const saved=JSON.parse(await readFile(path,'utf8')),check=createDecipheriv('aes-256-gcm',key,Buffer.from(saved.iv,'base64'));
  check.setAuthTag(Buffer.from(saved.tag,'base64'));
  const restored=Buffer.concat([check.update(Buffer.from(saved.data,'base64')),check.final()]);
  if(sha(restored)!==a.sha256||saved.sha256!==a.sha256)throw Error('LOCAL_READBACK_MISMATCH');
  ok=true;return {state:'ENCRYPTED_LOCAL_READBACK_VERIFIED',archiveSlot:a.slot,count:a.verifiedCount,sha256:a.sha256,historyDeleted:false,rotationPerformed:false};
 }finally{await file.close().catch(()=>{});key.fill(0);if(!ok)await unlink(path);}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [mode,a,b,c]=process.argv.slice(2);
 if(mode==='export')console.log(JSON.stringify(await export370(Date.parse(a),Date.parse(b),c)));
 else if(mode==='backup')console.log(JSON.stringify(await backup370(Date.parse(a),b,process.env.WEEX_BACKUP_PASSPHRASE)));
 else throw Error('Usage: export FROM TO FILE or backup SNAPSHOT_SLOT FILE (passphrase via local environment)');
}
