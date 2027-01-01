// Rotate, flip and reverse for one clip. The clip keeps its original media;
// only how it is drawn and in which order it is read changes. No network, no
// storage.
//
// A clip's position is one of eight: a quarter turn to the right, 0 to 3 times,
// then an optional left-right mirror. An up-down flip is a mirror plus half a
// turn, so the same picture always has the same record.
export const UPRIGHT93=Object.freeze({turn:0,mirror:false});
const bad=m=>{throw new Error(m);};
export function checkOrient93(value){
  if(value===undefined)return UPRIGHT93;
  if(!value||typeof value!=='object'||Reflect.ownKeys(value).sort().join()!=='mirror,turn'||![0,90,180,270].includes(value.turn)||typeof value.mirror!=='boolean')bad('Invalid clip rotation.');
  return Object.freeze({turn:value.turn,mirror:value.mirror});
}
// Always as the person sees it: "right" turns the visible picture right, also
// when it is already mirrored.
export function orient93(value,action){
  const {turn,mirror}=checkOrient93(value),make=(t,m)=>Object.freeze({turn:((t%360)+360)%360,mirror:m});
  if(action==='right')return make(turn+(mirror?-90:90),mirror);
  if(action==='left')return make(turn+(mirror?90:-90),mirror);
  if(action==='flip-across')return make(turn,!mirror);
  if(action==='flip-down')return make(turn+180,!mirror);
  if(action==='reset')return UPRIGHT93;
  return bad('Unknown rotation.');
}
export const isUpright93=value=>{const o=checkOrient93(value);return !o.turn&&!o.mirror;};
// Use this size, not the media's own, for shape, fit and crop.
export function orientedSize93(width,height,value){
  if(![width,height].every(n=>Number.isFinite(n)&&n>0))bad('Invalid picture size.');
  return checkOrient93(value).turn%180?{width:height,height:width}:{width,height};
}
// Which part of the media shows inside a crop chosen on the turned picture.
export function sourceCrop93(crop,width,height,value){
  const {turn,mirror}=checkOrient93(value),W=orientedSize93(width,height,value).width;let {x,y,width:w,height:h}=crop;
  if(mirror)x=W-x-w;
  if(turn===90)return {x:y,y:height-x-w,width:h,height:w};
  if(turn===180)return {x:width-x-w,y:height-y-h,width:w,height:h};
  if(turn===270)return {x:width-y-h,y:x,width:h,height:w};
  return {x,y,width:w,height:h};
}
// Same call as ctx.drawImage, with crop and box both in the turned picture.
export function drawOriented93(ctx,source,width,height,value,crop,box){
  const {turn,mirror}=checkOrient93(value),s=sourceCrop93(crop,width,height,value),side=turn%180!==0,w=side?box.height:box.width,h=side?box.width:box.height;
  if(!turn&&!mirror){ctx.drawImage(source,s.x,s.y,s.width,s.height,box.left,box.top,w,h);return;}
  ctx.save();
  try{
    ctx.translate(box.left+box.width/2,box.top+box.height/2);if(mirror)ctx.scale(-1,1);
    // Whole numbers, not Math.cos: a quarter turn must stay on the pixel grid.
    const [a,b]={0:[1,0],90:[0,1],180:[-1,0],270:[0,-1]}[turn];ctx.transform(a,b,-b,a,0,0);
    ctx.drawImage(source,s.x,s.y,s.width,s.height,-w/2,-h/2,w,h);
  }finally{ctx.restore();}
}
// Reverse. Output picture k shows the media one output picture before the
// mirrored moment, so the first picture is the clip's last and none is shown
// twice. elapsed is project time since the clip began.
export function reverseTime93({sourceStart,sourceEnd,speed},elapsed,fps){
  if(![sourceStart,sourceEnd,speed,elapsed,fps].every(Number.isFinite)||sourceEnd<=sourceStart||speed<=0||fps<=0||elapsed<0)bad('Invalid reversed clip.');
  return Math.max(sourceStart,Math.min(sourceEnd,sourceEnd-(elapsed+1/fps)*speed));
}
// Wraps a forward reader so that it reads backwards, a block at a time; the
// whole sound never has to be in memory. pull(start,count) gives one
// Float32Array for each channel.
export function reversePull93(pull,length){
  if(typeof pull!=='function'||!Number.isSafeInteger(length)||length<1)bad('Invalid reversed sound.');
  return async(start,count)=>{
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(count)||start<0||count<0||start+count>length)bad('Invalid reversed sound range.');
    const channels=await pull(length-start-count,count);
    return channels.map(d=>{if(d.length!==count)bad('Reversed sound is incomplete.');return Float32Array.from(d).reverse();});
  };
}
