// W129: how an overlay is framed: a crop, a shape, a border and a shadow. The same
// drawing serves the preview and the saved video. An overlay without a frame keeps
// no trace of it, so older projects stay as they were.
import {shadowPart137} from './video-text-styles.mjs';
export const SHAPES129=Object.freeze([['rect','Rectangle'],['round','Rounded'],['circle','Circle']]);
export const FRAME129=Object.freeze({shape:'rect',left:0,right:0,top:0,bottom:0,border:0,color:'#ffffff',shadow:0});
const KEYS=Object.keys(FRAME129),EDGES=['left','right','top','bottom'];
export function validateFrame129(v){
  if(!v||typeof v!=='object'||Array.isArray(v)||Reflect.ownKeys(v).length!==KEYS.length)throw new Error('Invalid overlay frame.');
  const out={};for(const k of KEYS){const d=Object.getOwnPropertyDescriptor(v,k);if(!d?.enumerable||!Object.hasOwn(d,'value'))throw new Error('Invalid overlay frame.');out[k]=d.value;}
  const range=(k,max)=>{if(typeof out[k]!=='number'||!Number.isFinite(out[k])||out[k]<0||out[k]>max)throw new Error('Invalid overlay frame: '+k+'.');};
  for(const k of EDGES)range(k,.8);range('border',.1);range('shadow',1);
  if(out.left+out.right>.9+1e-9||out.top+out.bottom>.9+1e-9)throw new Error('Leave at least a tenth of the overlay.');
  if(!SHAPES129.some(([id])=>id===out.shape)||typeof out.color!=='string'||!/^#[0-9a-f]{6}$/i.test(out.color))throw new Error('Invalid overlay frame.');
  return Object.freeze(out);
}
// Null when nothing is set; the colour alone shows nothing.
export function plainFrame129(v){const f=validateFrame129(v);return f.shape==='rect'&&!f.border&&!f.shadow&&EDGES.every(k=>!f[k])?null:f;}
// The part of the picture that is shown, in fractions of it, and its size on screen.
// The picture keeps its scale: a crop takes away, it does not enlarge.
export function frameBox129(frame,width,height){
  const f=frame??FRAME129;let x=f.left,y=f.top,w=1-f.left-f.right,h=1-f.top-f.bottom;
  if(f.shape==='circle'){const side=Math.min(w*width,h*height),nw=side/width,nh=side/height;x+=(w-nw)/2;y+=(h-nh)/2;w=nw;h=nh;}
  return {x,y,w,h,width:w*width,height:h*height};
}
function outline(ctx,shape,w,h,inset){
  const x=-w/2+inset,y=-h/2+inset,a=Math.max(.01,w-2*inset),b=Math.max(.01,h-2*inset);ctx.beginPath();
  if(shape==='circle'){ctx.ellipse(0,0,a/2,b/2,0,0,Math.PI*2);return;}
  if(shape==='rect'){ctx.rect(x,y,a,b);return;}
  const r=Math.max(0,Math.min(w,h)*.14-inset);
  ctx.moveTo(x+r,y);ctx.lineTo(x+a-r,y);ctx.arcTo(x+a,y,x+a,y+r,r);ctx.lineTo(x+a,y+b-r);ctx.arcTo(x+a,y+b,x+a-r,y+b,r);ctx.lineTo(x+r,y+b);ctx.arcTo(x,y+b,x,y+b-r,r);ctx.lineTo(x,y+r);ctx.arcTo(x,y,x+r,y,r);ctx.closePath();
}
// Draws around the middle of the overlay; the caller has moved and turned the canvas.
export function drawFrame129(ctx,bitmap,g,frame){
  const w=g.width,h=g.height,c=g.crop,short=Math.min(w,h),line=frame.border*short;
  if(frame.shadow){
    // Shadow blur is counted in the canvas's own pixels.
    ctx.save();ctx.shadowColor='rgba(0,0,0,'+((.35+.4*frame.shadow)*shadowPart137(ctx)).toFixed(3)+')';ctx.shadowBlur=short*(.05+.13*frame.shadow);ctx.shadowOffsetY=short*.05*frame.shadow;
    // A picture with see-through parts, such as a sticker, casts its own shape.
    if(frame.shape==='rect'&&!frame.border){ctx.drawImage(bitmap,c.x*bitmap.width,c.y*bitmap.height,c.w*bitmap.width,c.h*bitmap.height,-w/2,-h/2,w,h);ctx.restore();return;}
    // Only the shadow: what casts it stands beside the canvas, so nothing dark
    // shines through an overlay that is not fully opaque.
    const far=2*(ctx.canvas.width+w+h),a=g.radians;ctx.shadowOffsetX=far;ctx.translate(-far*Math.cos(a),far*Math.sin(a));ctx.fillStyle='#000';outline(ctx,frame.shape,w,h,Math.min(.5,short/4));ctx.fill();ctx.restore();
  }
  ctx.save();if(frame.shape!=='rect'){outline(ctx,frame.shape,w,h,0);ctx.clip();}
  ctx.drawImage(bitmap,c.x*bitmap.width,c.y*bitmap.height,c.w*bitmap.width,c.h*bitmap.height,-w/2,-h/2,w,h);ctx.restore();
  if(line>0){ctx.save();ctx.strokeStyle=frame.color;ctx.lineWidth=line;ctx.lineJoin=frame.shape==='rect'?'miter':'round';outline(ctx,frame.shape,w,h,line/2);ctx.stroke();ctx.restore();}
}

// W131: an overlay that moves, turns, grows or fades over time. Each point holds the
// whole placement at a moment of the clip's own video; between two points it changes
// evenly, before the first and after the last it rests. Without points: as before.
export const PLACE131=Object.freeze(['x','y','scale','rotation','opacity']);
export const PATH_LIMIT131=24,PATH_NEAR131=.04;
const RANGE131={x:[0,1],y:[0,1],scale:[.05,1],rotation:[-180,180],opacity:[0,1]};
export function validatePath131(list,duration){
  if(!Array.isArray(list)||!list.length||list.length>PATH_LIMIT131||Reflect.ownKeys(list).length!==list.length+1)throw new Error('Invalid overlay points.');
  let last=-1;const number=(v,a,b)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<a||v>b)throw new Error('Invalid overlay point.');return v;};
  return Object.freeze(Array.from({length:list.length},(_,i)=>{
    const d=Object.getOwnPropertyDescriptor(list,String(i)),q=d?.value,keys=['time',...PLACE131];
    if(!d?.enumerable||!q||typeof q!=='object'||Reflect.ownKeys(q).length!==keys.length||keys.some(k=>{const e=Object.getOwnPropertyDescriptor(q,k);return !e?.enumerable||!Object.hasOwn(e,'value');}))throw new Error('Invalid overlay point.');
    const time=number(q.time,0,duration);if(time<=last)throw new Error('Overlay points must follow one another.');last=time;
    return Object.freeze({time,...Object.fromEntries(PLACE131.map(k=>[k,number(q[k],...RANGE131[k])]))});
  }));
}
// The overlay as it stands at this moment.
export function placed131(layer,time){
  const path=layer?.path131;if(!path?.length)return layer;
  let i=path.findIndex(q=>q.time>=time);if(i<0)i=path.length-1;const b=path[i],a=path[Math.max(0,i-1)],k=b.time>a.time?Math.max(0,Math.min(1,(time-a.time)/(b.time-a.time))):1;
  return {...layer,...Object.fromEntries(PLACE131.map(n=>[n,a[n]+(b[n]-a[n])*k]))};
}
export const pointNear131=(layer,time)=>layer?.path131?.filter(q=>Math.abs(q.time-time)<=PATH_NEAR131).sort((a,b)=>Math.abs(a.time-time)-Math.abs(b.time-time))[0]??null;

