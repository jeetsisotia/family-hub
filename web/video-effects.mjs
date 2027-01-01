// W123: moving effects for one clip. Everything is drawn with ordinary canvas
// operations: no pixel loop, no filter and no second renderer, so the preview and
// the saved file use the same code at every size. Whatever moves depends only on
// the time inside the clip's own video, never on the clock or on chance.
export const EFFECTS123=Object.freeze([
  ['glitch','Glitch','trending',.5],['glow','Glow','trending',.5],['shake','Shake','trending',.4],['leak','Light leak','trending',.6],
  ['vhs','VHS','retro',.6],['film','Old film','retro',.6],['pixels','Pixels','retro',.4],
  ['blur','Soft blur','blur',.4],['edges','Soft edges','blur',.6],
  ['bars','Cinema bars','cinema',.7]
].map(([id,name,kind,amount])=>Object.freeze({id,name,kind,amount})));
export const KINDS123=Object.freeze([['all','All'],['trending','Trending'],['retro','Retro'],['blur','Blur'],['cinema','Cinema']]);
const known=new Set(EFFECTS123.map(e=>e.id));
export function validateEffect123(c){
  const d=Object.getOwnPropertyDescriptor(c,'effect123');if(!d)return null;
  const v=d.value;
  if(!d.enumerable||!v||typeof v!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(v))||Reflect.ownKeys(v).length!==2||!Object.hasOwn(v,'id')||!Object.hasOwn(v,'amount')||!known.has(v.id)||typeof v.amount!=='number'||!(v.amount>=.05&&v.amount<=1))throw new Error('Invalid effect.');
  return Object.freeze({id:v.id,amount:v.amount});
}
// null takes the effect away. Unchanged clips and projects stay the same objects.
export function setEffect123(p,ids,effect){
  const wanted=new Set([ids].flat());if(!wanted.size||[...wanted].some(id=>!p.clips.some(c=>c.id===id)))throw new Error('Clip not found.');
  let changed=false;
  const clips=p.clips.map(c=>{
    if(!wanted.has(c.id))return c;const {effect123:old,...rest}=c;
    if(!effect){if(!old)return c;changed=true;return rest;}
    const next={...rest,effect123:{...effect}};next.effect123=validateEffect123(next);
    if(old&&old.id===next.effect123.id&&old.amount===next.effect123.amount)return c;
    changed=true;return next;
  });
  return changed?{...p,clips}:p;
}
// The same number for the same place and moment on every device.
export function chance123(a,b=0){let n=Math.imul(a|0,374761393)+Math.imul(b|0,668265263)|0;n=Math.imul(n^n>>>13,1274126177);return ((n^n>>>16)>>>0)/4294967296;}
export const beat123=(time,rate=12)=>Math.floor(time*rate+.01);
const made=new Map();
function sheet(name,w,h,make){
  let c=made.get(name);if(!c)made.set(name,c=make());
  w=Math.max(1,Math.round(w));h=Math.max(1,Math.round(h));if(c.width!==w||c.height!==h){c.width=w;c.height=h;}
  const x=c.getContext('2d');x.setTransform(1,0,0,1,0,0);x.globalCompositeOperation='source-over';x.globalAlpha=1;x.imageSmoothingEnabled=true;x.imageSmoothingQuality='low';return x;
}
// Plain smoothing on purpose: 'high' sharpens in Safari's engine and leaves dark halos.
// Smaller step by step and back again: soft in every browser, also without ctx.filter.
function soft(image,w,h,strength,make){
  const last=Math.max(1,2**(strength*4.5)),sizes=[];for(let k=2;k<last;k*=2)sizes.push(k);sizes.push(last);
  let from=image,fw=w,fh=h;const steps=[];
  sizes.forEach((k,i)=>{const x=sheet('soft'+i,w/k,h/k,make);x.globalCompositeOperation='copy';x.drawImage(from,0,0,fw,fh,0,0,x.canvas.width,x.canvas.height);from=x.canvas;fw=from.width;fh=from.height;steps.push([fw,fh]);});
  for(let i=steps.length-2;i>=0;i--){const x=sheet('back'+i,...steps[i],make);x.globalCompositeOperation='copy';x.drawImage(from,0,0,fw,fh,0,0,...steps[i]);from=x.canvas;[fw,fh]=steps[i];}
  return [from,0,0,fw,fh,0,0,w,h];
}
function copyOf(ctx,w,h,make){const x=sheet('copy',w,h,make);x.globalCompositeOperation='copy';x.drawImage(ctx.canvas,0,0);return x.canvas;}
// Red to one side of green and blue. Red and the rest add up to the picture again.
function split(ctx,w,h,shift,make){
  if(!shift)return;const image=copyOf(ctx,w,h,make),r=sheet('red',w,h,make);
  r.globalCompositeOperation='copy';r.drawImage(image,0,0);r.globalCompositeOperation='multiply';r.fillStyle='#ff0000';r.fillRect(0,0,w,h);
  ctx.globalCompositeOperation='multiply';ctx.fillStyle='#00ffff';ctx.fillRect(0,0,w,h);ctx.globalCompositeOperation='lighter';
  ctx.drawImage(r.canvas,shift,0);
  // The strip the shift leaves open keeps the red of the edge.
  if(shift>0)ctx.drawImage(r.canvas,0,0,1,h,0,0,shift,h);else ctx.drawImage(r.canvas,w-1,0,1,h,w+shift,0,-shift,h);
  ctx.globalCompositeOperation='source-over';
}
const DRAW={
  glitch(ctx,w,h,a,t,make){
    const now=beat123(t),burst=chance123(beat123(t,3),1)<.6?1:.3,most=Math.max(w,h);
    split(ctx,w,h,Math.round(most*(.003+.02*a)*burst*(chance123(now,2)<.5?-1:1)),make);
    const image=copyOf(ctx,w,h,make),rows=Math.round((2+7*a)*burst);
    for(let i=0;i<rows;i++){const top=Math.floor(chance123(now,10+i)*h),high=Math.max(1,Math.round((.01+.07*chance123(now,30+i))*h)),x=Math.round((chance123(now,50+i)-.5)*most*.22*a);
      if(!x)continue;const tall=Math.min(high,h-top);ctx.drawImage(image,0,top,w,tall,x,top,w,tall);ctx.drawImage(image,0,top,w,tall,x>0?x-w:x+w,top,w,tall);}
  },
  glow(ctx,w,h,a,t,make){const image=copyOf(ctx,w,h,make),b=soft(image,w,h,relative(w,h,.45+.25*a),make);ctx.globalCompositeOperation='screen';ctx.globalAlpha=.25+.5*a;ctx.drawImage(...b);},
  shake(ctx,w,h,a,t,make){
    const image=copyOf(ctx,w,h,make),m=Math.min(w,h),s=1+.09*a,x=(Math.sin(t*17)+Math.sin(t*29+1))*.01*a*m,y=(Math.sin(t*23+2)+Math.sin(t*13))*.01*a*m;
    ctx.translate(w/2+x,h/2+y);ctx.rotate(Math.sin(t*11+.5)*.012*a);ctx.scale(s,s);ctx.drawImage(image,-w/2,-h/2);
  },
  leak(ctx,w,h,a,t){
    const m=Math.max(w,h);ctx.globalCompositeOperation='screen';
    for(const [colour,x,y,r] of [['255,120,40',.05+.12*Math.sin(t*.9),.3+.25*Math.sin(t*.6+1),.62],['255,40,120',.95+.1*Math.sin(t*.7+2),.75+.2*Math.sin(t*.8),.5]]){
      const g=ctx.createRadialGradient(x*w,y*h,0,x*w,y*h,r*m);g.addColorStop(0,'rgba('+colour+','+.95*a+')');g.addColorStop(.5,'rgba('+colour+','+.35*a+')');g.addColorStop(1,'rgba('+colour+',0)');ctx.fillStyle=g;ctx.fillRect(0,0,w,h);}
  },
  vhs(ctx,w,h,a,t,make){
    const now=beat123(t),wide=sheet('wide',w/(1+3*a),h,make);wide.globalCompositeOperation='copy';wide.drawImage(ctx.canvas,0,0,wide.canvas.width,h);ctx.drawImage(wide.canvas,0,0,w,h);
    split(ctx,w,h,Math.round(Math.max(w,h)*(.002+.006*a)),make);
    ctx.globalCompositeOperation='saturation';ctx.globalAlpha=.4*a;ctx.fillStyle='#808080';ctx.fillRect(0,0,w,h);ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;
    const image=copyOf(ctx,w,h,make),band=(top,high,shift)=>{top=Math.round(top);high=Math.max(1,Math.round(high));if(top+high<=0||top>=h)return;const y=Math.max(0,top),n=Math.min(h,top+high)-y;ctx.drawImage(image,0,y,w,n,Math.round(shift),y,w,n);};
    // A band that wanders down, and the unsteady lower edge of a tape.
    const at=((t*.17)%1.2-.1)*h;band(at,.05*h,.03*a*w);for(let i=0;i<4;i++)band(h*(.965+i*.009),.009*h,(chance123(now,i)-.3)*.09*a*w);
    ctx.fillStyle='rgba(255,255,255,'+.5*a+')';for(let i=0;i<14;i++)ctx.fillRect(chance123(now,60+i)*w,at+chance123(now,80+i)*.05*h,(.01+.05*chance123(now,100+i))*w,Math.max(1,h*.003));
    ctx.fillStyle='rgba(0,0,0,'+.28*a+')';const line=Math.max(1,Math.round(h/480));for(let y=0;y<h;y+=2*line)ctx.fillRect(0,y,w,line);
  },
  film(ctx,w,h,a,t,make){
    const now=beat123(t),image=copyOf(ctx,w,h,make),m=Math.max(w,h);
    ctx.drawImage(image,0,(chance123(now,1)-1)*.008*a*h,w,h*(1+.008*a));
    ctx.globalCompositeOperation='color';ctx.globalAlpha=.9*a;ctx.fillStyle='#a8834f';ctx.fillRect(0,0,w,h);ctx.globalCompositeOperation='source-over';
    ctx.globalAlpha=1;ctx.fillStyle='rgba(0,0,0,'+.08*a*chance123(now,2)+')';ctx.fillRect(0,0,w,h);
    for(let i=0;i<3;i++)if(chance123(beat123(t,4),i+5)<.35+.3*a){ctx.fillStyle=i%2?'rgba(0,0,0,'+.35*a+')':'rgba(255,245,220,'+.4*a+')';ctx.fillRect((chance123(beat123(t,2),i+20)+.004*chance123(now,i))*w,0,Math.max(1,m*.0012),h);}
    for(let i=0;i<Math.round(9*a);i++){ctx.fillStyle=chance123(now,i+40)<.5?'rgba(20,12,5,'+.7*a+')':'rgba(255,248,230,'+.6*a+')';ctx.beginPath();ctx.arc(chance123(now,i+60)*w,chance123(now,i+80)*h,m*(.0008+.003*chance123(now,i+100)),0,7);ctx.fill();}
    const g=ctx.createRadialGradient(w/2,h/2,m*.25,w/2,h/2,m*.62);g.addColorStop(0,'rgba(20,10,0,0)');g.addColorStop(1,'rgba(20,10,0,'+.75*a+')');ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
  },
  pixels(ctx,w,h,a,t,make){
    const cell=Math.max(2,Math.max(w,h)*(.004+.036*a)),x=sheet('cells',w/cell,h/cell,make),b=soft(copyOf(ctx,w,h,make),w,h,Math.min(1,Math.log2(cell)/4.5),make);
    x.globalCompositeOperation='copy';x.drawImage(b[0],0,0,b[3],b[4],0,0,x.canvas.width,x.canvas.height);ctx.imageSmoothingEnabled=false;ctx.drawImage(x.canvas,0,0,w,h);
  },
  blur(ctx,w,h,a,t,make){ctx.drawImage(...soft(copyOf(ctx,w,h,make),w,h,relative(w,h,.15+.85*a),make));},
  edges(ctx,w,h,a,t,make){
    const b=soft(copyOf(ctx,w,h,make),w,h,relative(w,h,.3+.6*a),make),x=sheet('mask',w,h,make);x.globalCompositeOperation='copy';x.drawImage(...b);
    x.globalCompositeOperation='destination-out';x.translate(w/2,h/2);x.scale(w/2,h/2);const g=x.createRadialGradient(0,0,.35,0,0,.95);g.addColorStop(0,'#000');g.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=g;x.fillRect(-1,-1,2,2);
    ctx.drawImage(x.canvas,0,0);
  },
  bars(ctx,w,h,a){const high=Math.round(h*.16*a);ctx.fillStyle='#000';ctx.fillRect(0,0,w,high);ctx.fillRect(0,h-high,w,high);}
};
// The same softness of the picture, however many pixels it is drawn with.
function relative(w,h,strength){return Math.min(1.6,Math.max(.05,strength+Math.log2(Math.max(w,h)/640)/4.5));}
export function drawEffect123(ctx,w,h,effect,time,make=()=>document.createElement('canvas')){
  if(!effect)return;ctx.save();
  try{ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='low';DRAW[effect.id](ctx,w,h,effect.amount,time,make);}
  finally{ctx.restore();}
}
