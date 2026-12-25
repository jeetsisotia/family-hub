// Which browsers a split fixture runs. The matrix runner sets VIDEO_ENGINE so
// the two halves can use different machines. Without it both engines run.
export const SPLIT_ENGINES=Object.freeze(['Chromium','WebKit']);
export function engineFor(value){
  if(value===undefined||value==='')return null;
  const name=SPLIT_ENGINES.find(n=>n.toLowerCase()===value);if(!name)throw new Error('Unknown browser engine: '+value);return name;
}
export function selectedEngines(engines,value=process.env.VIDEO_ENGINE){
  const only=engineFor(value);return only?engines.filter(([name])=>name===only):engines;
}
