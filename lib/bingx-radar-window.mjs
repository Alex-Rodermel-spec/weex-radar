export const RADAR_SLOT=300000;
export const ORIGINAL_PILOT_END=1796842800000;
const isoUTC=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00Z$/;
export function restartWindow(env=process.env){
 const parse=s=>typeof s==='string'&&isoUTC.test(s)?Date.parse(s):NaN;
 const continuousFrom=parse(env.BINGX_RADAR_CONTINUOUS_FROM);
 if(env.BINGX_RADAR_CONTINUOUS==='1'){
  if(!Number.isSafeInteger(continuousFrom)||continuousFrom<ORIGINAL_PILOT_END||continuousFrom%RADAR_SLOT)return null;
  return {from:continuousFrom,until:Infinity};
 }
 const from=parse(env.BINGX_RADAR_LIVE_FROM),until=parse(env.BINGX_RADAR_LIVE_UNTIL);
 if(!Number.isSafeInteger(from)||!Number.isSafeInteger(until)||from<ORIGINAL_PILOT_END||from%RADAR_SLOT||until%RADAR_SLOT||until<=from||until-from>12*RADAR_SLOT)return null;
 return {from,until};
}
export function acceptsRestartSlot(slot,now,window){
 return !!window&&Number.isSafeInteger(slot)&&slot%RADAR_SLOT===0&&slot>=window.from&&slot<window.until&&now>=window.from&&now<window.until&&Math.floor(now/RADAR_SLOT)*RADAR_SLOT===slot;
}
