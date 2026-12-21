// #376 lossless bounded checkpoints. Same private minute object and immutable path.
// Small records stay legacy JSON; large records separate independently hashed
// compressed sections. No journal deletion, no new storage credentials or requests.
import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
export const MAX_WIRE_376=5000000,MAX_RAW_376=24000000;
const FORMAT='weex-checkpoint-sections-376-v1',LIMIT=4200000;
const digest=x=>createHash('sha256').update(x).digest('hex');
const GROUPS=Object.freeze({
 research:['entryExit370','marketProfiles','profitStudy','recoveryStudy','leverageShadow','spotStudy','qualityLab','chochComparison','scenarioEconomics','scenarioBridge','entryExitStudy','entryAudit','independentReview'],
 history:['paper420','financial372','historyArchive','pilotArchive','pilotFunding','costReference','autoRecovery','autoTrial','megaPaper','allSignals','journalEvolution'],
 context:['newsMemory','scenarioCarry','masterQuality','entryDiagnostics','selfEvolution','selfEvolutionPro','unifiedPolicy','outcomes'],
 market:['rows']
});
function section(group,data){
 const raw=Buffer.from(JSON.stringify(data));
 if(raw.length>MAX_RAW_376)throw Error('SECTION_RAW_LIMIT');
 const zip=gzipSync(raw,{level:3});
 return {group,bytes:raw.length,sha256:digest(raw),gzip:zip.toString('base64')};
}
export function encodeCheckpoint376(batch){
 if(batch?.policy!=='market-memory-v1'||!Number.isSafeInteger(batch.slot)||Object.hasOwn(batch,'packed376'))throw Error('CHECKPOINT_SCHEMA');
 const raw=JSON.stringify(batch),bytes=Buffer.byteLength(raw);
 if(bytes>MAX_RAW_376)throw Error('CHECKPOINT_RAW_LIMIT');
 if(bytes<=LIMIT)return {payload:raw,storage:{format:'LEGACY_JSON',rawBytes:bytes,wireBytes:bytes,sections:[]}};
 const root=JSON.parse(raw),sections=[];
 for(const group of ['research','history','context']){
  const data={};for(const key of GROUPS[group])if(Object.hasOwn(root,key)){data[key]=root[key];delete root[key];}
  if(Object.keys(data).length)sections.push(section(group,data));
 }
 const serialize=()=>{const rootSha256=digest(JSON.stringify(root));const manifestSha256=digest(JSON.stringify([rootSha256,bytes,sections.map(s=>[s.group,s.bytes,s.sha256])]));return JSON.stringify({...root,packed376:{format:FORMAT,rawBytes:bytes,rootSha256,manifestSha256,sections}});};
 let payload=serialize();
 // The ordinary core remains plain if it fits. If market rows themselves
 // grow too large, pack them too. Legacy readers must not be used for rollback
 // across this format; updated readBatch is required for all packed records.
 if(Buffer.byteLength(payload)>MAX_WIRE_376&&Object.hasOwn(root,'rows')){
  sections.push(section('market',{rows:root.rows}));delete root.rows;payload=serialize();
 }
 const wireBytes=Buffer.byteLength(payload);
 if(wireBytes>MAX_WIRE_376)throw Error('CHECKPOINT_WIRE_LIMIT');
 return {payload,storage:{format:FORMAT,rawBytes:bytes,wireBytes,sections:sections.map(s=>({group:s.group,bytes:s.bytes}))}};
}
export function decodeCheckpoint376(payload){
 if(typeof payload!=='string'||Buffer.byteLength(payload)>MAX_WIRE_376)throw Error('CHECKPOINT_WIRE_LIMIT');
 const root=JSON.parse(payload);
 if(!root||typeof root!=='object'||Array.isArray(root))throw Error('CHECKPOINT_SCHEMA');
 if(!Object.hasOwn(root,'packed376')){Object.defineProperty(root,'checkpointStorage376',{value:{format:'LEGACY_JSON',rawBytes:Buffer.byteLength(payload),wireBytes:Buffer.byteLength(payload),sections:[]},enumerable:false});return root;}
 const p=root.packed376;
 if(p?.format!==FORMAT||!Array.isArray(p.sections)||p.sections.length<1||p.sections.length>4)throw Error('CHECKPOINT_FORMAT');
 delete root.packed376;
 if(!Number.isSafeInteger(p.rawBytes)||p.rawBytes<1||p.rawBytes>MAX_RAW_376||p.rootSha256!==digest(JSON.stringify(root))||p.manifestSha256!==digest(JSON.stringify([p.rootSha256,p.rawBytes,p.sections.map(s=>[s?.group,s?.bytes,s?.sha256])])))throw Error('CHECKPOINT_MANIFEST');
 let total=Buffer.byteLength(JSON.stringify(root));const seen=new Set();
 for(const x of p.sections){
  if(!Object.hasOwn(GROUPS,x?.group)||seen.has(x.group)||!Number.isSafeInteger(x.bytes)||x.bytes<=0||x.bytes>MAX_RAW_376||typeof x.gzip!=='string'||x.gzip.length>MAX_WIRE_376||typeof x.sha256!=='string'||! /^[a-f0-9]{64}$/.test(x.sha256))throw Error('SECTION_SCHEMA');
  total+=x.bytes;if(total>MAX_RAW_376+1024)throw Error('CHECKPOINT_RAW_LIMIT');
  const raw=gunzipSync(Buffer.from(x.gzip,'base64'),{maxOutputLength:x.bytes});
  if(raw.length!==x.bytes||digest(raw)!==x.sha256)throw Error('SECTION_HASH');
  const data=JSON.parse(raw.toString('utf8'));
  if(!data||typeof data!=='object'||Array.isArray(data)||!Object.keys(data).length||Object.keys(data).some(k=>!GROUPS[x.group].includes(k)||Object.hasOwn(root,k)))throw Error('SECTION_FIELDS');
  Object.assign(root,data);seen.add(x.group);
 }
 Object.defineProperty(root,'checkpointStorage376',{value:{format:FORMAT,rawBytes:p.rawBytes,wireBytes:Buffer.byteLength(payload),sections:p.sections.map(s=>({group:s.group,bytes:s.bytes}))},enumerable:false});
 return root;
}
