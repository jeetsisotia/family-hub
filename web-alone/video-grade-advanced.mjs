// Local, deterministic 8-bit SDR colour-processing foundation. Processing bounds
// are not source-import or export limits. No HDR/LUT, geometry changes, face
// detection, temporal denoising, segmentation or identity inference occur here.
// The largest saved file (1280 on its long side, square included) and the sharp
// still preview (1440).
export const ADVANCED_GRADE_LIMITS=Object.freeze({maxEdge:1440,maxPixels:1440*1440});
const bands=Object.freeze(['red','orange','yellow','green','cyan','blue','purple','magenta']);
const centers=Object.freeze([0,30,60,120,180,240,275,315]);
const channels=Object.freeze(['Hue','Saturation','Lightness']);
const hslKeys=bands.flatMap(band=>channels.map(channel=>band+channel));
const skinKeys=['skinHue','skinSaturation','skinLightness','skinGlow'];
const spatialKeys=['texture','clarity','noiseReduction'];
export const ADVANCED_GRADE_KEYS=Object.freeze([...hslKeys,...spatialKeys,...skinKeys]);
export const ADVANCED_GRADE_NEUTRAL=Object.freeze(Object.fromEntries(ADVANCED_GRADE_KEYS.map(k=>[k,0])));
const allowed=new Set(ADVANCED_GRADE_KEYS);
const nonnegative=new Set(['noiseReduction','skinGlow']);
export function normalizeAdvancedGrade(grade={}){
  if(!grade||typeof grade!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(grade)))
    throw new Error('Invalid advanced grade.');
  const values={...ADVANCED_GRADE_NEUTRAL};
  for(const key of Reflect.ownKeys(grade)){
    const d=Object.getOwnPropertyDescriptor(grade,key);
    if(!allowed.has(key)||!d||!d.enumerable||!Object.hasOwn(d,'value')||typeof d.value!=='number'||
      !Number.isFinite(d.value)||d.value<(nonnegative.has(key)?0:-100)||d.value>100)
      throw new Error('Invalid advanced grade control.');
    values[key]=d.value===0?0:d.value;
  }
  return values;
}
export function hasAdvancedGrade(grade){const values=normalizeAdvancedGrade(grade);return ADVANCED_GRADE_KEYS.some(k=>values[k]!==0);}
const clamp=(v,low,high)=>Math.min(high,Math.max(low,v));
const unit=v=>clamp(v,0,1);
const smooth=t=>{t=unit(t);return t*t*(3-2*t);};
const rise=(x,a,b)=>smooth((x-a)/(b-a));
// Inputs to hueWrap are within one turn on either side of the circle. A
// tiny negative hue can round to exactly 360 after addition (IEEE-754).
// Keep the result half-open so RGB conversion never sees a seventh sector.
const hueWrap=h=>{const wrapped=h<0?h+360:h>=360?h-360:h;return wrapped>=360?0:wrapped;};
const luma=(r,g,b)=>.2126*r+.7152*g+.0722*b;
const typedProto=Object.getPrototypeOf(Uint8ClampedArray.prototype);
const typedName=Object.getOwnPropertyDescriptor(typedProto,Symbol.toStringTag).get;
const typedLength=Object.getOwnPropertyDescriptor(typedProto,'length').get;
const typedBuffer=Object.getOwnPropertyDescriptor(typedProto,'buffer').get;
const ordinaryBufferLength=Object.getOwnPropertyDescriptor(ArrayBuffer.prototype,'byteLength').get;
function checkPixels(pixels,width,height){
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>ADVANCED_GRADE_LIMITS.maxEdge||
     height>ADVANCED_GRADE_LIMITS.maxEdge||width*height>ADVANCED_GRADE_LIMITS.maxPixels||
     !ArrayBuffer.isView(pixels)||typedName.call(pixels)!=='Uint8ClampedArray'||typedLength.call(pixels)!==width*height*4)
    throw new Error('Invalid bounded advanced grade frame.');
  // Disallow SharedArrayBuffer: concurrent pixel writes would break the local
  // snapshot and deterministic filter guarantee. Intrinsic getters avoid
  // spoofed own length or buffer properties on typed arrays.
  try{ordinaryBufferLength.call(typedBuffer.call(pixels));}
  catch{throw new Error('Advanced grade requires a local RGBA buffer.');}
}
// Smooth interpolation over neighbouring hue centres, including 315°–360°–0°.
// Adjacent band weights sum to one, avoiding double strength at boundaries.
function lowColourBand(h){
  if(h<180)return h<60?(h<30?0:1):(h<120?2:3);
  return h<275?(h<240?4:5):(h<315?6:7);
}
function colourHue(r,g,b,high,delta){
  const h=high===r?(g-b)/delta:high===g?(b-r)/delta+2:(r-g)/delta+4;
  return hueWrap(h*60);
}
// This is a conservative warm-colour selection, not a face/skin detector.
// Any similarly coloured surface may respond. Fade the mask for weak/very high
// saturation and extreme lightness so neutral greys and clipped pixels are not
// arbitrarily tinted. No face reshaping, skin whitening, or texture blurring.
function skinMask(h,s,l){
  if(h<=4||h>=68||s<=.07||s>=.96||l<=.04||l>=.97)return 0;
  const hueWeight=rise(h,4,20)*(1-rise(h,43,68));
  return hueWeight*rise(s,.07,.20)*(1-rise(s,.72,.96))*rise(l,.04,.17)*(1-rise(l,.83,.97));
}
function adjustColour(pixels,i,r,g,b,tables,activeNeighbours,skin){
  const high=Math.max(r,g,b),low=Math.min(r,g,b),delta=high-low;
  if(delta===0){pixels[i]=r;pixels[i+1]=g;pixels[i+2]=b;return;}
  let l=(high+low)/510,s=delta/255/(1-Math.abs(2*l-1)),h=colourHue(r,g,b,high,delta);
  // A global HSL-only edit does not need the warm-colour selection math.
  const w=skin?skinMask(h,s,l):0;
  let hue=skin?skin[0]*w:0,saturation=skin?skin[1]*w:0,lightness=skin?skin[2]*w:0;
  const glow=skin?skin[3]*w:0;
  if(tables){
    const lo=lowColourBand(h);
    // Two entirely neutral neighbours contribute exactly zero: no need to
    // interpolate that part of the circle. The active path keeps the original
    // smooth interpolation and arithmetic/rounding order unchanged.
    if(activeNeighbours[lo]){
      const hi=(lo+1)%centers.length,
        t=smooth((h-centers[lo])/((hi===0?360:centers[hi])-centers[lo])),a=tables[lo],z=tables[hi];
      // Near-neutral noise is not a reliably selective colour.
      const confidence=rise(s,.02,.16);
      hue+=(a[0]+(z[0]-a[0])*t)*confidence;
      saturation+=(a[1]+(z[1]-a[1])*t)*confidence;
      lightness+=(a[2]+(z[2]-a[2])*t)*confidence;
    }
  }
  if(hue===0&&saturation===0&&lightness===0&&glow===0){pixels[i]=r;pixels[i+1]=g;pixels[i+2]=b;return;}
  h=hueWrap(h+hue);
  // Multiplicative saturation preserves neutrality and fades towards gamut edge.
  s=unit(s*(1+saturation));
  // Lightness changes fade towards endpoints; glow is a small midtone lift of
  // existing colour only (no spatial blur). It affects similarly hued objects.
  const mid=4*l*(1-l);
  l=unit(l+(lightness+glow)*mid);
  const chroma=(1-Math.abs(2*l-1))*s,zone=h/60,x=chroma*(1-Math.abs(zone%2-1)),m=l-chroma/2;
  const segment=Math.floor(zone);
  const rr=segment===0||segment===5?chroma:segment===1||segment===4?x:0;
  const gg=segment===1||segment===2?chroma:segment===0||segment===3?x:0;
  const bb=segment===3||segment===4?chroma:segment===2||segment===5?x:0;
  pixels[i]=(rr+m)*255;pixels[i+1]=(gg+m)*255;pixels[i+2]=(bb+m)*255;
}
const edgeWeights=Float64Array.from({length:256},(_,difference)=>1-rise(difference,6,48));
// A cross-shaped, edge-aware luminance mean over up to four neighbours. The
// centre retains unit weight. Ignore fully transparent neighbours and taper
// partially transparent or different-colour neighbours. No wrap across rows.
function neighbourMean(src,x,y,width,height,radius,r,g,b,alpha,center){
  let sum=center,weight=1;
  for(let n=0;n<4;n++){
    const nx=x+(n===0?-radius:n===1?radius:0),ny=y+(n===2?-radius:n===3?radius:0);
    if(nx<0||nx>=width||ny<0||ny>=height)continue;
    const at=(ny*width+nx)*4,a=src[at+3];if(a===0)continue;
    const nr=src[at],ng=src[at+1],nb=src[at+2];
    const difference=Math.max(Math.abs(r-nr),Math.abs(g-ng),Math.abs(b-nb));
    const w=edgeWeights[difference]*Math.min(alpha,a)/255;if(w===0)continue;
    sum+=w*luma(nr,ng,nb);weight+=w;
  }
  return sum/weight;
}
// Mutates and returns the supplied decoded working-frame buffer, never a File
// or source project. Alpha bytes (and hidden RGB in fully transparent pixels)
// are invariant. At most one same-sized scratch RGBA snapshot is made, only
// for neighbourhood processing. Maximum eight neighbour accesses per pixel;
// no frame history. Browser/device frame rate and quality remain unverified.
export function applyAdvancedGrade(pixels,width,height,grade={}){
  const values=normalizeAdvancedGrade(grade);checkPixels(pixels,width,height);
  const hasHsl=hslKeys.some(k=>values[k]!==0),hasSkin=skinKeys.some(k=>values[k]!==0);
  // Texture and denoise use one fine-detail coefficient. Exactly cancelling
  // edits do not require a full-frame snapshot or a luma pass.
  const fine=(values.texture*.0075)-(values.noiseReduction*.0065),coarse=values.clarity*.005;
  const hasSpatial=fine!==0||coarse!==0;
  if(!hasHsl&&!hasSkin&&!hasSpatial)return pixels;
  const tables=hasHsl?bands.map(band=>[values[band+'Hue']*.30,values[band+'Saturation']/100,values[band+'Lightness']*.002]):null;
  const activeNeighbours=tables?tables.map((a,i)=>a.some(v=>v!==0)||tables[(i+1)%centers.length].some(v=>v!==0)):null;
  // Hue correction within +/-8 degrees; modest saturation/lightness changes.
  const skin=hasSkin?[values.skinHue*.08,values.skinSaturation*.0025,values.skinLightness*.0006,values.skinGlow*.00035]:null;
  const src=hasSpatial?new Uint8ClampedArray(pixels):pixels;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=(y*width+x)*4,alpha=src[i+3];if(!alpha)continue;
    let r=src[i],g=src[i+1],b=src[i+2];
    if(hasSpatial){
      const center=luma(r,g,b);
      let delta=0;
      if(fine!==0)delta+=clamp(fine*(center-neighbourMean(src,x,y,width,height,1,r,g,b,alpha,center)),-10,10);
      if(coarse!==0)delta+=clamp(coarse*(center-neighbourMean(src,x,y,width,height,3,r,g,b,alpha,center)),-12,12);
      // Luma-only detail without channel clipping/hue changes. Conservative
      // limits are intentional; a strong edge is never copied into a neighbour.
      delta=clamp(delta,-Math.min(r,g,b),255-Math.max(r,g,b));
      r+=delta;g+=delta;b+=delta;
    }
    if(hasHsl||hasSkin)adjustColour(pixels,i,r,g,b,tables,activeNeighbours,skin);
    else{pixels[i]=r;pixels[i+1]=g;pixels[i+2]=b;}
  }
  return pixels;
}
