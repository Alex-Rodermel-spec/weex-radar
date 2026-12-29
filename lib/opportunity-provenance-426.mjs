// Canonical opportunity identity, frozen before the paper decision.
// Legacy rows never receive invented receipt evidence.
export function origin426(p){
 return {originId:p?.originId??p?.id??null,
  sources:Array.isArray(p?.sources)?[...p.sources]:[],
  lineage:Array.isArray(p?.lineage)?[...p.lineage]:[]};
}
