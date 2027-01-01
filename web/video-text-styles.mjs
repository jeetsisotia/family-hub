// W124: ready text styles. Only letters the phone or computer already has, so nothing
// is downloaded; the preview and the saved file on one device always use the same ones.
export const FONTS124=Object.freeze({
  sans:['Simple','sans-serif'],serif:['Classic','serif'],mono:['Typewriter','monospace'],
  round:['Round','ui-rounded,"SF Pro Rounded","Arial Rounded MT Bold","Varela Round",Quicksand,sans-serif'],
  narrow:['Poster','Impact,Haettenschweiler,"Arial Narrow","Roboto Condensed",sans-serif-condensed,sans-serif'],
  hand:['Hand','"Snell Roundhand","Segoe Script","Dancing Script","Bradley Hand",cursive']
});
export const fontFamily124=id=>FONTS124[id]?.[1]??'sans-serif';
const colour=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
export const STYLE_EXTRAS124=Object.freeze(['outline','shadow','rounded']);
// Optional parts of a cue's style: an outline in one colour, a soft shadow, round corners of the box.
export function validateStyle124(s){
  if(!Object.hasOwn(FONTS124,s.font)||Object.hasOwn(s,'outline')&&!colour(s.outline)||Object.hasOwn(s,'shadow')&&!(typeof s.shadow==='number'&&s.shadow>0&&s.shadow<=1)||Object.hasOwn(s,'rounded')&&s.rounded!==true)throw new Error('Invalid text style.');
}
const base={font:'sans',size:9,color:'#ffffff',background:'#000000',backgroundOpacity:0,bold:true,align:'center',position:'center',animation:'none'};
const make=(id,name,kind,style,motion=null)=>Object.freeze({id,name,kind,style:Object.freeze({...base,...style}),motion:motion&&Object.freeze({preset:motion,duration:.4})});
export const TEXT_KINDS124=Object.freeze([['all','All'],['title','Titles'],['box','Boxes'],['fun','Fun'],['quiet','Quiet']]);
export const TEXT_STYLES124=Object.freeze([
  make('clean','Clean','title',{shadow:.7}),
  make('bold','Outline','title',{outline:'#000000',size:10}),
  make('poster','Poster','title',{font:'narrow',size:12,shadow:.8},'pop'),
  make('gold','Gold','title',{font:'serif',color:'#ffd76a',shadow:.9,size:10,animation:'fade'}),
  make('label','Label','box',{background:'#7c3aed',backgroundOpacity:1,rounded:true,size:7},'rise'),
  make('note','Note','box',{color:'#1b1b22',background:'#ffe45c',backgroundOpacity:1,rounded:true,size:7},'pop'),
  make('news','Name line','box',{align:'left',position:'bottom',background:'#142c48',backgroundOpacity:.95,size:6,animation:'slide'}),
  make('glass','Soft box','box',{background:'#000000',backgroundOpacity:.55,rounded:true,size:7,animation:'fade'}),
  make('comic','Comic','fun',{font:'round',color:'#ffe45c',outline:'#c0265a',size:11},'pop'),
  make('neon','Neon','fun',{font:'round',color:'#fdf2ff',outline:'#d946ef',shadow:1,size:10}),
  make('candy','Candy','fun',{font:'round',color:'#ff7ab8',outline:'#ffffff',size:10},'rise'),
  make('type','Typewriter','fun',{font:'mono',size:7,background:'#101014',backgroundOpacity:.75,animation:'typewriter'}),
  make('hand','Hand','quiet',{font:'hand',size:10,bold:false,shadow:.8,animation:'fade'}),
  make('film','Film title','quiet',{font:'serif',size:8,bold:false,shadow:.5,animation:'fade'},'drift'),
  make('small','Small line','quiet',{size:5,bold:false,position:'bottom',shadow:.8}),
  make('quote','Quote','quiet',{font:'serif',size:7,bold:false,background:'#ffffff',color:'#1b1b22',backgroundOpacity:.9,rounded:true})
]);
export const textStyle124=id=>TEXT_STYLES124.find(s=>s.id===id)??null;
// The style a cue has now, as one of the ready ones; null when it was changed by hand.
export function matchStyle124(cue){
  if(!cue)return null;const same=(a,b)=>{const k=Object.keys(a);return k.length===Object.keys(b).length&&k.every(x=>a[x]===b[x]);};
  return TEXT_STYLES124.find(s=>same(s.style,cue.style)&&(s.motion?.preset??null)===(cue.motion?.preset??null))??null;
}
// The shadow alone of something half transparent. Apple's canvas paints shadows at full
// strength even when everything else is half transparent; others fade them too. So it is
// painted opaque in a colour that is already weaker, which every browser does alike. What
// casts it stands beside the canvas. The caller then paints the thing itself without shadow.
export function shadowAlone137(ctx,strength,blur,down,cast){
  const m=ctx.getTransform(),det=m.a*m.d-m.b*m.c;if(!det)return;
  const far=4*(ctx.canvas.width+ctx.canvas.height);
  ctx.save();ctx.shadowColor='rgba(0,0,0,'+(strength*ctx.globalAlpha).toFixed(4)+')';ctx.globalAlpha=1;ctx.shadowBlur=blur;ctx.shadowOffsetX=far;ctx.shadowOffsetY=down;
  ctx.translate(-far*m.d/det,far*m.b/det);cast();ctx.restore();
}
// Letters with an outline and a shadow. Safari's fast canvas on Apple devices paints the
// shadow of an outline darker and wider than its canvas in memory, which the preview uses.
export function outlineShadow140(clips){return clips.some(c=>c?.textCues?.some(q=>q.style?.outline&&q.style.shadow));}
// One line of letters: shadow, then outline, then the letters themselves.
export function drawLetters124(ctx,style,size,text,x,y,wide){
  const outline=style.outline,half=ctx.globalAlpha<1;let shadow=style.shadow??0;
  const stroke=()=>{ctx.strokeStyle=outline;ctx.lineWidth=size*.16;ctx.lineJoin='round';ctx.miterLimit=2;ctx.strokeText(text,x,y,wide);};
  if(shadow&&half){shadowAlone137(ctx,.85*shadow,size*.16,size*.05,()=>outline?stroke():ctx.fillText(text,x,y,wide));shadow=0;}
  if(shadow){ctx.shadowColor='rgba(0,0,0,'+.85*shadow+')';ctx.shadowBlur=size*.16;ctx.shadowOffsetX=0;ctx.shadowOffsetY=size*.05;}
  try{
    if(outline){stroke();if(shadow){ctx.shadowColor='transparent';ctx.shadowBlur=0;ctx.shadowOffsetY=0;}}
    ctx.fillText(text,x,y,wide);
  }finally{if(shadow){ctx.shadowColor='transparent';ctx.shadowBlur=0;ctx.shadowOffsetY=0;}}
}
export function drawBox124(ctx,style,size,x,y,w,h){
  if(style.rounded&&typeof ctx.roundRect==='function'){ctx.beginPath();ctx.roundRect(x,y,w,h,Math.min(size*.45,w/2,h/2));ctx.fill();}else ctx.fillRect(x,y,w,h);
}