// W135: an overlay that hides what is under it, such as a face or a number plate. It
// takes its colours from the finished picture below, averaged over a few large cells,
// so what it covers cannot be read back from the saved video.
export const HIDE135=Object.freeze([['blocks','Blocks'],['blur','Blur'],['solid','Black']]);
export const isHide135=v=>HIDE135.some(([id])=>id===v);
const CELLS135=7;
export function hideBox135(g,width,height){
  const c=Math.abs(Math.cos(g.radians)),s=Math.abs(Math.sin(g.radians)),w=g.width*c+g.height*s,h=g.width*s+g.height*c;
  const x=Math.max(0,Math.floor(g.x-w/2)),y=Math.max(0,Math.floor(g.y-h/2)),r=Math.min(width,Math.ceil(g.x+w/2)),b=Math.min(height,Math.ceil(g.y+h/2));
  return r-x<1||b-y<1?null:{x,y,width:r-x,height:b-y};
}
let small135=null;
// Called with the canvas not moved or turned.
export function drawHide135(ctx,g,mode,frame,width,height,make=()=>document.createElement('canvas')){
  const box=hideBox135(g,width,height);if(!box)return;const shape=frame?.shape??'rect';
  const place=()=>{ctx.translate(g.x,g.y);ctx.rotate(g.radians);};
  let from=null,at=0;
  if(mode!=='solid'){
    // Halved again and again, so that every pixel counts and single ones cannot shine through.
    small135??=[make(),make()];const long=Math.max(box.width,box.height),cells=v=>Math.max(1,Math.round(v/long*CELLS135)),end=[cells(box.width),cells(box.height)];
    let source=ctx.canvas,r=[box.x,box.y,box.width,box.height],w=box.width,h=box.height;
    do{w=Math.max(end[0],Math.ceil(w/2));h=Math.max(end[1],Math.ceil(h/2));const c=small135[at^=1],x=(c.width=w,c.height=h,c.getContext('2d'));x.imageSmoothingEnabled=true;x.imageSmoothingQuality='high';x.drawImage(source,...r,0,0,w,h);source=c;r=[0,0,w,h];}while(w>end[0]||h>end[1]);
    from=source;
  }
  ctx.save();try{
    ctx.filter='none';ctx.save();place();outline(ctx,shape,g.width,g.height,0);ctx.restore();ctx.clip();
    if(!from){ctx.fillStyle='#000';ctx.fillRect(box.x,box.y,box.width,box.height);}
    else{ctx.imageSmoothingEnabled=mode==='blur';ctx.imageSmoothingQuality='high';ctx.drawImage(from,0,0,from.width,from.height,box.x,box.y,box.width,box.height);}
  }finally{ctx.restore();}
  const line=(frame?.border??0)*Math.min(g.width,g.height);
  if(line>0){ctx.save();place();ctx.strokeStyle=frame.color;ctx.lineWidth=line;ctx.lineJoin=shape==='rect'?'miter':'round';outline(ctx,shape,g.width,g.height,line/2);ctx.stroke();ctx.restore();}
}
