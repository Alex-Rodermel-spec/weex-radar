// Fixed, versioned research hypotheses. Only A is used by production.
// B changes only structural exit, C only entry confirmation, D both.
// These are hypotheses from the handoff, not optimized or approved settings.
export const BASE_POLICY426='managed-422-v1';
export const POLICIES426=Object.freeze({
 [BASE_POLICY426]:Object.freeze({id:BASE_POLICY426,structureExit:true,requireReclaim:false}),
 'managed-426-b-no-structure':Object.freeze({id:'managed-426-b-no-structure',structureExit:false,requireReclaim:false}),
 'managed-426-c-entry-reclaim':Object.freeze({id:'managed-426-c-entry-reclaim',structureExit:true,requireReclaim:true}),
 'managed-426-d-joint':Object.freeze({id:'managed-426-d-joint',structureExit:false,requireReclaim:true})
});
export function policy426(id=BASE_POLICY426){return Object.hasOwn(POLICIES426,id)?POLICIES426[id]:null;}
export function validSpec426(spec){return !!spec&&policy426(spec.id)===spec;}
