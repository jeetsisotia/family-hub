// W129: how an overlay is framed: a crop, a shape, a border and a shadow. The same
// drawing serves the preview and the saved video. An overlay without a frame keeps
// no trace of it, so older projects stay as they were.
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
// W137: how strong a shadow has to be asked for. By the rules a half transparent drawing
// casts half a shadow; Safari on Apple devices casts a whole one. Looked up once.
let whole137=null;
export function shadowShare137(ctx,make=()=>globalThis.document?.createElement?.('canvas')){
  if(ctx.globalAlpha>=1)return 1;
  if(whole137===null){whole137=false;try{const c=make();if(c){c.width=24;c.height=8;const g=c.getContext('2d',{willReadFrequently:true});g.globalAlpha=.5;g.shadowColor='#000';g.shadowOffsetX=12;g.fillRect(0,0,8,8);whole137=g.getImageData(16,4,1,1).data[3]>190;c.width=c.height=1;}}catch{}}
  return whole137?ctx.globalAlpha:1;
}
// Draws around the middle of the overlay; the caller has moved and turned the canvas.
export function drawFrame129(ctx,bitmap,g,frame){
  const w=g.width,h=g.height,c=g.crop,short=Math.min(w,h),line=frame.border*short;
  if(frame.shadow){
    // Shadow blur is counted in the canvas's own pixels.
    ctx.save();ctx.shadowColor='rgba(0,0,0,'+((.35+.4*frame.shadow)*shadowShare137(ctx)).toFixed(3)+')';ctx.shadowBlur=short*(.05+.13*frame.shadow);ctx.shadowOffsetY=short*.05*frame.shadow;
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
